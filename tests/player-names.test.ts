import assert from "node:assert/strict";
import { test } from "node:test";
import { shownPlayers } from "../src/domain/playerNames.js";

const names = (...people: [string, string?][]) =>
  [...shownPlayers(people.map(([name, nickname], i) => ({ id: `${i}`, name, nickname: nickname ?? null }))).values()].map((p) => p.name);

test("apelido, se houver, ou o nome completo", () => {
  assert.deepEqual(names(["Carlos Souza"], ["José Roberto Lima", "Beto"], ["Christopher"], ["Davi Melo", ""]), ["Carlos Souza", "Beto", "Christopher", "Davi Melo"]);
});

test("nomes e apelidos repetidos não mudam a regra", () => {
  assert.deepEqual(names(["João Pedro Silva"], ["João Victor", "Vitinho"], ["João"]), ["João Pedro Silva", "Vitinho", "João"]);
  assert.deepEqual(names(["Carlos Souza", "João"], ["João Pedro"]), ["João", "João Pedro"]);
  assert.deepEqual(names(["Carlos Souza", "Alemão"], ["Pedro Lima", "Alemão"]), ["Alemão", "Alemão"]);
});
