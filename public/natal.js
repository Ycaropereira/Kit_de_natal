"use strict";

// Um só instante para todos, inclusive depois de atualizar ou trocar de aparelho.
const fimDoNatal = Date.parse("2026-12-25T00:00:00-03:00");
function tempoAteNatal(agora) {
  const segundos = Math.max(0, Math.ceil((fimDoNatal - agora) / 1000));
  if (!segundos) return null;
  return [Math.floor(segundos / 86400), Math.floor(segundos / 3600) % 24,
    Math.floor(segundos / 60) % 60, segundos % 60].map(n => String(n).padStart(2, "0"));
}

function montarFaixa() {
  const faixa = document.getElementById("campanha");
  const slides = [...faixa.querySelectorAll(".chamada")];
  const relogio = document.getElementById("ate-natal");
  const numeros = [...relogio.querySelectorAll("b")];
  const alternar = document.getElementById("alternar-chamadas");
  const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)");
  let pausado = reduzir.matches;
  let atual = 0;
  let proxima;
  let pulso;

  function exibir(posicao) {
    atual = (posicao + slides.length) % slides.length;
    slides.forEach((slide, i) => { slide.hidden = i !== atual; });
    clearTimeout(proxima);
    if (!pausado && !document.hidden) proxima = setTimeout(() => exibir(atual + 1), 5500);
  }

  function atualizarRelogio() {
    clearTimeout(pulso);
    const agora = Date.now();
    const partes = tempoAteNatal(agora);
    relogio.hidden = !partes;
    if (!partes) return;
    numeros.forEach((numero, i) => {
      if (numero.textContent !== partes[i]) numero.textContent = partes[i];
    });
    if (!document.hidden) pulso = setTimeout(atualizarRelogio, 1010 - agora % 1000);
  }

  function pausar(valor) {
    pausado = valor;
    alternar.setAttribute("aria-label", valor ? "Retomar mensagens" : "Pausar mensagens");
    alternar.dataset.pausado = String(valor);
    exibir(atual);
  }
  document.getElementById("chamada-anterior").onclick = () => exibir(atual - 1);
  document.getElementById("proxima-chamada").onclick = () => exibir(atual + 1);
  alternar.onclick = () => pausar(!pausado);
  document.addEventListener("visibilitychange", () => { exibir(atual); atualizarRelogio(); });
  reduzir.addEventListener?.("change", e => pausar(e.matches));
  pausar(pausado);
  atualizarRelogio();
}
if (typeof document !== "undefined") montarFaixa();
if (typeof module !== "undefined") module.exports = { tempoAteNatal, fimDoNatal };
