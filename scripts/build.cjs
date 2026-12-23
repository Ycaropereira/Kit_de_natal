const fs = require("node:fs");
const path = require("node:path");
const { configurar } = require("./configurar.cjs");
const dados = require("../loja.json");
require("../public/configuracao.js");

const raiz = path.resolve(__dirname, "..");
const entrada = path.join(raiz, "public");
const saida = path.join(raiz, "dist");
const configuracao = configurar(dados, globalThis.configuracaoLoja, process.env);
const venda = configuracao.modo === "venda";

if (venda && configuracao.pagamento === "tichupay") {
  const headers = require("../vercel.json").headers[0].headers;
  const csp = headers.find(h => h.key === "Content-Security-Policy").value;
  if (!csp.split(";").some(regra => regra.trim() === "connect-src 'self' " + configuracao.apiPix)) {
    throw new Error("Confira connect-src em vercel.json para autorizar somente o servidor Pix indicado.");
  }
}

fs.rmSync(saida, { recursive: true, force: true });
fs.mkdirSync(path.join(saida, "imagens"), { recursive: true });
for (const arquivo of ["loja.css", "loja.js", "regras.js", "pix.js"]) {
  fs.copyFileSync(path.join(entrada, arquivo), path.join(saida, arquivo));
}

const fotos = configuracao.avaliacoes.map(avaliacao => avaliacao.foto).filter(Boolean);
const imagens = ["imagens/arvore.webp", "imagens/guirlanda.webp", "imagens/luzes.webp", ...fotos];
for (const imagem of imagens) {
  fs.copyFileSync(path.join(entrada, imagem), path.join(saida, imagem));
}

const script = "globalThis.configuracaoLoja = " + JSON.stringify(configuracao, null, 2) + ";\n";
fs.writeFileSync(path.join(saida, "configuracao.js"), script);
let html = fs.readFileSync(path.join(entrada, "index.html"), "utf8");
if (process.env.LOJA_PUBLICA === "sim") {
  const cabecalhos = require("../vercel.json").headers[0].headers;
  const csp = cabecalhos.find(h => h.key === "Content-Security-Policy").value
    .split("; ").filter(regra => !regra.startsWith("frame-ancestors")).join("; ");
  html = html.replace("<head>", '<head>\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">');
}
if (venda) {
  html = html.replace('<meta name="robots" content="noindex,nofollow">', "")
    .replace('id="aviso-previa"', 'id="aviso-previa" hidden');
}
fs.writeFileSync(path.join(saida, "index.html"), html);
console.log(venda ? "Loja com checkout ativo." : "Demonstração sem cobranças.");
