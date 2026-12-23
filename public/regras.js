// O mesmo cálculo roda na prévia do navegador, no build e nos testes.
const pedidos = (() => {
  const precos = Object.freeze({ kit: 14900, bolas: 3990, estrela: 2990 });

  function limparCep(texto) {
    const valor = String(texto).trim();
    if (!/^\d{5}-?\d{3}$/.test(valor)) return "";
    return valor.replace("-", "");
  }

  function conferirRegiao(cep, uf) {
    const limpo = limparCep(cep);
    return Boolean(limpo) && limpo >= "01000000" && ((limpo < "20000000") === (uf === "SP"));
  }

  function formatarCep(cep) {
    return cep.slice(0, 5) + "-" + cep.slice(5);
  }

  function consultarEntrega(texto, faixas) {
    const cep = limparCep(texto);
    if (!cep) {
      throw new Error("Digite os oito números do CEP.");
    }
    const faixa = faixas.find(item => item.inicio <= cep && cep <= item.fim);
    if (!faixa) {
      throw new Error("Entrega indisponível para esse CEP. Confira o número ou tente outro endereço.");
    }
    const { centavos, minimo, maximo } = faixa;
    return { cep, centavos, minimo, maximo };
  }

  function identificarOferta(bolas, estrela) {
    if (bolas && estrela) return "kitBolasEstrela";
    if (bolas) return "kitBolas";
    if (estrela) return "kitEstrela";
    return "kit";
  }

  function resumir({ bolas, estrela }, entrega) {
    const itens = [{ nome: "Kit de Natal completo", valor: precos.kit }];
    if (bolas) itens.push({ nome: "Bolas vermelhas e douradas", valor: precos.bolas });
    if (estrela) itens.push({ nome: "Estrela dourada", valor: precos.estrela });

    const subtotal = itens.reduce((soma, item) => soma + item.valor, 0);
    // A cotação original permanece disponível caso o cliente tire a estrela.
    const frete = estrela ? 0 : entrega?.centavos ?? null;
    const total = frete === null ? null : subtotal + frete;
    return { itens, subtotal, frete, total, oferta: identificarOferta(bolas, estrela) };
  }

  function prepararCheckout(escolhas, cotacao, configuracao) {
    if (!cotacao) throw new Error("Consulte o CEP antes de continuar.");
    const entrega = consultarEntrega(cotacao.cep, configuracao.entregas);
    if (cotacao.centavos !== entrega.centavos || cotacao.minimo !== entrega.minimo ||
        cotacao.maximo !== entrega.maximo) {
      throw new Error("A cotação mudou. Calcule o frete novamente.");
    }
    if (configuracao.ofertaEstrela === "bravopay" && escolhas.estrela) {
      throw new Error("A estrela estará disponível no checkout.");
    }
    const resumo = resumir(escolhas, entrega);
    if (configuracao.modo === "demonstracao" ||
        (configuracao.modo === "venda" && configuracao.pagamento === "tichupay")) {
      return { ...resumo, entrega, destino: null };
    }
    const oferta = configuracao.checkouts?.[resumo.oferta];
    if (configuracao.modo !== "venda" || !oferta || oferta.centavos !== resumo.subtotal) {
      throw new Error("O checkout desta oferta está indisponível.");
    }
    // O checkout hospedado tem preço e regras próprios. Nada é precificado por URL.
    const destino = new URL(oferta.url);
    if (destino.protocol !== "https:" || destino.origin !== configuracao.origemCheckout ||
        destino.username || destino.password || destino.hash) {
      throw new Error("O endereço do checkout está indisponível.");
    }
    return { ...resumo, entrega, destino: destino.href };
  }

  return { precos, conferirRegiao, limparCep, formatarCep, consultarEntrega, resumir, prepararCheckout };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = pedidos;
}
