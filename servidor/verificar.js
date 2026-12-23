"use strict";
(() => {
  const el = id => document.getElementById(id);
  const moeda = v => (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const referencia = location.hash.slice(1);
  let ocupado = false;
  let timer, limite;
  const texto = (id, valor) => {
    el(id).textContent = valor;
    el(id).hidden = !valor;
  };
  function limpar() {
    clearTimeout(limite);
    el("pagar").hidden = true;
    el("codigo").value = "";
    el("qr").removeAttribute("src");
    el("qr").hidden = true;
  }
  function exibir(d) {
    if (d.total !== 100) throw new Error("Valor inesperado");
    el("gerar").hidden = d.status !== "ready";
    el("consultar").hidden = d.status === "ready";
    if (d.status !== "pending") limpar();
    if (d.status === "ready") {
      texto("estado", "Pronto para gerar um único Pix");
      return;
    }
    if (d.status === "paid") {
      texto("estado", "Pagamento confirmado pela TichuPay");
      texto("aviso", "Pagamento concluído. Não pague novamente.");
      if (Number.isInteger(d.liquido) && Number.isInteger(d.taxa)) {
        texto("valorLiquido", "Líquido de " + moeda(d.liquido) + " · Taxa de " + moeda(d.taxa));
      }
      texto("sinal", d.webhook ? "Webhook recebido e validado." : "Aguardando confirmação do webhook.");
      el("consultar").hidden = d.webhook;
      if (!d.webhook) timer = setTimeout(() => atualizar(), 10000);
      return;
    }
    if (d.status === "expired" || d.status === "cancelled") {
      texto("estado", d.status === "expired" ? "Este Pix expirou" : "Este Pix foi cancelado");
      texto("aviso", "Se já pagou, confira o status antes de qualquer nova tentativa.");
      return;
    }
    if (d.status !== "pending" || !d.codigo) throw new Error("Pix incompleto");
    const fim = new Date(d.expira);
    const vencer = () => {
      limpar();
      texto("estado", "O prazo para pagar terminou");
    };
    if (!(fim > new Date())) return vencer();
    clearTimeout(limite);
    limite = setTimeout(vencer, fim.getTime() - Date.now());
    texto("estado", "Aguardando pagamento");
    el("pagar").hidden = false;
    el("codigo").value = d.codigo;
    if (d.qr && d.qr !== el("qr").getAttribute("src")) {
      el("qr").src = d.qr;
      el("qr").hidden = false;
    }
    texto("prazo", "Válido até " + fim.toLocaleTimeString("pt-BR", {timeZone:"America/Sao_Paulo"}) + " (Brasília)");
    timer = setTimeout(() => atualizar(), 10000);
  }
  async function atualizar(criar = false) {
    if (ocupado || (!criar && document.hidden)) return;
    ocupado = true;
    clearTimeout(timer);
    el("gerar").disabled = el("consultar").disabled = true;
    texto("erro", "");
    try {
      const r = await fetch("/api/verificacao", {
        method: criar ? "POST" : "GET",
        headers: { Authorization: "Bearer " + referencia },
        cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(45000)
      });
      if ([401,403,404,410].includes(r.status)) {
        limpar();
        el("gerar").hidden = el("consultar").hidden = true;
        texto("estado", "Link inválido ou encerrado");
        texto("aviso", "Use o link completo que recebeu para esse Pix.");
        return;
      }
      if (!r.ok) throw new Error();
      exibir(await r.json());
    } catch {
      el("consultar").hidden = false;
      texto("erro", "Falha ao consultar. Se já pagou, não repita o pagamento. Verifique novamente.");
      timer = setTimeout(() => atualizar(), 20000);
    } finally {
      ocupado = false;
      el("gerar").disabled = el("consultar").disabled = false;
    }
  }
  el("qr").onerror = () => { el("qr").hidden = true; };
  el("copiar").onclick = async () => {
    const campo = el("codigo");
    try {
      await navigator.clipboard.writeText(campo.value);
      el("copiar").textContent = "Código copiado";
      setTimeout(() => { el("copiar").textContent = "Copiar código Pix"; }, 2500);
    } catch {
      campo.select();
      el("copiar").textContent = "Copie o texto selecionado";
    }
  };
  el("consultar").onclick = () => atualizar();
  el("gerar").onclick = () => atualizar(true);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizar(); });
  atualizar();
})();
