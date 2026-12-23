const { test } = require("node:test");
const assert = require("node:assert/strict");
const pedidos = require("../public/regras.js");
const { configurar, validarFretes } = require("../scripts/configurar.cjs");
const modelo = require("../loja.json");
require("../public/configuracao.js");

const previa = globalThis.configuracaoLoja;
const ativacao = { VERCEL_ENV: "production", CHECKOUT_VALIDADO: "sim" };
const cotacao = pedidos.consultarEntrega("01001-000", previa.entregas);
const cenarios = [
  { bolas: false, estrela: false, oferta: "kit", subtotal: 14900, total: 16390 },
  { bolas: true, estrela: false, oferta: "kitBolas", subtotal: 18890, total: 20380 },
  { bolas: false, estrela: true, oferta: "kitEstrela", subtotal: 17890, total: 17890 },
  { bolas: true, estrela: true, oferta: "kitBolasEstrela", subtotal: 21880, total: 21880 }
];

function dadosTeste() {
  const dados = structuredClone(modelo);
  dados.empresa = {
    "razao-social": "Empresa de teste",
    cnpj: "12.ABC.345/01DE-35",
    endereco: "Endereço de teste",
    email: "loja@example.invalid",
    whatsapp: "+55 11 90000-0000"
  };
  dados.politicas = { entrega: "Teste", trocas: "Teste", privacidade: "Teste" };
  dados.avaliacoes = [];
  dados.entregas = structuredClone(previa.entregas);
  dados.pagamento = "hospedado";
  dados.ofertaEstrela = "carrinho";
  dados.origemCheckout = "https://checkout.example.invalid";
  for (const cenario of cenarios) {
    dados.checkouts[cenario.oferta] = {
      centavos: cenario.subtotal,
      url: dados.origemCheckout + "/" + cenario.oferta
    };
  }
  return dados;
}

for (const cenario of cenarios) {
  test("Total em centavos e entrega de " + cenario.oferta, () => {
    const resumo = pedidos.resumir(cenario, cotacao);
    assert.equal(resumo.subtotal, cenario.subtotal);
    assert.equal(resumo.total, cenario.total);
    assert.equal(resumo.frete, cenario.estrela ? 0 : 1490);
    const simulado = pedidos.prepararCheckout(cenario, cotacao, previa);
    assert.deepEqual(simulado, { ...resumo, destino: null, entrega: cotacao });
    assert.equal(simulado.entrega.minimo, 1);
    assert.equal(simulado.entrega.maximo, 1);
  });

  test("Destino hospedado da oferta " + cenario.oferta, () => {
    const teste = configurar(dadosTeste(), previa, ativacao);
    const saida = pedidos.prepararCheckout(cenario, cotacao, teste);
    assert.equal(saida.destino, teste.origemCheckout + "/" + cenario.oferta);
    assert.equal(saida.total, cenario.total);
    assert.equal(saida.oferta, cenario.oferta);
  });
}

test("Retirar a estrela restaura cada tarifa e mantém o prazo", () => {
  for (const faixa of previa.entregas) {
    for (const cep of [faixa.inicio, faixa.fim]) {
      const entrega = pedidos.consultarEntrega(cep, previa.entregas);
      const com = pedidos.resumir({ bolas: true, estrela: true }, entrega);
      const sem = pedidos.resumir({ bolas: true, estrela: false }, entrega);
      assert.equal(com.frete, 0);
      assert.equal(sem.frete, faixa.centavos);
      assert.equal(sem.total, 18890 + faixa.centavos);
      assert.equal(entrega.minimo, faixa.minimo);
      assert.equal(entrega.maximo, faixa.maximo);
    }
  }
});

test("CEP incompleto, desatendido ou cotação antiga impedem o checkout", () => {
  assert.throws(() => pedidos.consultarEntrega("123", previa.entregas), /oito números/);
  assert.throws(() => pedidos.consultarEntrega("00000-000", previa.entregas), /indisponível/);
  assert.throws(() => pedidos.prepararCheckout(cenarios[3], null, previa), /CEP/);
  const falsa = { ...cotacao, centavos: 0 };
  assert.throws(() => pedidos.prepararCheckout(cenarios[0], falsa, previa), /cotação mudou/);
});

test("Dados pendentes bloqueiam vendas e exemplos não entram nas avaliações de clientes", () => {
  const envio = configurar(modelo, previa, { VERCEL_ENV: "production" });
  assert.equal(envio.modo, "demonstracao");
  assert.deepEqual(envio.avaliacoes, []);
  assert.equal(envio.amostras, false);
  assert.equal(previa.avaliacoes.length, 3);
  assert.throws(() => configurar({ ...modelo, empresa: {} }, previa, ativacao), /empresa/);
  const rascunho = configurar(dadosTeste(), previa, { VERCEL_ENV: "preview", CHECKOUT_VALIDADO: "sim" });
  assert.equal(rascunho.modo, "demonstracao");
});

test("Order bump nativo usa duas ofertas e evita a segunda seleção", () => {
  const dados = dadosTeste();
  dados.ofertaEstrela = "bravopay";
  delete dados.checkouts.kitEstrela;
  delete dados.checkouts.kitBolasEstrela;
  const nativo = configurar(dados, previa, ativacao);
  assert.equal(pedidos.prepararCheckout(cenarios[1], cotacao, nativo).oferta, "kitBolas");
  assert.throws(() => pedidos.prepararCheckout(cenarios[2], cotacao, nativo), /estrela/);
});

test("Recusa faixas sobrepostas, fretes inválidos, URL divergente e preço incorreto", () => {
  const faixa = previa.entregas[0];
  assert.throws(() => validarFretes([faixa, faixa]), /sobreposição/);
  assert.throws(() => validarFretes([{ ...faixa, centavos: -1 }]), /centavos/);
  const dados = dadosTeste();
  dados.checkouts.kitEstrela.url = "https://externo.example.invalid/oferta";
  assert.throws(() => configurar(dados, previa, ativacao), /endereço/);
  const precoErrado = dadosTeste();
  precoErrado.checkouts.kit.centavos = 1;
  assert.throws(() => configurar(precoErrado, previa, ativacao), /indisponível/);
});

test("Build público no Render exige liberação, dados da loja e CNPJ com dígitos válidos", () => {
  const { validarCnpj } = require("../scripts/configurar.cjs");
  assert.equal(validarCnpj("00.000.000/0000-00"), false);
  assert.equal(validarCnpj("12.ABC.345/01DE-35"), true);
  assert.equal(validarCnpj("12.ABC.345/01DE-36"), false);
  const loja = dadosTeste();
  const env = { LOJA_PUBLICA:"sim", CHECKOUT_VALIDADO:"sim" };
  const demo = configurar(loja, previa, { LOJA_PUBLICA:"sim" });
  assert.equal(demo.modo,"demonstracao");
  assert.equal(demo.avaliacoes.length,0);
  assert.equal(demo.exemplos.length,3);
  assert.ok(demo.exemplos.every(item => !("nota" in item)));
  const ativa = configurar(loja, previa, env);
  assert.equal(ativa.modo,"venda");
  assert.equal(ativa.exemplos,undefined);
  assert.deepEqual(ativa.avaliacoes,[]);
  loja.empresa.cnpj = "";
  assert.throws(() => configurar(loja, previa, env), /cnpj/i);
  loja.empresa.cnpj = "00.000.000/0000-00";
  assert.throws(() => configurar(loja, previa, env), /CNPJ/);
  assert.equal(configurar(loja, previa, {...env,VERCEL_ENV:"preview"}).modo,"demonstracao");
});

test("Identificação pública por ambiente só inclui campos permitidos e não altera a prévia", () => {
  const loja = { ...modelo, empresa: {} };
  const env = { LOJA_PUBLICA: "sim", LOJA_CNPJ: "12.ABC.345/01DE-35",
    LOJA_RAZAO_SOCIAL: "  Empresa de exemplo ", TICHUPAY_API_KEY: "nao-publicar" };
  const vitrine = configurar(loja, previa, env);
  assert.deepEqual(vitrine.empresa, {});
  assert.deepEqual(configurar(loja, previa, { ...env, LOJA_WHATSAPP: "+55 11 90000-0000",
    LOJA_ENDERECO: "Endereço de teste", LOJA_EMAIL: "loja@example.invalid" }).empresa,
    { whatsapp: "+55 11 90000-0000" });
  assert.equal(vitrine.vitrine, true);
  assert.equal(JSON.stringify(vitrine).includes("nao-publicar"), false);
  assert.deepEqual(loja.empresa, {});
  assert.deepEqual(configurar(loja, previa, { ...env, LOJA_CNPJ: "000" }).empresa, {});
  assert.deepEqual(configurar(loja, previa, { ...env, VERCEL_ENV: "preview" }).empresa, {});
  const venda = { ...env, CHECKOUT_VALIDADO: "sim" };
  assert.throws(() => configurar(loja, previa, venda), /endereco/);
  const completa = configurar(loja, previa, { ...venda, LOJA_ENDERECO: "Endereço de teste",
    LOJA_EMAIL: "loja@example.invalid", LOJA_WHATSAPP: "+55 11 90000-0000" });
  assert.equal(completa.modo, "venda");
  assert.equal(completa.empresa.cnpj, env.LOJA_CNPJ);
  assert.equal(completa.exemplos, undefined);
});
