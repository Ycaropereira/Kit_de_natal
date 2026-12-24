"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { assinaturaValida, tichupay, supabase } = require("../servidor/integracoes.cjs");
const { identificar, servico } = require("../servidor/pedidos.cjs");
const { ambiente, criarServidor } = require("../servidor/http.cjs");
const { configurar } = require("../scripts/configurar.cjs");
const loja = require("../loja.json");
require("../public/configuracao.js");

const previa = globalThis.configuracaoLoja;
const origem = "https://loja.example.invalid";
const segredo = randomUUID();
const novoToken = () => "Bearer " + randomUUID();
const id = identificar(novoToken());
const dados = {
  nome: "Cliente Teste", telefone: "(11) 90000-0000", email: "teste@example.invalid"
};
const entrada = {
  cliente: dados, cep: "01001-000", bolas: false, estrela: false,
  endereco: { rua: "Rua Exemplo", numero: "123", bairro: "Centro", cidade: "São Paulo", uf: "SP" },
  minimo: 1, maximo: 1, frete: 1490, total: 16390
};

function assinatura(corpo, t = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac("sha256", segredo).update(t + ".").update(corpo).digest("hex");
  return "t=" + t + ",v1=" + v1;
}

// Os dois adaptadores usam respostas em memória. Nenhuma chave ou conexão externa.
function simular() {
  const linhas = new Map();
  const pix = new Map();
  const chamadas = [];
  let confirmacoes = 0;
  const banco = supabase("https://exemplo.supabase.co", "sb_secret_exemplo", async (url, opcoes) => {
    assert.equal(opcoes.headers.apikey, "sb_secret_exemplo");
    const params = new URL(url).searchParams;
    const item = opcoes.body && JSON.parse(opcoes.body);
    if (opcoes.method === "POST") {
      assert.equal(params.get("on_conflict"), "id");
      assert.match(opcoes.headers.Prefer, /ignore-duplicates/);
      if (linhas.has(item.id)) return Response.json([]);
      linhas.set(item.id, { ...item, pix_id: null, status: "pending" });
      return Response.json([linhas.get(item.id)]);
    }
    const linha = linhas.get(params.get("id").slice(3));
    if (!linha) return Response.json([]);
    if (opcoes.method === "PATCH") {
      assert.equal(params.get("or"), "(pix_id.is.null,pix_id.eq." + item.pix_id + ")");
      if (linha.pix_id && linha.pix_id !== item.pix_id) return Response.json([]);
      if (params.get("status") === "neq.paid") {
        if (linha.status === "paid") return Response.json([]);
        confirmacoes++;
      } else if (params.get("status") !== "eq." + linha.status) return Response.json([]);
      Object.assign(linha, item);
    }
    return Response.json([linha]);
  });
  const gateway = tichupay("teste", async (url, opcoes) => {
    assert.equal(opcoes.headers["x-api-key"], "teste");
    assert.equal(opcoes.redirect, "error");
    if (opcoes.method === "POST") {
      assert.equal(url, "https://tichupay.com/api/pix/create");
      const corpo = JSON.parse(opcoes.body);
      chamadas.push(corpo);
      if (!pix.has(corpo.external_id)) {
        pix.set(corpo.external_id, {
          id: randomUUID(), external_id: corpo.external_id, amount: corpo.amount,
          status: "pending", pix_copia_cola: "exemplo", qr_code_base64: "YWJj",
          expires_at: new Date(Date.now() + 1800000).toISOString()
        });
      }
      return Response.json({ success: true, transaction: pix.get(corpo.external_id) });
    }
    const identificador = url.split("/").at(-1);
    const transacao = [...pix.values()].find(tx => tx.id === identificador || tx.external_id === identificador);
    return Response.json({ ...transacao, payer_name: "Dados protegidos" });
  });
  const pedidos = servico({ banco, gateway, faixas: previa.entregas });
  const evento = (externo = id) => ({
    event: "payment.confirmed", external_id: externo, transaction_id: pix.get(externo).id,
    status: "paid", amount: pix.get(externo).amount
  });
  return { banco, pedidos, pix, chamadas, linhas, evento, confirmacoes: () => confirmacoes };
}

for (const [bolas, estrela, total] of [[false,false,16390],[true,false,20380],[false,true,17890],[true,true,21880]]) {
  test("Pix de " + total + " centavos envia o valor em reais após recalcular o frete", async () => {
    const s = simular();
    const pedido = { ...entrada, bolas, estrela, total, frete: estrela ? 0 : 1490 };
    const resposta = await s.pedidos.iniciar(id, pedido);
    assert.equal(resposta.total, total);
    assert.equal(resposta.status, "pending");
    assert.equal(resposta.qr, "data:image/png;base64,YWJj");
    assert.equal(s.chamadas[0].amount, total / 100);
    assert.equal(s.chamadas[0].external_id, id);
    assert.equal(s.chamadas[0].cliente, undefined);
    assert.equal(s.linhas.get(id).dados.frete, pedido.frete);
    assert.equal(s.linhas.get(id).dados.maximo, 1);
    assert.equal(JSON.stringify(resposta).includes(dados.email), false);
  });
}

test("Bloqueia total, frete, prazo, CEP, endereço ou opcionais alterados", async () => {
  const s = simular();
  for (const mudanca of [{ total: 1 }, { frete: 0 }, { maximo: 8 }, { cep: "00000-000" }, { endereco: { ...entrada.endereco, uf: "RJ" } },
    { bolas: "false" }, { estrela: 1 }, { endereco: {} }, { cliente: { ...dados, telefone: "abc" } }]) {
    await assert.rejects(s.pedidos.iniciar(id, { ...entrada, ...mudanca }));
  }
  assert.equal(s.chamadas.length, 0);
  assert.equal(s.linhas.size, 0);
});

test("Dois cliques e notificações concorrentes geram apenas um pedido e uma confirmação", async () => {
  const s = simular();
  await Promise.all([s.pedidos.iniciar(id, entrada), s.pedidos.iniciar(id, entrada)]);
  assert.equal(s.pix.size, 1);
  assert.equal(s.linhas.size, 1);
  await assert.rejects(s.pedidos.iniciar(id, { ...entrada, cliente: { ...dados, nome: "Outra pessoa" } }), { status: 409 });
  s.pix.get(id).status = "paid";
  const ev = s.evento();
  await Promise.all([s.pedidos.notificar(ev), s.pedidos.notificar(ev), s.pedidos.consultar(id)]);
  await s.pedidos.notificar(ev);
  await s.banco.registrar({ id }, { id: ev.transaction_id, status: "pending" });
  assert.equal(s.confirmacoes(), 1);
  assert.deepEqual(await s.pedidos.consultar(id), { pedido: id, total: 16390, status: "paid" });
});

test("O evento sozinho não basta e a consulta compara valor bruto e identificadores", async () => {
  const s = simular();
  await s.pedidos.iniciar(id, entrada);
  const evento = s.evento();
  await assert.rejects(s.pedidos.notificar(evento), { status: 503 });
  const tx = s.pix.get(id);
  tx.status = "paid";
  await assert.rejects(s.pedidos.notificar({ ...evento, amount: 1 }), { status: 422 });
  await assert.rejects(s.pedidos.notificar({ ...evento, transaction_id: "outro" }), { status: 422 });
  tx.amount = 1;
  await assert.rejects(s.pedidos.notificar(evento), { status: 502 });
  tx.amount = evento.amount;
  tx.external_id = "externo";
  await assert.rejects(s.pedidos.consultar(id), { status: 502 });
  assert.equal(s.confirmacoes(), 0);
  tx.external_id = id;
  assert.equal((await s.pedidos.consultar(id)).status, "paid");
  assert.equal(s.confirmacoes(), 1);
});

test("Pix vencido ou cancelado não exibe código e não marca o pedido pago", async () => {
  for (const status of ["expired", "cancelled"]) {
    const s = simular();
    await s.pedidos.iniciar(id, entrada);
    s.pix.get(id).status = status;
    assert.deepEqual(await s.pedidos.consultar(id), { pedido: id, total: 16390, status });
    assert.equal(s.confirmacoes(), 0);
  }
});

test("HMAC cobre os bytes recebidos, rejeita diferenças, timestamp antigo e cabeçalho inválido", () => {
  const bruto = Buffer.from('{ "nome": "João" }');
  const valido = assinatura(bruto);
  assert.equal(assinaturaValida(bruto, valido, segredo), true);
  assert.equal(assinaturaValida(Buffer.from('{"nome":"João"}'), valido, segredo), false);
  for (const header of [valido + "0", "", undefined, assinatura(bruto, Math.floor(Date.now()/1000)-400)]) {
    assert.equal(assinaturaValida(bruto, header, segredo), false);
  }
});

test("Servidor HTTP exige origem, token e assinatura e recebe nova tentativa após atraso", async t => {
  const s = simular();
  const app = criarServidor({ origem, ativo: true, segredo, pedidos: s.pedidos });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(() => app.close());
  const url = "http://127.0.0.1:" + app.address().port;
  const authorization = novoToken();
  const headers = { origin: origem, authorization, "Content-Type": "application/json" };
  const post = { method: "POST", headers, body: JSON.stringify(entrada) };
  const rota = url + "/api/pix";
  assert.equal((await fetch(rota, { headers: { origin: origem } })).status, 401);
  assert.equal((await fetch(rota, { ...post, headers: { ...headers, origin: "https://exemplo.invalid" } })).status, 403);
  assert.equal((await fetch(rota, { ...post, body: "{" })).status, 400);
  const compra = await fetch(rota, post);
  assert.equal(compra.status, 200);
  assert.equal(compra.headers.get("cache-control"), "no-store");
  const externo = (await compra.json()).pedido;
  assert.equal(externo, identificar(authorization));
  const bruto = JSON.stringify(s.evento(externo), null, 2);
  const webhook = cabecalho => fetch(url + "/webhooks/tichupay", {
    method: "POST", body: bruto, headers: { "Content-Type": "application/json", "x-webhook-signature": cabecalho }
  });
  assert.equal((await webhook("inválido")).status, 401);
  assert.equal((await webhook(assinatura(bruto))).status, 503);
  s.pix.get(externo).status = "paid";
  assert.equal((await webhook(assinatura(bruto))).status, 200);
  assert.equal((await webhook(assinatura(bruto))).status, 200);
  assert.equal(s.confirmacoes(), 1);
  assert.equal((await (await fetch(rota, { headers })).json()).status, "paid");
  assert.equal((await fetch(rota, { headers: { ...headers, authorization: novoToken() } })).status, 404);
});

function lojaDeTeste() {
  return {
    empresa: {
      "razao-social": "Loja Teste", cnpj: "12.ABC.345/01DE-35",
      endereco: "Endereço de teste", email: dados.email, whatsapp: "+5511900000000"
    },
    politicas: { entrega: "Exemplo", trocas: "Exemplo", privacidade: "Exemplo" },
    avaliacoes: [], entregas: previa.entregas,
    pagamento: "tichupay", ofertaEstrela: "carrinho", apiPix: "https://backend.example.invalid"
  };
}

test("A loja inicia fechada e exige configuração completa e HTTPS para venda", () => {
  const completa = lojaDeTeste();
  assert.equal(ambiente({}, completa).ativo, false);
  assert.throws(() => ambiente({ PIX_ATIVO: "sim" }, completa), /incompleta/);
  const env = { VERCEL_ENV: "production", CHECKOUT_VALIDADO: "sim" };
  assert.throws(() => configurar({ ...completa, empresa: {} }, previa, env), /empresa/);
  const insegura = { ...completa, apiPix: "http://backend.example.invalid" };
  assert.throws(() => configurar(insegura, previa, env), /HTTPS/);
  assert.equal(configurar(completa, previa, env).modo, "venda");
  assert.equal(configurar(completa, previa, { ...env, VERCEL_ENV: "preview" }).modo, "demonstracao");
});

test("CNPJ vazio impede venda na Vercel e no Render e impede o início do Pix ativo", () => {
  const incompleta = lojaDeTeste();
  incompleta.empresa.cnpj = "";
  for (const env of [{ VERCEL_ENV: "production" }, { LOJA_PUBLICA: "sim" }]) {
    assert.throws(() => configurar(incompleta, previa, { ...env, CHECKOUT_VALIDADO: "sim" }), /cnpj/i);
    assert.equal(configurar(incompleta, previa, env).modo, "demonstracao");
  }
  const servidor = {
    PIX_ATIVO: "sim", LOJA_ORIGIN: origem, TICHUPAY_WEBHOOK_SECRET: segredo,
    TICHUPAY_API_KEY: "teste", SUPABASE_URL: "https://banco.example.invalid", SUPABASE_SECRET_KEY: "teste"
  };
  assert.throws(() => ambiente(servidor, incompleta), /cnpj/i);
});

test("Sem ativação o servidor não inicia cobrança mesmo que os serviços estejam configurados", async t => {
  const s = simular();
  const app = criarServidor({ origem, segredo, pedidos: s.pedidos });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(() => app.close());
  const url = "http://127.0.0.1:" + app.address().port;
  const saude = await fetch(url + "/healthz");
  assert.equal((await saude.json()).pixAtivo, false);
  const resp = await fetch(url + "/api/pix", {
    method: "POST",
    headers: { origin: origem, authorization: novoToken(), "Content-Type": "application/json" },
    body: JSON.stringify(entrada)
  });
  assert.equal(resp.status, 503);
  assert.equal(s.chamadas.length, 0);
});

test("Tabela comercial por CEP, oito totais e prazos recalculados no servidor", async () => {
  const { prepararCheckout, consultarEntrega } = require("../public/regras.js");
  assert.deepEqual(loja.entregas, previa.entregas);
  const config = { ...loja, modo: "venda" };
  for (const [cep, uf, frete, dias] of [["01310100","SP",1490,1],["20040002","RJ",2490,2]]) {
    const entrega = consultarEntrega(cep, loja.entregas);
    for (const [bolas, estrela, base] of [[false,false,14900],[true,false,18890],[false,true,17890],[true,true,21880]]) {
      const preco = prepararCheckout({bolas,estrela}, entrega, config);
      const esperado = base + (estrela ? 0 : frete);
      assert.equal(preco.total,esperado);
      assert.equal(preco.entrega.minimo,dias);
      assert.equal(preco.entrega.maximo,dias);
      const s = simular();
      await s.pedidos.iniciar(id, {...entrada, cep, endereco:{...entrada.endereco,uf}, bolas, estrela,
        minimo:dias, maximo:dias, frete:estrela ? 0 : frete, total:preco.total});
      assert.equal(s.chamadas[0].amount,esperado/100);
    }
  }
});
