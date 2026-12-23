# Kit_de_natal
Site para venda de kit de natal

[Vitrine na Vercel](https://kit-de-natal-two.vercel.app) · [Prévia anterior](https://kit-natal-previa-yc.stellarchair5.chatgpt.site)

## Abrir no Windows

Clone o repositório ou baixe o ZIP em **Code → Download ZIP** e extraia todos os arquivos. Abra a pasta do projeto e dê dois cliques em **Abrir-Loja.bat**. Ele abre `public/index.html` no navegador padrão. O HTML, as imagens, o cálculo de entrega e o checkout demonstrativo funcionam localmente. Também é possível abrir esse HTML diretamente.

Para conferir uma compra, use o CEP de exemplo 01001-000. A entrega custa R$ 14,90 e leva 1 dia útil no estado de São Paulo. Nos demais estados e no DF são R$ 24,90 e 2 dias úteis. Os prazos contam a partir da confirmação do Pix. A referência de saída 03000-000 indica a região do Brás. A loja usa tarifas fixas por destino, sem consultar transportadoras ou emitir etiquetas. Com a estrela, o preço do frete cai para zero e o prazo continua visível.

| Seleção | Produtos | Total com o CEP de exemplo |
| --- | ---: | ---: |
| Kit | R$ 149,00 | R$ 163,90 |
| Kit e bolas | R$ 188,90 | R$ 203,80 |
| Kit e estrela | R$ 178,90 | R$ 178,90 |
| Kit, bolas e estrela | R$ 218,80 | R$ 218,80 |

## Produção e prévia

O site estático no Render usa a pasta `dist`, o comando `npm ci && npm test && npm run build` e a variável `LOJA_PUBLICA=sim`. A vitrine fica sem coleta de endereço e sem geração de Pix até a liberação. A Vercel Hobby fica restrita à prévia não comercial. A vitrine sem vendas exibe três exemplos identificados, sem notas. No modo de venda, a seção só aparece com comentários de clientes. A contagem termina no início de 25 de dezembro de 2026, em Brasília.

A referência de verificação é independente do catálogo. O script `supabase/verificacao_pix.sql` cria uma tabela com uma única linha permitida, pré-autorizada pelo administrador por uma hora. O valor é fixo em 100 centavos, sem expedição. A loja continua com o mínimo de 14.900 centavos. A página de verificação usa a referência do link para consultar o Pix e exibe separadamente a confirmação do pagamento e o recebimento do webhook assinado. Não grave o link individual em arquivos de configuração ou no repositório.

## GitHub e Vercel

O projeto **kit-de-natal** já está conectado ao GitHub. Mantenha a raiz no diretório de `package.json`. Alterações em uma branch de prévia não ativam cobranças. A Vercel executa `npm run build` e publica `dist`.

A tela de entrega da demonstração usa dados fictícios, sem transmitir o formulário. A opção **Simular pagamento aprovado** só existe na demonstração. Não é gerado um Pix pagável.

Com Node.js 22 ou mais recente, execute `npm test` para conferir os cenários e `npm run build` para gerar a demonstração. O projeto usa os recursos nativos do Node. A pasta `dist` é gerada a cada build.

## Configurar a loja

O arquivo `loja.json` contém apenas informações públicas. Mantenha senhas, tokens e chaves privadas fora do repositório e do navegador.

1. Configure no Render os campos públicos `LOJA_RAZAO_SOCIAL`, `LOJA_CNPJ`, `LOJA_ENDERECO`, `LOJA_EMAIL` e `LOJA_WHATSAPP` (com código 55 e DDD). Use a mesma identificação no site e no servidor. Cada variável substitui o campo correspondente de `empresa` em `loja.json`. Esse cadastro aparece na página pública, sem exigir que os dados entrem no histórico do Git. Na vitrine sem vendas, apenas o WhatsApp comercial definido no ambiente é exibido. A identificação completa é usada no modo de venda. Em `politicas`, preencha os textos definitivos de entrega, trocas e devoluções e privacidade.
2. Em `entregas`, cadastre as faixas atendidas, em ordem crescente, sem sobreposição. Os limites são inclusivos. Os CEPs têm oito dígitos, o preço é em centavos e os prazos são em dias úteis após a aprovação do pagamento. Faixas ausentes ficam indisponíveis. O exemplo abaixo serve para mostrar o formato.
3. Em `avaliacoes`, inclua exclusivamente avaliações reais. Cada registro usa os campos `nome`, `nota` de 1 a 5, `texto` e, opcionalmente, `foto` com um caminho como `imagens/cliente.webp`. Coloque a foto autorizada em `public/imagens`. Com a lista vazia, a seção fica oculta na loja em produção. Os exemplos são exclusivos da demonstração sem vendas.

```json
{
  "entregas": [
    { "inicio": "01000000", "fim": "19999999", "centavos": 1490, "minimo": 1, "maximo": 1 },
    { "inicio": "20000000", "fim": "99999999", "centavos": 2490, "minimo": 2, "maximo": 2 }
  ]
}
```

## Pix avulso com a TichuPay

A configuração inicial é demonstrativa. O site publicado chama o serviço Node do Render e o Render acessa a TichuPay e o Supabase. Os dados de entrega ficam na tabela de pedidos. O gateway recebe o valor, uma descrição curta e o identificador do pedido. A loja oferece a estrela uma única vez no carrinho.

Use `pagamento` igual a `tichupay` e `ofertaEstrela` igual a `carrinho`. O modo antigo por links, disponível com `pagamento` igual a `hospedado`, é independente do Pix. Deixe `origemCheckout` e as URLs de `checkouts` em branco para a TichuPay.

### Instalação da loja

O servidor [kit-de-natal-pix](https://dashboard.render.com/web/srv-dcleb3gn74is73csmdh0) está no Render, ligado à branch `integracao/tichupay-pix`. O [projeto da loja](https://supabase.com/dashboard/project/iwtxoedgkgbhkqsdwawf) no Supabase já tem a tabela de pedidos. A configuração inicial usa a [verificação do serviço](https://kit-de-natal-pix.onrender.com/healthz) com o Pix bloqueado. A página da loja e a API precisam da validação final antes de iniciar as vendas.

No serviço existente, use a seção Environment do Render para os segredos. A variável pública SUPABASE_URL já foi configurada. O endereço do webhook global da loja é `https://kit-de-natal-pix.onrender.com/webhooks/tichupay`. Aguarde o cadastro dos segredos e a publicação do servidor antes de ativar o envio de eventos. Quando a integração estiver aprovada e incorporada à main, altere também a branch monitorada no Render.

### Preparação em um ambiente novo

1. Em um projeto Supabase destinado à loja, execute [supabase/pedidos.sql](supabase/pedidos.sql) uma vez no SQL Editor. A tabela `public.pedidos_natal` tem RLS e bloqueia os papéis `anon` e `authenticated`. Mantenha a Data API disponível para o servidor. Use uma chave secreta separada do projeto.
2. No Render, crie um Web Service com o código desta versão pelo [render.yaml](render.yaml) ou configure Node 24, build `npm ci && npm test`, início `npm start` e verificação `/healthz`. Mantenha `PIX_ATIVO=nao`. O plano gratuito do arquivo serve para preparar o serviço. Dimensione a instância e verifique o tempo de resposta antes de vender.
3. Anote a URL HTTPS que o Render atribuiu ao serviço e consulte `/healthz`. O resultado inicial deve indicar `pixAtivo` falso. Esse endereço testa o processo, sem chamar o banco ou o gateway.
4. No painel da TichuPay, confira se há ambiente de homologação. A tela de produção gera credenciais reais. Em **Integrações → API Keys → Nova chave**, use uma chave exclusiva do projeto. Se houver escolha de permissões, limite a criar e consultar Pix e deixe saques e repasses desativados. Salve a chave no cofre do servidor quando for exibida.
5. Em **Integrações → Webhooks → + Endpoint**, use a URL HTTPS do serviço Render seguida de `/webhooks/tichupay`. Selecione somente `payment.confirmed`. Use o segredo HMAC associado à conta. Se não tiver o segredo atual, consulte o suporte sobre a recuperação ou planeje a rotação com todos os sistemas que já usam essa conta. O servidor rejeita eventos sem assinatura válida. Ele usa o endpoint global e omite `webhook_url` na cobrança.
6. Cadastre os valores abaixo em **Environment** no Render. Chaves e segredos ficam exclusivamente no servidor. A URL da loja deve coincidir exatamente com a origem usada pelo comprador.

| Variável no Render | Valor esperado |
| --- | --- |
| `TICHUPAY_API_KEY` | Chave de API para Pix |
| `TICHUPAY_WEBHOOK_SECRET` | Segredo HMAC da TichuPay |
| `SUPABASE_URL` | Origem do projeto com o formato `https://REFERENCIA.supabase.co` |
| `SUPABASE_SECRET_KEY` | Chave de servidor iniciada por `sb_secret_` |
| `LOJA_ORIGIN` | Origem do site, por exemplo `https://kit-de-natal-two.vercel.app`, sem barra final |
| `PIX_ATIVO` | `nao` inicialmente. O valor `sim` habilita a criação de cobranças com credenciais válidas. |

### Antes de ativar

- Conclua o cadastro da loja, políticas e faixas de entrega em `loja.json`. Defina acesso e retenção dos dados dos compradores. Se usar a Vercel para vendas, escolha um plano compatível com uso comercial.
- Em `loja.json`, preencha `apiPix` com a origem HTTPS do serviço Render sem caminho ou barra final. Acrescente à política de conteúdo em `vercel.json` a diretiva `connect-src 'self' https://SEU-SERVICO.onrender.com`, substituindo o exemplo pela mesma origem. Separe as diretivas por ponto e vírgula. O build de venda verifica essa correspondência.
- Rode `npm test`. Os testes usam provedores simulados. Confirme com a TichuPay o procedimento de homologação antes de usar uma conta real. O cliente de API implementa o endereço oficial publicado pela TichuPay. Caso a homologação tenha outro endereço, ajuste o cliente em uma versão de teste isolada.
- Confira as quatro combinações, o frete com e sem estrela, o prazo e a tarifação em outro CEP. Valide também o webhook, o valor bruto e o identificador na consulta da TichuPay e a linha correspondente no banco. Nenhuma das simulações locais faz transações financeiras.
- Depois da validação e da autorização para começar a cobrar, publique a mesma versão em ambos os serviços, com `PIX_ATIVO=sim` no Render e `CHECKOUT_VALIDADO=sim` no site estático do Render. Verifique o deploy. O arquivo `Abrir-Loja.bat` continua demonstrativo.
- Para interromper novas cobranças, coloque `PIX_ATIVO=nao` no Render, remova `CHECKOUT_VALIDADO` da Vercel e publique novamente. Mantenha a API e o webhook configurados para conciliar pagamentos pendentes.

### Conferência de pedidos

Cada tentativa de compra recebe um identificador estável que é usado como `external_id`. A mesma aba pode retomar um Pix pendente. O servidor confere opções, total, CEP e prazo. A conversão de centavos para reais ocorre somente na chamada ao gateway. O servidor valida a assinatura HMAC do corpo original e o horário do evento antes de consultar a transação. Ele também consulta o status quando o navegador verifica o pagamento. Uma atualização condicional evita registrar duas vezes o mesmo pagamento.

Para separar encomendas, consulte no Supabase os registros com `status = 'paid'` e confira o identificador e o endereço em `dados`. A tela do comprador e comprovantes enviados por terceiros são insuficientes para liberar entregas. Se houver falha de rede, confira o `external_id` na TichuPay e o histórico do webhook antes de reenviar o evento. Frete, estoque, despacho e reembolsos ainda exigem acompanhamento da loja.

[Criação de Pix](https://tichupay.com/docs/create-pix) · [Consulta](https://tichupay.com/docs/get-pix) · [Webhook de pagamento](https://tichupay.com/docs/webhook-payment)
