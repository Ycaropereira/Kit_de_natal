"use strict";

const loja = globalThis.configuracaoLoja;
const demonstracao = loja.modo === "demonstracao";
const moedaBR = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const porId = id => document.getElementById(id);
const dialogo = porId("pedido");
const titulo = porId("titulo-pedido");
const campoCep = porId("cep");
const estrela = porId("estrela");

let bolas = false;
let cotacao = null;
let checkout = null;

function moeda(centavos) {
  return moedaBR.format(centavos / 100);
}

function prazo(entrega) {
  const { minimo, maximo } = entrega;
  if (minimo === maximo) {
    return minimo === 1 ? "1 dia útil" : minimo + " dias úteis";
  }
  return minimo + " a " + maximo + " dias úteis";
}

function elemento(tag, texto, classe) {
  const no = document.createElement(tag);
  no.textContent = texto;
  if (classe) no.className = classe;
  return no;
}

function configurarRodape() {
  const empresa = loja.empresa;
  for (const [id, valor] of Object.entries(empresa)) {
    if (!valor) continue;
    const campo = porId(id);
    if (id === "email" || id === "whatsapp") {
      const link = elemento("a", valor);
      link.href = id === "email" ? "mailto:" + valor : "https://wa.me/" + valor.replace(/\D/g, "");
      campo.replaceChildren(link);
    } else {
      campo.textContent = valor;
    }
  }

  for (const link of document.querySelectorAll("[data-policy]")) {
    link.addEventListener("click", evento => {
      evento.preventDefault();
      porId("texto-politica").textContent = loja.politicas[link.dataset.policy];
      abrirEtapa("politica", link.textContent);
    });
  }
}

function configurarAvaliacoes() {
  const ilustrativo = demonstracao && loja.vitrine && loja.exemplos?.length > 0;
  const comentarios = ilustrativo ? loja.exemplos : loja.avaliacoes;
  if (!comentarios.length || (loja.amostras && !demonstracao)) return;
  porId("aviso-avaliacoes").hidden = !(ilustrativo || loja.amostras);
  if (ilustrativo) {
    porId("avaliacoes").textContent = "Comentários de exemplo";
    porId("aviso-avaliacoes").textContent = "Nomes, fotos e comentários fictícios para demonstrar esta seção.";
  }
  for (const avaliacao of comentarios) {
    const card = elemento("article", "", "review");
    const cabecalho = elemento("div", "", "review-head");
    if (avaliacao.foto) {
      const foto = new Image(43, 43);
      foto.alt = "";
      foto.loading = "lazy";
      foto.src = avaliacao.foto;
      cabecalho.append(foto);
    }
    const pessoa = elemento("div", "");
    pessoa.append(elemento("strong", avaliacao.nome));
    if (ilustrativo || loja.amostras) pessoa.append(elemento("span", "Exemplo fictício", "sample"));
    cabecalho.append(pessoa);
    if (!ilustrativo && !loja.amostras) {
      const estrelas = elemento("span", "★".repeat(avaliacao.nota), "stars");
      estrelas.setAttribute("aria-label", avaliacao.nota + " de 5 estrelas");
      estrelas.setAttribute("role", "img");
      cabecalho.append(estrelas);
    }
    card.append(cabecalho, elemento("blockquote", "“" + avaliacao.texto + "”"));
    porId("comentarios").append(card);
  }
  porId("secao-avaliacoes").hidden = false;
}

function abrirEtapa(id, nome) {
  for (const etapa of dialogo.querySelectorAll(":scope > div[id]")) {
    etapa.hidden = etapa.id !== id;
  }
  titulo.textContent = nome;
  if (!dialogo.open) dialogo.showModal();
  dialogo.scrollTop = 0;
  titulo.focus({ preventScroll: true });
}

function escolhas() {
  return { bolas, estrela: estrela.checked };
}

function atualizarCarrinho() {
  const resumo = pedidos.resumir(escolhas(), cotacao);
  porId("linha-bolas").hidden = !bolas;
  porId("frete-linha").toggleAttribute("data-free", resumo.frete === 0);
  let textoFrete = "A calcular pelo CEP";
  if (resumo.frete !== null) {
    textoFrete = resumo.frete === 0 ? "Grátis" : moeda(resumo.frete);
  }
  porId("frete").textContent = textoFrete;
  porId("prazo").hidden = !cotacao;
  porId("prazo").textContent = cotacao ? "Entrega em " + prazo(cotacao) + " após a aprovação do pagamento." : "";
  porId("rotulo-valor").textContent = resumo.total === null ? "Subtotal dos produtos" : "Total";
  porId("subtotal").value = moeda(resumo.total ?? resumo.subtotal);
  porId("consultar-frete").textContent = cotacao
    ? "Frete e prazo para " + pedidos.formatarCep(cotacao.cep)
    : "Consultar frete e prazo";
}

function mensagemCep(texto = "") {
  porId("erro-cep").hidden = !texto;
  porId("erro-cep").textContent = texto;
  campoCep.setAttribute("aria-invalid", texto ? "true" : "false");
}

function calcularFrete() {
  mensagemCep();
  try {
    cotacao = pedidos.consultarEntrega(campoCep.value, loja.entregas);
    campoCep.value = pedidos.formatarCep(cotacao.cep);
  } catch (erro) {
    cotacao = null;
    mensagemCep(erro.message);
  }
  atualizarCarrinho();
}

function exibirCarrinho(apenasConsulta = false) {
  porId("itens-carrinho").hidden = apenasConsulta;
  porId("oferta-estrela").hidden = loja.ofertaEstrela === "bravopay";
  porId("valor-pedido").hidden = apenasConsulta;
  porId("acoes-carrinho").hidden = apenasConsulta;
  porId("voltar-loja").hidden = !apenasConsulta;
  mensagemCep();
  atualizarCarrinho();
  abrirEtapa("carrinho", apenasConsulta ? "Frete e prazo" : "Seu carrinho");
  if (apenasConsulta) campoCep.focus();
}

function iniciarCompra() {
  if (pixCheckout.retomar()) return;
  bolas = false;
  estrela.checked = false;
  checkout = null;
  abrirEtapa("oferta-bolas", "Complete seu kit");
}

function incluirLinha(nome, valor) {
  const linha = elemento("div", "", "line");
  linha.append(elemento("span", nome), elemento("span", valor));
  porId("linhas-checkout").append(linha);
}

function continuar() {
  if (loja.vitrine) return;
  if (!cotacao || pedidos.limparCep(campoCep.value) !== cotacao.cep) {
    calcularFrete();
    if (!cotacao) campoCep.focus();
    return;
  }
  try {
    checkout = pedidos.prepararCheckout(escolhas(), cotacao, loja);
  } catch (erro) {
    mensagemCep(erro.message);
    return;
  }
  if (checkout.destino) {
    window.location.assign(checkout.destino);
    return;
  }

  pixCheckout.entrega();
}

function revisar() {
  porId("linhas-checkout").replaceChildren();
  for (const item of checkout.itens) incluirLinha(item.nome, moeda(item.valor));
  incluirLinha("Frete", checkout.frete === 0 ? "Grátis" : moeda(checkout.frete));
  porId("entrega-checkout").textContent = "CEP " + pedidos.formatarCep(checkout.entrega.cep)
    + " · Entrega em " + prazo(checkout.entrega) + ".";
  porId("total-checkout").value = moeda(checkout.total);
  abrirEtapa("checkout", "Resumo do pedido");
}

if (loja.vitrine) {
  if (!loja.empresa["razao-social"]) porId("dados").textContent = "Cadastro em confirmação";
  for (const campo of ["endereco", "email", "whatsapp"]) {
    if (!loja.empresa[campo]) porId(campo).parentElement.hidden = true;
  }
  if (!loja.empresa.cnpj) porId("cnpj").parentElement.hidden = true;
  if (!loja.empresa["razao-social"]) {
    porId("razao-social").closest("dl").hidden = true;
    porId("dados").after(elemento("p", "Vendas suspensas até a confirmação dos dados do vendedor."));
  }
  if (!loja.empresa.email && !loja.empresa.whatsapp) {
    porId("email").closest("dl").hidden = true;
    porId("atendimento").textContent = "Políticas da loja";
  }
  porId("aviso-previa").textContent = "Compras temporariamente indisponíveis";
  porId("continuar").textContent = "Vendas ainda não abertas";
  porId("continuar").disabled = true;
  document.querySelectorAll("[data-buy]").forEach(botao => { botao.textContent = "Montar kit por R$ 149"; });
}
porId("aviso-previa").hidden = !demonstracao;
porId("dica-cep").hidden = !loja.freteExemplo;
configurarRodape();
configurarAvaliacoes();

document.querySelectorAll("[data-buy]").forEach(botao => {
  botao.addEventListener("click", iniciarCompra);
});
document.querySelectorAll("[data-close]").forEach(botao => {
  botao.addEventListener("click", () => dialogo.close());
});
porId("consultar-frete").addEventListener("click", () => {
  estrela.checked = false;
  exibirCarrinho(true);
});
porId("voltar-loja").addEventListener("click", () => dialogo.close());
porId("com-bolas").addEventListener("click", () => {
  bolas = true;
  exibirCarrinho();
});
porId("sem-bolas").addEventListener("click", () => {
  bolas = false;
  exibirCarrinho();
});
porId("rever-bolas").addEventListener("click", () => abrirEtapa("oferta-bolas", "Complete seu kit"));
porId("rever-carrinho").addEventListener("click", () => exibirCarrinho());
estrela.addEventListener("change", atualizarCarrinho);

porId("form-frete").addEventListener("submit", evento => {
  evento.preventDefault();
  calcularFrete();
});
campoCep.addEventListener("input", () => {
  cotacao = null;
  mensagemCep();
  const numeros = campoCep.value.replace(/\D/g, "").slice(0, 8);
  if (numeros.length === 8) {
    campoCep.value = numeros;
    calcularFrete();
  } else {
    atualizarCarrinho();
  }
});
porId("cep-exemplo").addEventListener("click", () => {
  campoCep.value = "01001-000";
  calcularFrete();
});
porId("continuar").addEventListener("click", continuar);
