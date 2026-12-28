import assert from "node:assert/strict";
import { test } from "node:test";
import { startApi } from "./api-helpers.js";

for (const origin of ["http://localhost:5173", "https://app.example.com"]) {
  test(`login com Google volta para ${origin}`, async () => {
    const api = await startApi(origin);
    const res = await api.app.request(`${origin}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(new URL(body.url).searchParams.get("redirect_uri"), `${origin}/api/auth/callback/google`);
    assert.doesNotMatch(res.headers.get("set-cookie") ?? "", /domain=/i);
    await api.close();
  });
}
