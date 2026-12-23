const {test} = require("node:test");
const assert = require("node:assert/strict");
const {tempoAteNatal, fimDoNatal} = require("../public/natal.js");

test("Natal tem um único horário de Brasília para todos os visitantes", () => {
  assert.equal(fimDoNatal, Date.parse("2026-12-25T03:00:00Z"));
  assert.deepEqual(tempoAteNatal(Date.parse("2026-12-22T23:00:00-03:00")), ["02","01","00","00"]);
  assert.deepEqual(tempoAteNatal(fimDoNatal - 50), ["00","00","00","01"]);
  assert.equal(tempoAteNatal(fimDoNatal), null);
  assert.equal(tempoAteNatal(fimDoNatal + 86400000), null);
});
