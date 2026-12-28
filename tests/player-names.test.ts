import assert from "node:assert/strict";
import { test } from "node:test";
import { repeatedNames, sameShownName, shownPlayers } from "../src/domain/playerNames.js";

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

const person = (name: string, nickname: string | null = null) => ({ name, nickname });

test("repetição compara o que aparece: apelido ou, sem ele, o nome", () => {
  const list = [person("Carlos Souza", "Alemão"), person("Pedro Lima", "alemao "), person("Alemão"), person("João  Silva"), person("João Silva"), person("Rui", "Beto"), person("Rui")];
  assert.deepEqual(repeatedNames(list), [list.slice(0, 3), list.slice(3, 5)]);
  assert.deepEqual(repeatedNames([person("João Silva"), person("João Souza"), person("João", "Jota")]), []);
  assert.ok(sameShownName(person("Carlos", "Alemão"), person("ALEMÃO")));
  assert.ok(!sameShownName(person("Carlos", "Alemão"), person("Carlos")));
});
