import assert from "node:assert/strict";
import { test } from "node:test";
import { playerNames } from "../src/domain/playerNames.js";

/** [nome, apelido] -> "nome mostrado", ou "nome mostrado | nome curto" quando são diferentes. */
const names = (...people: [string, string?][]) =>
  [...playerNames(people.map(([name, nickname], i) => ({ id: `${i}`, name, nickname: nickname ?? null }))).values()].map((n) =>
    n.displayName === n.shortName ? n.displayName : `${n.displayName} | ${n.shortName}`,
  );

test("apelido, senão primeiro nome", () => {
  assert.deepEqual(names(["Carlos Souza"], ["José Roberto Lima", "Beto"], ["Christopher"]), ["Carlos", "Beto", "Christopher"]);
});

test("nome repetido no grupo ganha sobrenome, ou inicial se não couber", () => {
  assert.deepEqual(names(["João Pedro"], ["joao Victor"], ["Zé Carlos"]), ["João Pedro | João P.", "joao Victor | joao V.", "Zé"]);
  assert.deepEqual(names(["João Pedro Souza"], ["João Lima"]), ["João Souza | João S.", "João Lima | João L."]);
});

test("se nem o sobrenome diferencia, vale o nome inteiro; inicial repetida não é usada", () => {
  assert.deepEqual(names(["João Pedro Silva"], ["João Victor Silva"], ["João"]), ["João Pedro Silva", "João Victor Silva", "João"]);
  assert.deepEqual(names(["João Silva"], ["João Souza"]), ["João Silva", "João Souza"]);
  assert.deepEqual(names(["Jogador 1"], ["Jogador 2"]), ["Jogador 1", "Jogador 2"], "a inicial não seria mais curta");
});

test("quem tem apelido não conta como repetido, e apelidos iguais caem no nome", () => {
  assert.deepEqual(names(["João Pedro"], ["João Victor", "Vitinho"]), ["João", "Vitinho"]);
  assert.deepEqual(names(["Carlos Souza", "João"], ["João Pedro"]), ["João", "João Pedro | João P."]);
  assert.deepEqual(names(["Carlos Souza", "Alemão"], ["Pedro Lima", "alemao"]), ["Carlos Souza | Carlos S.", "Pedro Lima | Pedro L."]);
});
