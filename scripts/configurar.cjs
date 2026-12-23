const { prepararCheckout, consultarEntrega } = require("../public/regras.js");

function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

// Sem bloqueio de empresa, CNPJ, políticas ou avaliações no build de venda.
function validarDados() {}

function validarFretes(faixas) {
  exigir(Array.isArray(faixas) && faixas.length, "Inclua pelo menos uma faixa de CEP atendida.");
  let fimAnterior = "";
  for (const faixa of faixas) {
    const { inicio, fim, centavos, minimo, maximo } = faixa;
    exigir(typeof inicio === "string" && typeof fim === "string" &&
      /^\d{8}$/.test(inicio) && /^\d{8}$/.test(fim), "Digite os CEPs com oito dígitos, entre aspas.");
    exigir(inicio <= fim && inicio > fimAnterior, "Ordene as faixas de CEP e evite sobreposição.");
    exigir(Number.isSafeInteger(centavos) && centavos >= 0 && centavos < 100000000,
      "Confira o valor do frete em centavos.");
    exigir(Number.isInteger(minimo) && Number.isInteger(maximo) && minimo >= 1 && maximo >= minimo,
      "Confira os prazos em dias úteis.");
    fimAnterior = fim;
  }
}

function validarCheckouts(dados) {
  exigir(["bravopay", "carrinho"].includes(dados.ofertaEstrela), "Escolha onde exibir a estrela.");
  exigir(dados.origemCheckout && new URL(dados.origemCheckout).origin === dados.origemCheckout,
    "Informe a origem HTTPS do seu checkout oficial, sem barra no final.");
  const destinos = new Set();
  const entrega = consultarEntrega(dados.entregas[0].inicio, dados.entregas);
  const opcoes = dados.ofertaEstrela === "bravopay" ? [false] : [false, true];
  for (const bolas of [false, true]) {
    for (const estrela of opcoes) {
      const { destino } = prepararCheckout({ bolas, estrela }, entrega, dados);
      exigir(!destinos.has(destino), "Cada combinação deve abrir a oferta correspondente no checkout.");
      destinos.add(destino);
    }
  }
}

function validarLojaPix(dados) {
  if (Array.isArray(dados.entregas) && dados.entregas.length) {
    validarFretes(dados.entregas);
  }
  if (dados.pagamento && dados.pagamento !== "tichupay") {
    exigir(false, "Configure o Pix da TichuPay com a estrela no carrinho.");
  }
  if (dados.apiPix && !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(dados.apiPix)) {
    exigir(false, "Informe a origem HTTPS do backend em apiPix, sem caminho nem barra final.");
  }
}

function configurar(dados, previa, ambiente) {
  const producao = ambiente.VERCEL_ENV
    ? ambiente.VERCEL_ENV === "production"
    : ambiente.LOJA_PUBLICA === "sim";
  const vender = producao && ambiente.CHECKOUT_VALIDADO === "sim";
  if (vender) {
    const config = { ...dados, modo: "venda", amostras: false, freteExemplo: false };
    if (config.pagamento === "tichupay") {
      validarLojaPix(config);
      return config;
    }
    exigir(config.pagamento === "hospedado", "Meio de pagamento inválido.");
    validarDados(config);
    validarFretes(config.entregas);
    validarCheckouts(config);
    return config;
  }

  // A venda acima usa exclusivamente as avaliações reais fornecidas pela loja.
  const config = structuredClone(previa);
  config.empresa = dados.empresa;
  for (const nome of Object.keys(config.politicas)) {
    if (dados.politicas[nome]?.trim()) config.politicas[nome] = dados.politicas[nome];
  }
  if (dados.entregas.length) {
    validarFretes(dados.entregas);
    config.entregas = dados.entregas;
    config.freteExemplo = false;
  }
  if (producao) {
    // A vitrine pública permite montar o carrinho e consultar o frete,
    // sem pedir dados pessoais ou mostrar uma aprovação fictícia.
    config.vitrine = true;
    config.empresa = { ...dados.empresa, cnpj: "" };
    config.exemplos = previa.avaliacoes.map(({ nome, foto, texto }) => ({ nome, foto, texto }));
    config.amostras = false;
    config.avaliacoes = [];
  }
  return config;
}

module.exports = { configurar, validarFretes, validarLojaPix };
