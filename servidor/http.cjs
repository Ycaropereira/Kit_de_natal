"use strict";

const { createServer } = require("node:http");
const { isIP } = require("node:net");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { ErroLoja, exigir, identificar, servico } = require("./pedidos.cjs");
const { assinaturaValida, tichupay, supabase } = require("./integracoes.cjs");
const { dadosComEmpresa, validarLojaPix } = require("../scripts/configurar.cjs");

async function corpo(req) {
  exigir(/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"]), "Envie JSON.", 415);
  const partes = [];
  let bytes = 0;
  for await (const parte of req) {
    bytes += parte.length;
    exigir(bytes <= 32768, "Pedido muito grande.", 413);
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

function decodificar(buffer) {
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new ErroLoja(400, "JSON inválido.");
  }
}

function limitar() {
  const contagem = new Map();
  let inicio = Date.now();
  return (req, criar) => {
    if (Date.now() - inicio >= 60000) {
      contagem.clear();
      inicio = Date.now();
    }
    const encaminhado = req.headers["x-forwarded-for"]?.split(",").at(-1).trim();
    const ip = process.env.RENDER && isIP(encaminhado || "") ? encaminhado : req.socket.remoteAddress;
    const chave = req.method + ":" + ip;
    const total = (contagem.get(chave) || 0) + 1;
    exigir(total <= (criar ? 12 : 120) && contagem.size < 20000, "Aguarde um minuto e tente de novo.", 429);
    contagem.set(chave, total);
  };
}

function criarServidor({ pedidos, origem, segredo, ativo = false, verificacao } = {}) {
  const verificarLimite = limitar();
  const arquivos = new Map([
    ["/conferir", ["verificar.html", "text/html"]],
    ["/verificar.js", ["verificar.js", "text/javascript"]]
  ]);
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    function enviar(status, dados) {
      res.writeHead(status);
      res.end(JSON.stringify(dados));
    }
    try {
      if (req.method === "GET" && req.url === "/healthz") {
        return enviar(200, { ok: true, pixAtivo: ativo });
      }
      if (req.method === "POST" && req.url === "/webhooks/tichupay") {
        exigir(pedidos && segredo, "Serviço indisponível.", 503);
        const bruto = await corpo(req);
        exigir(assinaturaValida(bruto, req.headers["x-webhook-signature"], segredo),
          "Assinatura inválida.", 401);
        const evento = decodificar(bruto);
        if (verificacao && typeof evento?.external_id === "string" && evento.external_id.startsWith("conf-")) {
          await verificacao.notificar(evento);
        } else {
          await pedidos.notificar(evento);
        }
        return enviar(200, { recebido: true });
      }
      if (verificacao && req.method === "GET" && arquivos.has(req.url)) {
        const [nome, tipo] = arquivos.get(req.url);
        res.setHeader("Content-Type", tipo + "; charset=utf-8");
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
        return res.end(readFileSync(join(__dirname, nome)));
      }
      if (verificacao && req.url === "/api/verificacao") {
        const criar = req.method === "POST";
        exigir(criar || req.method === "GET", "Método inválido.", 405);
        exigir(!criar || !ativo, "Verificação encerrada.", 403);
        exigir(!req.headers["transfer-encoding"] && !Number(req.headers["content-length"] || 0),
          "A verificação não aceita parâmetros.");
        verificarLimite(req, criar);
        const id = identificar(req.headers.authorization).replace(/^natal-/, "conf-");
        return enviar(200, await verificacao.conferir(id, criar));
      }
      exigir(req.url === "/api/pix", "Rota não encontrada.", 404);
      exigir(origem && req.headers.origin === origem, "Origem inválida.", 403);
      res.setHeader("Access-Control-Allow-Origin", origem);
      res.setHeader("Vary", "Origin");
      if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Methods", "GET, POST");
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
        return enviar(204);
      }
      exigir(["POST", "GET"].includes(req.method), "Método inválido.", 405);
      exigir(pedidos && (ativo || req.method === "GET"), "Pix temporariamente indisponível.", 503);
      verificarLimite(req, req.method === "POST");
      const id = identificar(req.headers.authorization);
      if (req.method === "GET") return enviar(200, await pedidos.consultar(id));
      return enviar(200, await pedidos.iniciar(id, decodificar(await corpo(req))));
    } catch (erro) {
      if (erro instanceof ErroLoja) return enviar(erro.status, { erro: erro.message });
      // Não registrar dados do comprador, chaves ou a resposta bruta dos provedores.
      console.error("Falha de serviço ao processar", req.url === "/webhooks/tichupay" ? "evento Pix" : "pedido Pix");
      enviar(503, { erro: "Serviço temporariamente indisponível. Tente novamente." });
    }
  });
}

function ambiente(env, loja) {
  const ativo = env.PIX_ATIVO === "sim";
  const origem = env.LOJA_ORIGIN;
  const segredo = env.TICHUPAY_WEBHOOK_SECRET;
  if (!origem || !segredo || !env.TICHUPAY_API_KEY || !env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    if (ativo) throw new Error("Integração Pix incompleta");
    return { ativo: false, origem };
  }
  if (!origem.startsWith("https://") || new URL(origem).origin !== origem) throw new Error("Confira LOJA_ORIGIN");
  if (ativo) validarLojaPix(dadosComEmpresa(loja, env));
  const banco = supabase(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY);
  const gateway = tichupay(env.TICHUPAY_API_KEY);
  const bancoVerificacao = supabase(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, fetch, { verificacao: true });
  return {
    ativo, origem, segredo, pedidos: servico({ banco, gateway, faixas: loja.entregas }),
    verificacao: servico({ banco: bancoVerificacao, gateway, verificacao: true })
  };
}

if (require.main === module) {
  const conf = ambiente(process.env, require("../loja.json"));
  criarServidor(conf).listen(Number(process.env.PORT || 10000), "0.0.0.0");
}

module.exports = { criarServidor, ambiente };
