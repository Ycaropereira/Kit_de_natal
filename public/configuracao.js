// Configuração para a prévia local. O build da Vercel substitui este arquivo.
globalThis.configuracaoLoja = {
  modo: "demonstracao",
  freteExemplo: true,
  empresa: {},
  politicas: {
    entrega: "Na simulação, digite um CEP para consultar uma faixa de preço e um prazo de exemplo. Adicionar a estrela dourada zera o frete do pedido inteiro.\n\nA disponibilidade, os prazos e os valores da transportadora ainda serão confirmados pela loja.",
    trocas: "Em compras pela internet, o consumidor pode desistir da compra em até sete dias corridos após receber o produto. A devolução por arrependimento inclui o reembolso integral, com frete, sem cobrança de retorno.\n\nOs canais de atendimento e as demais condições de troca estão pendentes nesta prévia.",
    privacidade: "Nesta demonstração, o navegador usa o CEP para simular a entrega. O cálculo acontece localmente e a página não solicita dados de pagamento.\n\nA política completa da loja e o contato para solicitações sobre dados pessoais serão informados antes das vendas."
  },
  // Faixas, tarifas em centavos e prazos em dias úteis são apenas exemplos.
  entregas: [
    { inicio: "01000000", fim: "05999999", centavos: 1490, minimo: 2, maximo: 4 },
    { inicio: "06000000", fim: "19999999", centavos: 1990, minimo: 3, maximo: 6 },
    { inicio: "20000000", fim: "39999999", centavos: 2490, minimo: 4, maximo: 7 },
    { inicio: "40000000", fim: "99999998", centavos: 2990, minimo: 5, maximo: 10 }
  ],
  amostras: true,
  avaliacoes: [
    {
      nome: "Camila R.",
      foto: "imagens/camila.jpg",
      nota: 5,
      texto: "Montei a árvore na sala e coloquei a guirlanda na porta. Adorei o resultado!"
    },
    {
      nome: "Rafael M.",
      foto: "imagens/rafael.jpg",
      nota: 5,
      texto: "O tamanho da árvore ficou ótimo no cantinho que eu tinha separado."
    },
    {
      nome: "Juliana A.",
      foto: "imagens/juliana.jpg",
      nota: 5,
      texto: "Gostei de ter a árvore, a guirlanda e as luzes no mesmo kit."
    }
  ]
};
