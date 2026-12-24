"use strict";

const pixCheckout = (() => {
  const form = porId("form-entrega");
  const chaveSessao = "kit-natal.pix";
  const exemplo = {
    nome: "Cliente de exemplo", telefone: "(11) 90000-0000", email: "cliente@example.invalid",
    rua: "Rua de Exemplo", numero: "100", complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP"
  };
  let pedido;
  let token;
  let pendente = false;
  let ocupado = false;
  let consulta;
  let prazoPix;

  function erro(id, mensagem = "") {
    porId(id).hidden = !mensagem;
    porId(id).textContent = mensagem;
  }

  function sessao(novoToken) {
    token = novoToken;
    try {
      if (token) sessionStorage.setItem(chaveSessao, token);
      else sessionStorage.removeItem(chaveSessao);
    } catch { /* Navegadores sem armazenamento usam apenas a memória desta aba. */ }
  }

  if (demonstracao) {
    for (const [nome, valor] of Object.entries(exemplo)) {
      const campo = form.elements.namedItem(nome);
      campo.autocomplete = "off";
      campo.value = valor;
      campo.readOnly = true;
    }
  } else {
    porId("nota-entrega").hidden = true;
    porId("aviso-checkout").hidden = true;
    porId("finalizar").textContent = "Gerar Pix";
    if (loja.pagamento === "tichupay") {
      try { token = sessionStorage.getItem(chaveSessao); } catch { /* Opcional. */ }
      pendente = !!token;
    }
  }

  function entrega() {
    erro("erro-dados");
    porId("cep-confirmado").value = pedidos.formatarCep(checkout.entrega.cep);
    abrirEtapa("dados-entrega", "Dados de entrega");
  }

  form.addEventListener("submit", e => {
    e.preventDefault();
    const campos = new FormData(form);
    const valor = nome => campos.get(nome).trim();
    const cliente = { nome: valor("nome"), email: valor("email"), telefone: valor("telefone") };
    const endereco = {
      rua: valor("rua"), numero: valor("numero"), bairro: valor("bairro"),
      complemento: valor("complemento"), cidade: valor("cidade"), uf: valor("uf").toUpperCase()
    };
    if (!/^(55)?[1-9]\d{9,10}$/.test(cliente.telefone.replace(/[ ().+-]/g, ""))) {
      erro("erro-dados", "Confira o telefone com DDD.");
      form.elements.telefone.focus();
      return;
    }
    const { cep, minimo, maximo } = checkout.entrega;
    if (!demonstracao && !pedidos.conferirRegiao(cep, endereco.uf)) {
      erro("erro-dados", "O CEP e a UF indicam regiões de entrega diferentes. Confira os dois campos.");
      form.elements.uf.focus();
      return;
    }
    // Mantém o formato esperado pelas versões anteriores da API.
    const novo = { bolas: false, estrela: false, cliente, endereco, cep, minimo, maximo,
      total: checkout.total, frete: checkout.frete };
    if (JSON.stringify(pedido) !== JSON.stringify(novo)) sessao(null);
    pedido = novo;
    porId("destinatario").textContent = cliente.nome;
    porId("endereco-checkout").textContent = [endereco.rua, endereco.numero, endereco.complemento,
      endereco.bairro, endereco.cidade + " – " + endereco.uf].filter(Boolean).join(", ");
    erro("erro-pix");
    revisar();
  });

  function ocupar(valor) {
    ocupado = valor;
    for (const botao of dialogo.querySelectorAll("button")) botao.disabled = valor;
  }

  function parar() {
    clearTimeout(consulta);
    clearInterval(prazoPix);
  }

  function concluir(texto) {
    parar();
    pendente = false;
    sessao(null);
    if (!demonstracao) form.reset();
    pedido = null;
    porId("pix-codigo").value = "";
    porId("pix-qr").removeAttribute("src");
    porId("resultado").textContent = texto;
    abrirEtapa("conclusao", demonstracao ? "Simulação concluída" : "Pagamento confirmado");
  }

  function iniciarTela() {
    parar();
    for (const id of ["pix-qr", "pix-instrucao", "pix-prazo", "pix-id", "pix-codigo",
      "copiar-pix", "consultar-pix", "sair-pix"]) porId(id).hidden = true;
    for (const id of ["pix-demo", "simular-pago", "rever-pix"]) porId(id).hidden = !demonstracao;
    porId("pix-valor").textContent = demonstracao ? moeda(checkout.total) : "";
    porId("pix-situacao").textContent = demonstracao ? "Total da simulação" : "Consultando seu pagamento…";
    porId("copiar-pix").textContent = "Copiar código Pix";
    erro("erro-consulta");
    abrirEtapa("pagamento", "Pagamento via Pix");
  }

  async function requisicao(criar) {
    const opcoes = {
      method: criar ? "POST" : "GET", headers: { Authorization: "Bearer " + token },
      credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(90000)
    };
    if (criar) {
      opcoes.headers["Content-Type"] = "application/json";
      opcoes.body = JSON.stringify(pedido);
    }
    const resp = await fetch(loja.apiPix + "/api/pix", opcoes);
    const dados = await resp.json();
    if (!resp.ok) {
      const falha = new Error("Falha no pagamento");
      falha.aviso = dados.erro;
      falha.status = resp.status;
      throw falha;
    }
    if (!Number.isSafeInteger(dados.total) || (pedido && dados.total !== pedido.total)) {
      throw new Error("Resposta divergente");
    }
    return dados;
  }

  function mostrar(dados) {
    parar();
    erro("erro-consulta");
    if (dados.status === "paid") {
      concluir("Recebemos " + moeda(dados.total) + " via Pix. Guarde o número do pedido para acompanhar a entrega.\n\n" + dados.pedido);
      return;
    }
    porId("pix-valor").textContent = moeda(dados.total);
    porId("pix-id").textContent = "Pedido " + dados.pedido;
    porId("pix-id").hidden = false;
    if (dados.status === "expired" || dados.status === "cancelled") {
      pendente = false;
      sessao(null);
      iniciarTela();
      porId("pix-situacao").textContent = dados.status === "expired" ? "Este Pix expirou." : "Este Pix foi cancelado.";
      porId("sair-pix").hidden = false;
      return;
    }
    if (dados.status !== "pending" || !dados.codigo) throw new Error("Resposta incompleta");
    const qr = porId("pix-qr");
    if (dados.qr && qr.getAttribute("src") !== dados.qr) qr.src = dados.qr;
    porId("pix-codigo").value = dados.codigo;
    porId("consultar-pix").hidden = false;
    porId("pix-prazo").hidden = false;
    function contar() {
      const segundos = Math.ceil((Date.parse(dados.expira) - Date.now()) / 1000);
      const valido = segundos > 0;
      qr.hidden = !dados.qr || !valido;
      for (const id of ["pix-codigo", "pix-instrucao", "copiar-pix"]) porId(id).hidden = !valido;
      const situacao = valido ? "Aguardando pagamento" : "Verifique o status antes de pagar";
      if (porId("pix-situacao").textContent !== situacao) porId("pix-situacao").textContent = situacao;
      porId("pix-prazo").textContent = valido
        ? "Código válido por " + Math.floor(segundos / 60) + " min e " + String(segundos % 60).padStart(2, "0") + " s"
        : "O prazo do código terminou.";
    }
    contar();
    prazoPix = setInterval(contar, 1000);
    consulta = setTimeout(atualizar, 12000);
  }

  async function atualizar() {
    if (ocupado || !pendente || !dialogo.open || porId("pagamento").hidden) return;
    clearTimeout(consulta);
    if (document.hidden) {
      consulta = setTimeout(atualizar, 12000);
      return;
    }
    const atual = token;
    porId("consultar-pix").disabled = true;
    try {
      const dados = await requisicao(false);
      if (atual === token && dialogo.open && !porId("pagamento").hidden) mostrar(dados);
    } catch (e) {
      if (atual !== token || !dialogo.open || porId("pagamento").hidden) return;
      if (e.status === 404) {
        sessao(null);
        pendente = false;
        porId("sair-pix").hidden = false;
        porId("pix-situacao").textContent = "Pedido não encontrado";
      } else {
        porId("consultar-pix").hidden = false;
        erro("erro-consulta", "Ainda não conseguimos consultar o Pix. Se já pagou, aguarde a confirmação sem pagar de novo.");
        consulta = setTimeout(atualizar, 20000);
      }
    } finally {
      porId("consultar-pix").disabled = false;
    }
  }

  function retomar() {
    if (!pendente) return false;
    iniciarTela();
    atualizar();
    return true;
  }

  porId("finalizar").addEventListener("click", async () => {
    if (ocupado || !pedido) return;
    if (demonstracao) return iniciarTela();
    if (!token) sessao(crypto.randomUUID());
    ocupar(true);
    erro("erro-pix");
    porId("finalizar").textContent = "Gerando Pix…";
    const aviso = porId("processamento");
    const espera = setTimeout(() => {
      aviso.textContent = "A primeira conexão pode levar cerca de um minuto. Aguarde nesta tela para receber o mesmo Pix.";
      aviso.hidden = false;
    }, 5000);
    try {
      const dados = await requisicao(true);
      sessao(token);
      pendente = true;
      iniciarTela();
      mostrar(dados);
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 409) sessao(null);
      erro("erro-pix", e.aviso || "Não conseguimos gerar o Pix. Tente novamente com o mesmo pedido.");
    } finally {
      clearTimeout(espera);
      aviso.hidden = true;
      ocupar(false);
      porId("finalizar").textContent = "Gerar Pix";
    }
  });
  porId("copiar-pix").addEventListener("click", async () => {
    const codigo = porId("pix-codigo");
    try {
      await navigator.clipboard.writeText(codigo.value);
      porId("copiar-pix").textContent = "Código copiado";
    } catch {
      codigo.focus();
      codigo.select();
      porId("copiar-pix").textContent = "Copie o código selecionado";
    }
  });
  porId("simular-pago").addEventListener("click", () => {
    if (demonstracao && checkout) concluir("Total simulado de " + moeda(checkout.total) +
      ". Esta é uma prévia. Nenhum pedido ou pagamento foi gerado.");
  });
  porId("sair-pix").addEventListener("click", () => dialogo.close());
  porId("consultar-pix").addEventListener("click", atualizar);
  porId("editar-entrega").addEventListener("click", entrega);
  porId("editar-itens").addEventListener("click", () => exibirCarrinho());
  porId("rever-pix").addEventListener("click", revisar);
  dialogo.addEventListener("cancel", e => { if (ocupado) e.preventDefault(); });
  dialogo.addEventListener("close", parar);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && pendente && !ocupado) atualizar();
  });
  if (pendente) retomar();
  return { entrega, retomar };
})();
