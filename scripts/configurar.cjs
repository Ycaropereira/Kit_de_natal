const { prepararCheckout, consultarEntrega } = require("../public/regras.js");

function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

function validarCnpj(valor) {
  const doc = String(valor).toUpperCase().replace(/[.\/ -]/g, "");
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(doc) || new Set(doc).size === 1) return false;
  for (const tamanho of [12, 13]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) {
      soma += (doc.charCodeAt(i) - 48) * ((tamanho - i - 1) % 8 + 2);
    }
    const resto = soma % 11;
    if (Number(doc[tamanho]) !== (resto < 2 ? 0 : 11 - resto)) return false;
  }
  return true;
}

// Somente estes campos de identificação podem ser publicados no rodapé.
// As credenciais de pagamento e do banco nunca fazem parte deste objeto.
function dadosComEmpresa(dados, ambiente) {
  const empresa = { ...dados.empresa };
  const campos = {
    "razao-social": "LOJA_RAZAO_SOCIAL", cnpj: "LOJA_CNPJ", endereco: "LOJA_ENDERECO",
    email: "LOJA_EMAIL", whatsapp: "LOJA_WHATSAPP"
  };
  for (const [campo, chave] of Object.entries(campos)) {
    if (typeof ambiente[chave] === "string") empresa[campo] = ambiente[chave].trim();
  }
  return { ...dados, empresa };
}

function validarDados(dados) {
  for (const id of ["razao-social", "cnpj", "endereco", "email", "whatsapp"]) {
    exigir(dados.empresa[id]?.trim(), "Preencha o campo da empresa " + id);
  }
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.empresa.email), "Confira o e-mail de atendimento.");
  exigir(/^55\d{10,11}$/.test(dados.empresa.whatsapp.replace(/\D/g, "")), "Inclua o código 55 e o DDD no WhatsApp.");
  exigir(validarCnpj(dados.empresa.cnpj), "Confira os dígitos do CNPJ da empresa.");
  for (const politica of ["entrega", "trocas", "privacidade"]) {
    exigir(dados.politicas[politica]?.trim(), "Preencha a política de " + politica);
  }
  for (const item of dados.avaliacoes) {
    exigir(item.nome?.trim() && item.texto?.trim(), "Informe nome e texto da avaliação.");
    exigir(Number.isInteger(item.nota) && item.nota >= 1 && item.nota <= 5, "Use notas de 1 a 5.");
    if (item.foto) {
      exigir(/^imagens\/[a-z0-9_-]+\.(?:webp|jpe?g|png)$/i.test(item.foto), "Use uma imagem local na avaliação.");
    }
  }
}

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
  validarDados(dados);
  validarFretes(dados.entregas);
  exigir(dados.pagamento === "tichupay" && dados.ofertaEstrela === "carrinho",
    "Configure o Pix da TichuPay com a estrela no carrinho.");
  exigir(/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(dados.apiPix),
    "Informe a origem HTTPS do backend em apiPix, sem caminho nem barra final.");
}

function configurar(dados, previa, ambiente) {
  const producao = ambiente.VERCEL_ENV
    ? ambiente.VERCEL_ENV === "production"
    : ambiente.LOJA_PUBLICA === "sim";
  if (producao) dados = dadosComEmpresa(dados, ambiente);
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
    // A vitrine sem vendas não publica a identificação pessoal do MEI.
    // O canal de atendimento só aparece se for informado para a vitrine.
    const whatsapp = ambiente.LOJA_WHATSAPP?.trim();
    config.empresa = whatsapp ? { whatsapp } : {};
    config.exemplos = previa.avaliacoes.map(({ nome, foto, texto }) => ({ nome, foto, texto }));
    config.amostras = false;
    config.avaliacoes = [];
  }
  return config;
}

module.exports = { configurar, dadosComEmpresa, validarFretes, validarLojaPix, validarCnpj };
