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
  const relogio = document.getElementById("ate-natal");
  const numeros = [...relogio.querySelectorAll("b")];
  let pulso;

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

  document.addEventListener("visibilitychange", atualizarRelogio);
  atualizarRelogio();
}
if (typeof document !== "undefined") montarFaixa();
if (typeof module !== "undefined") module.exports = { tempoAteNatal, fimDoNatal };
