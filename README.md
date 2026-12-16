# Kit_de_natal
Site para venda de kit de natal

[Loja na Vercel](https://kit-de-natal-two.vercel.app) · [Prévia privada com avaliações de exemplo](https://kit-natal-previa-yc.stellarchair5.chatgpt.site)

## Abrir no Windows

Clone o repositório ou baixe o ZIP em **Code → Download ZIP** e extraia todos os arquivos. Abra a pasta do projeto e dê dois cliques em **Abrir-Loja.bat**. Ele abre `public/index.html` no navegador padrão. O HTML, as imagens, o cálculo de entrega e o checkout demonstrativo funcionam localmente. Também é possível abrir esse HTML diretamente.

Para conferir uma compra, use o CEP de exemplo 01001-000. Na demonstração, a entrega custa R$ 14,90 e leva de 2 a 4 dias úteis. Com a estrela, o preço do frete cai para zero e o prazo continua visível.

| Seleção | Produtos | Total com o CEP de exemplo |
| --- | ---: | ---: |
| Kit | R$ 149,00 | R$ 163,90 |
| Kit e bolas | R$ 188,90 | R$ 203,80 |
| Kit e estrela | R$ 178,90 | R$ 178,90 |
| Kit, bolas e estrela | R$ 218,80 | R$ 218,80 |

## GitHub e Vercel

No projeto **kit-de-natal** que já existe na Vercel, conecte o repositório em **Settings → Git** se quiser publicar a partir do GitHub. Mantenha a raiz do projeto no diretório de `package.json`. A Vercel executa `npm run build` e publica `dist`.

Com Node.js 22 ou mais recente, execute `npm test` para conferir os cenários e `npm run build` para gerar a demonstração. O projeto usa os recursos nativos do Node. A pasta `dist` é gerada a cada build.

## Configurar a loja

O arquivo `loja.json` contém apenas informações públicas. Mantenha senhas, tokens e chaves privadas fora do repositório e do navegador.

1. Preencha `empresa` com razão social, CNPJ, endereço, e-mail e WhatsApp com código 55 e DDD. Em `politicas`, preencha os textos definitivos de entrega, trocas e devoluções e privacidade.
2. Em `entregas`, cadastre as faixas atendidas, em ordem crescente, sem sobreposição. Os limites são inclusivos. Os CEPs têm oito dígitos, o preço é em centavos e os prazos são em dias úteis após a aprovação do pagamento. Faixas ausentes ficam indisponíveis. O exemplo abaixo serve para mostrar o formato.
3. Em `avaliacoes`, inclua exclusivamente avaliações reais. Cada registro usa os campos `nome`, `nota` de 1 a 5, `texto` e, opcionalmente, `foto` com um caminho como `imagens/cliente.webp`. Coloque a foto autorizada em `public/imagens`. Com a lista vazia, a seção fica oculta na loja em produção. As três avaliações fictícias são exclusivas da prévia.

```json
{
  "entregas": [
    { "inicio": "01000000", "fim": "05999999", "centavos": 1490, "minimo": 2, "maximo": 4 }
  ]
}
```

## Ativar o checkout da BravoPay

A integração preparada usa **links públicos de ofertas hospedadas**, sujeitos à confirmação das opções na conta. O checkout da BravoPay precisa validar os produtos, o CEP de entrega, a tarifa, o prazo e o total. O site seleciona o link da oferta pelo pedido. O comprador informa o endereço definitivo no checkout. O gateway gerencia os pedidos e a confirmação de pagamento.

Em `origemCheckout`, use a origem HTTPS exata dos links da loja, sem caminho e sem a barra final. Em `checkouts`, preencha cada `url` a partir do painel. Escolha uma das duas configurações, conforme os recursos da conta.

| Valor de `ofertaEstrela` | Configuração |
| --- | --- |
| `bravopay` | Use se a BravoPay permitir que o adicional zere o frete de todo o pedido. Preencha os links `kit` e `kitBolas`. No painel, configure a estrela desmarcada por R$ 29,90 nos dois checkouts, com a regra de frete grátis. O site deixa a escolha da estrela para o gateway. |
| `carrinho` | Se a BravoPay puder validar ofertas hospedadas por combinação, use os quatro links. A estrela aparece apenas no site. Cadastre `kitEstrela` e `kitBolasEstrela` com frete grátis, desative a oferta duplicada no gateway e configure a mesma tabela de frete para `kit` e `kitBolas`. |

Confirme as quatro combinações no ambiente de teste da conta, inclusive ao trocar o CEP, adicionar e remover a estrela. Compare os produtos, o frete e o total com o resumo. Confira o status do pagamento no painel. Os testes automatizados usam destinos fictícios e validam a seleção local.

Se a conta exigir uma sessão dinâmica via API para aplicar as tarifas, mantenha o modo demonstrativo. Essa alternativa exige o contrato oficial de criação da sessão e confirmação do pagamento antes de implementar o serviço no Render. A versão entregue usa o checkout hospedado. Ela dispensa banco de dados próprio e webhooks locais.

Depois de confirmar os valores reais e terminar o cadastro, defina `CHECKOUT_VALIDADO=sim` no ambiente **Production** do projeto na Vercel e publique novamente. O build exige os dados da loja, as políticas, as faixas de CEP e os links aplicáveis. Para voltar à demonstração, remova essa variável e publique outra vez. O arquivo `Abrir-Loja.bat` sempre abre a prévia local.
