import assert from "node:assert/strict";
import { test } from "node:test";
import { shortNames } from "../src/domain/shortNames.js";

test("nome curto só ganha inicial quando o primeiro nome repete", () => {
  const people = ["João Pedro", "João Victor", "Zé Carlos", "joão", "Christopher"].map((name, i) => ({ id: `${i}`, name }));
  assert.deepEqual([...shortNames(people).values()], ["João P.", "João V.", "Zé", "joão", "Christopher"]);
});
