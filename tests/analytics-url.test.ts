import assert from "node:assert/strict";
import { test } from "node:test";
import { analyticsUrl } from "../src/app/analyticsUrl.js";

test("analytics não recebe ids, slug público nem parâmetros", () => {
  const cases = {
    "/": "/",
    "/entrar?erro=1": "/entrar",
    "/grupos/novo": "/grupos/novo",
    "/j/V1StGXR8_Z5jdHi6#x": "/j/:slug",
    "/j/marcar/V1StGXR8_Z5jdHi6B-myT": "/j/marcar/:token",
    "/g/abc/jogadores": "/g/:groupId/jogadores",
    "/g/abc/jogadores/novo": "/g/:groupId/jogadores/novo",
    "/g/abc/jogadores/p1": "/g/:groupId/jogadores/:playerId",
    "/g/abc/jogos/novo": "/g/:groupId/jogos/novo",
    "/g/abc/jogos/id1/imagem": "/g/:groupId/jogos/:gameId/imagem",
    "/g/abc/jogos/novo-id/times": "/g/:groupId/jogos/:gameId/times",
  };
  for (const [path, expected] of Object.entries(cases)) {
    assert.equal(analyticsUrl(`https://app.example.com${path}`), `https://app.example.com${expected}`);
  }
});
