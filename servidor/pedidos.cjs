"use strict";

const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const { consultarEntrega, conferirRegiao, resumir } = require("../public/regras.js");

class ErroLoja extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function exigir(condicao, mensagem = "Confira os dados do pedido.", status = 400) {
  if (!condicao) throw new ErroLoja(status, mensagem);
}

// O segredo aleatório do navegador nunca é enviado ao provedor nem gravado no banco.
function identificar(autorizacao) {
  exigir(/^Bearer [a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(autorizacao),
    "Sessão inválida.", 401);
  return "natal-" + createHash("sha256").update(autorizacao).digest("hex").slice(0, 32);
}

function texto(valor, min, max) {
  exigir(typeof valor === "string" && !/[\x00-\x1f\x7f]/.test(valor));
  const limpo = valor.trim();
  exigir(limpo.length >= min && limpo.length <= max);
  return limpo;
}

function montarPedido(id, entrada, faixas) {
  exigir(entrada && entrada.bolas === false && entrada.estrela === false,
    "Os adicionais não estão mais disponíveis. Atualize a página e confira o carrinho.");
  exigir(typeof entrada.cep === "string");
  let entrega;
  try {
    entrega = consultarEntrega(entrada.cep, faixas);
  } catch {
    throw new ErroLoja(400, "Confira o CEP e a disponibilidade de entrega.");
  }
  const { bolas, estrela, cliente, endereco } = entrada;
  const resumo = resumir(entrega);
  exigir(entrada.total === resumo.total && entrada.frete === resumo.frete &&
    entrada.minimo === entrega.minimo && entrada.maximo === entrega.maximo,
    "O valor ou prazo mudou. Atualize a página e confira o carrinho.", 409);
  exigir(cliente && endereco);
  const contato = {
    nome: texto(cliente.nome, 3, 100),
    email: texto(cliente.email, 5, 180).toLowerCase(),
    telefone: texto(cliente.telefone, 10, 20).replace(/[ ().+-]/g, "")
  };
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contato.email), "Confira o e-mail.");
  exigir(/^(55)?[1-9]\d{9,10}$/.test(contato.telefone), "Confira o telefone com DDD.");
  const destino = {
    cep: entrega.cep,
    rua: texto(endereco.rua, 2, 140),
    numero: texto(endereco.numero, 1, 16),
    complemento: texto(endereco.complemento ?? "", 0, 100),
    bairro: texto(endereco.bairro, 2, 100),
    cidade: texto(endereco.cidade, 2, 100),
    uf: texto(endereco.uf, 2, 2).toUpperCase()
  };
  const ufs = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO";
  exigir(ufs.split(" ").includes(destino.uf), "Confira a sigla do estado.");
  exigir(conferirRegiao(entrega.cep, destino.uf), "O CEP e a UF indicam regiões de entrega diferentes.");
  return {
    id, total_centavos: resumo.total,
    dados: {
      cliente: contato, endereco: destino, bolas, estrela, itens: resumo.itens,
      frete: resumo.frete, minimo: entrega.minimo, maximo: entrega.maximo
    }
  };
}

function mesmaCobranca(pedido, tx) {
  return tx && typeof tx.id === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(tx.id) &&
    (!pedido.pix_id || tx.id === pedido.pix_id) && tx.external_id === pedido.id &&
    tx.amount === pedido.total_centavos / 100;
}

function validarPix(pedido, tx) {
  exigir(mesmaCobranca(pedido, tx) && ["pending", "paid", "expired", "cancelled"].includes(tx.status),
    "Não foi possível validar a cobrança. Tente consultar novamente.", 502);
}

function resposta(pedido, tx) {
  const dados = { pedido: pedido.id, total: pedido.total_centavos, status: pedido.status };
  if (pedido.id.startsWith("conf-")) {
    dados.liquido = pedido.liquido_centavos ?? null;
    dados.taxa = pedido.taxa_centavos ?? null;
    dados.webhook = Boolean(pedido.webhook_em);
  }
  if (pedido.status !== "pending") return dados;
  exigir(typeof tx.pix_copia_cola === "string" && tx.pix_copia_cola.length > 0 &&
    Number.isFinite(Date.parse(tx.expires_at)), "Pix incompleto. Tente novamente.", 502);
  const imagem = String(tx.qr_code_base64 || "").replace(/^data:image\/png;base64,/, "");
  return {
    ...dados, codigo: tx.pix_copia_cola, expira: tx.expires_at,
    qr: /^[A-Za-z0-9+/]+={0,2}$/.test(imagem) ? "data:image/png;base64," + imagem : null
  };
}

function servico({ banco, gateway, faixas, verificacao = false }) {
  const formato = verificacao ? /^conf-[0-9a-f]{32}$/ : /^natal-[0-9a-f]{32}$/;
  const emCurso = new Map();
  async function sincronizar(pedido, tx) {
    validarPix(pedido, tx);
    if (pedido.status === tx.status && pedido.pix_id === tx.id) return pedido;
    const atualizado = await banco.registrar(pedido, tx);
    exigir(atualizado?.pix_id === tx.id && (tx.status !== "paid" || atualizado.status === "paid"),
      "A confirmação está em processamento.", 503);
    return atualizado;
  }

  async function consultar(pedido) {
    if (pedido.status === "paid") return resposta(pedido);
    const tx = await gateway.consultar(pedido.pix_id || pedido.id);
    return resposta(await sincronizar(pedido, tx), tx);
  }

  async function emitir(pedido) {
    if (pedido.pix_id) return consultar(pedido);
    let tx = await gateway.criar(pedido);
    validarPix(pedido, tx);
    // Em uma repetição o POST pode retornar um pagamento já concluído.
    if (tx.status !== "pending") {
      const anterior = tx;
      tx = await gateway.consultar(anterior.id);
      exigir(tx?.id === anterior.id, "Cobrança divergente.", 502);
    }
    return resposta(await sincronizar(pedido, tx), tx);
  }

  return {
    // Só o administrador reserva a referência. A mesma chave de idempotência
    // vale mesmo após reiniciar o servidor. O navegador não define o preço.
    async conferir(id, criar = false) {
      exigir(verificacao && formato.test(id), "Link inválido.", 404);
      const pedido = await banco.buscar(id);
      exigir(pedido?.id === id && pedido.total_centavos === 100, "Link não autorizado.", 404);
      if (pedido.pix_id) return consultar(pedido);
      exigir(pedido.status === "pending" && Date.parse(pedido.autorizar_ate) > Date.now(),
        "O prazo para gerar este Pix terminou.", 410);
      if (!criar) return { status: "ready", total: 100 };
      if (!emCurso.has(id)) emCurso.set(id, emitir(pedido).finally(() => emCurso.delete(id)));
      return emCurso.get(id);
    },

    async iniciar(id, entrada) {
      exigir(!verificacao, "Operação indisponível.", 403);
      const novo = montarPedido(id, entrada, faixas);
      const pedido = await banco.reservar(novo);
      exigir(pedido && pedido.total_centavos === novo.total_centavos &&
        isDeepStrictEqual(pedido.dados, novo.dados),
        "Já existe outro pedido nesta sessão. Confira o Pix anterior.", 409);
      return emitir(pedido);
    },

    async consultar(id) {
      const pedido = await banco.buscar(id);
      exigir(pedido, "Pedido não encontrado.", 404);
      return consultar(pedido);
    },

    async notificar(evento) {
      if (evento?.event !== "payment.confirmed" || typeof evento.external_id !== "string" || !formato.test(evento.external_id)) return;
      const pedido = await banco.buscar(evento.external_id);
      exigir(pedido, "Pedido ainda indisponível.", 503);
      exigir(evento.status === "paid" && mesmaCobranca(pedido, {
        id: evento.transaction_id, external_id: evento.external_id, amount: evento.amount
      }), "Evento divergente.", 422);
      if (pedido.status === "paid") {
        if (verificacao) await banco.marcarWebhook(pedido);
        return;
      }
      // Confirmação independente. Um 503 permite nova tentativa em caso de atraso na API.
      const tx = await gateway.consultar(evento.transaction_id);
      exigir(tx?.status === "paid" && tx.id === evento.transaction_id, "Aguardando confirmação.", 503);
      const atualizado = await sincronizar(pedido, tx);
      if (verificacao) await banco.marcarWebhook(atualizado);
    }
  };
}

module.exports = { ErroLoja, exigir, identificar, montarPedido, servico };
