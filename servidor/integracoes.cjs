"use strict";

const { createHmac, timingSafeEqual } = require("node:crypto");

function assinaturaValida(corpo, cabecalho, segredo, agora = Date.now()) {
  if (!segredo || typeof cabecalho !== "string" || !Buffer.isBuffer(corpo)) return false;
  const partes = /^t=(\d{10}),\s*v1=([a-f0-9]{64})$/i.exec(cabecalho);
  if (!partes || Math.abs(agora / 1000 - Number(partes[1])) > 300) return false;
  const mac = createHmac("sha256", segredo).update(partes[1] + ".").update(corpo).digest();
  return timingSafeEqual(mac, Buffer.from(partes[2], "hex"));
}

// Os únicos destinos de rede são controlados pelo servidor. Nunca seguir redirecionamentos com chaves.
async function solicitar(enviar, url, opcoes) {
  const resposta = await enviar(url, { ...opcoes, signal: AbortSignal.timeout(8500), redirect: "error" });
  if (!resposta.ok) {
    // Somente etapa e HTTP, nunca chaves, valores, identificadores ou resposta bruta.
    const etapa = url.startsWith("https://tichupay.com/") ? "TichuPay" : "Supabase";
    console.error(etapa, opcoes.method, resposta.status);
    throw new Error("Serviço externo indisponível");
  }
  return resposta.json();
}

function tichupay(chave, enviar = fetch) {
  if (!chave) throw new Error("Chave da TichuPay ausente");
  const base = "https://tichupay.com/api/pix/";
  const headers = { "x-api-key": chave, "Content-Type": "application/json" };

  return {
    async criar(pedido) {
      // Notificações via endpoint global do painel. Não repassar o endereço do comprador.
      const resposta = await solicitar(enviar, base + "create", {
        method: "POST", headers,
        body: JSON.stringify({
          external_id: pedido.id,
          description: pedido.id.startsWith("conf-") ? "Verificacao Pix - Kit de Natal"
            : "Kit de Natal " + pedido.id.slice(6, 16),
          amount: pedido.total_centavos / 100,
          expiration: 1800,
          reuse_pending: false
        })
      });
      if (resposta.success !== true || !resposta.transaction) throw new Error("Pix indisponível");
      return resposta.transaction;
    },
    consultar(id) {
      return solicitar(enviar, base + encodeURIComponent(id), { method: "GET", headers });
    }
  };
}

function supabase(origem, chave, enviar = fetch, { verificacao = false } = {}) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(origem) || !chave?.startsWith("sb_secret_")) {
    throw new Error("Confira SUPABASE_URL e SUPABASE_SECRET_KEY");
  }
  const base = origem + "/rest/v1/" + (verificacao ? "verificacao_pix_natal" : "pedidos_natal");
  const headers = { apikey: chave, "Content-Type": "application/json" };
  const campos = "id,pix_id,status,total_centavos," + (verificacao
    ? "autorizar_ate,liquido_centavos,taxa_centavos,webhook_em" : "dados");
  const filtro = id => "?id=eq." + encodeURIComponent(id) + "&select=" + campos;

  async function buscar(id) {
    const linhas = await solicitar(enviar, base + filtro(id), { method: "GET", headers });
    return linhas[0] || null;
  }

  return {
    buscar,
    async reservar(pedido) {
      if (verificacao) throw new Error("Reserva administrativa obrigatória");
      const linhas = await solicitar(enviar, base + "?on_conflict=id&select=" + campos, {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify(pedido)
      });
      return linhas[0] || buscar(pedido.id);
    },
    async marcarWebhook(pedido) {
      if (!verificacao || pedido.status !== "paid" || pedido.webhook_em) return;
      await solicitar(enviar, base + filtro(pedido.id) + "&status=eq.paid&webhook_em=is.null", {
        method: "PATCH", headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ webhook_em: new Date().toISOString() })
      });
    },
    async registrar(pedido, pix) {
      const mudanca = { pix_id: pix.id, status: pix.status };
      const pago = pix.status === "paid";
      if (pago) mudanca.pago_em = pix.paid_at || new Date().toISOString();
      if (verificacao && Number.isFinite(pix.net_amount) && Number.isFinite(pix.fee)) {
        const liquido = Math.round(pix.net_amount * 100);
        const taxa = Math.round(pix.fee * 100);
        if (liquido + taxa === pedido.total_centavos) {
          mudanca.liquido_centavos = liquido;
          mudanca.taxa_centavos = taxa;
        }
      }
      // Apenas uma transição para paid. Uma resposta atrasada nunca desfaz um pagamento.
      const condicao = pago ? "neq.paid" : "eq.pending";
      const consulta = filtro(pedido.id) + "&status=" + condicao +
        "&or=(pix_id.is.null,pix_id.eq." + encodeURIComponent(pix.id) + ")";
      const linhas = await solicitar(enviar, base + consulta, {
        method: "PATCH", headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify(mudanca)
      });
      return linhas[0] || buscar(pedido.id);
    }
  };
}

module.exports = { assinaturaValida, tichupay, supabase };
