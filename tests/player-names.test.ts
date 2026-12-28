import assert from "node:assert/strict";
import { test } from "node:test";
import { shownPlayers } from "../src/domain/playerNames.js";

test("apelido, se houver, ou o nome completo, mesmo com nomes repetidos", () => {
  const people = [["João Pedro Silva"], ["João Victor", "Vitinho"], ["João Pedro Souza"]].map(([name, nickname], i) => ({ id: `${i}`, name: name!, nickname: nickname ?? null }));
  assert.deepEqual([...shownPlayers(people).values()].map((p) => p.name), ["João Pedro Silva", "Vitinho", "João Pedro Souza"]);
});
