// Configuração para a prévia local. O build da Vercel substitui este arquivo.
globalThis.configuracaoLoja = {
  modo: "demonstracao",
  freteExemplo: true,
  empresa: {},
  politicas: {
    entrega: "Frete grátis para todo o Brasil. Digite o CEP para consultar o prazo de entrega na simulação.\n\nA disponibilidade, os prazos e os valores da transportadora ainda serão confirmados pela loja.",
    trocas: "Em compras pela internet, o consumidor pode desistir da compra em até sete dias corridos após receber o produto. A devolução por arrependimento inclui o reembolso integral, com frete, sem cobrança de retorno.\n\nOs canais de atendimento e as demais condições de troca estão pendentes nesta prévia.",
    privacidade: "Nesta demonstração, o navegador usa o CEP para simular a entrega. O cálculo acontece localmente e a página não solicita dados de pagamento.\n\nA política completa da loja e o contato para solicitações sobre dados pessoais serão informados antes das vendas."
  },
  // Prévia local. O build e o servidor leem as mesmas tarifas em loja.json.
  entregas: [
    { inicio: "01000000", fim: "19999999", centavos: 0, minimo: 1, maximo: 1 },
    { inicio: "20000000", fim: "99999999", centavos: 0, minimo: 2, maximo: 2 }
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
    },
    {
      nome: "Patrícia L.",
      texto: "Na hora que tirei da caixa achei a árvore meio vazia. Fui abrindo os galhinhos um por um e aí sim ficou bonita."
    },
    {
      nome: "Bruno S.",
      texto: "Aqui em casa a guirlanda foi pra janela mesmo. Na porta do apê só o vizinho ia ver kkk"
    },
    {
      nome: "Renata C.",
      texto: "Minha filha quis colocar o pisca-pisca sozinha. Ficou quase tudo de um lado só e ela não deixou mais ninguém mexer 😂"
    }
  ]
};
