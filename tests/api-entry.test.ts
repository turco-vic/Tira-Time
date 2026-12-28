import assert from "node:assert/strict";
import { test } from "node:test";

test("a entrada da Vercel atende as rotas da API", async () => {
  Object.assign(process.env, {
    DATABASE_URL: "postgresql://u:p@localhost/db",
    BETTER_AUTH_SECRET: "segredo-somente-de-teste-0123456789abcdef",
    BETTER_AUTH_URL: "http://localhost:5173",
    GOOGLE_CLIENT_ID: "x",
    GOOGLE_CLIENT_SECRET: "y",
  });
  const { GET } = await import("../api/index.js");
  const res = await GET(new Request("http://localhost:5173/api/me"));
  assert.equal(res.status, 401);
});
