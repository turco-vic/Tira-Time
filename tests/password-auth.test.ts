import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { handleOAuthUserInfo } from "better-auth/oauth2";
import { account, rateLimit, session, user } from "../server/db/schema.js";
import { ORIGIN, startApi } from "./api-helpers.js";

const sent: { to: string; url: string }[] = [];
let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi(ORIGIN, { sendPasswordReset: async (to, url) => void sent.push({ to, url }) });
});
beforeEach(() => api.db.delete(rateLimit));
after(() => api.close());

async function post(path: string, body: unknown, ip = "203.0.113.1") {
  const res = await api.app.request(`${ORIGIN}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
  return { status: res.status, body: await res.json().catch(() => null), cookie };
}
const me = async (cookie: string) => (await api.app.request(`${ORIGIN}/api/me`, { headers: { cookie } })).status;
const signUp = (email: string, password = "senha-certa") => post("sign-up/email", { name: "Zé", email, password });
const signIn = (email: string, password = "senha-certa", ip?: string) => post("sign-in/email", { email, password }, ip);

/** O que o Better Auth faz na volta do Google, sem a parte da rede. */
async function google(email: string, emailVerified = true) {
  const context = await api.auth.$context;
  return handleOAuthUserInfo({ context } as never, {
    userInfo: { id: `g-${email}`, name: "Zé", email, emailVerified },
    account: { providerId: "google", accountId: `g-${email}` },
  } as never);
}
const accountsOf = async (email: string) => {
  const rows = await api.db.select({ provider: account.providerId, userId: user.id }).from(account).innerJoin(user, eq(user.id, account.userId)).where(eq(user.email, email));
  return { providers: rows.map((r) => r.provider).sort(), users: new Set(rows.map((r) => r.userId)).size };
};

test("cria conta, entra sem diferenciar maiúsculas e guarda só o hash", async () => {
  const created = await signUp("ze@example.com");
  assert.equal(created.status, 200);
  assert.equal(await me(created.cookie), 200);
  const entered = await signIn("ZE@example.com");
  assert.equal(entered.status, 200);
  assert.equal(await me(entered.cookie), 200);
  const [row] = await api.db.select({ password: account.password }).from(account).where(eq(account.providerId, "credential"));
  assert.ok(row?.password && !row.password.includes("senha-certa"));
});

test("recusa senha curta, nome vazio e email repetido", async () => {
  assert.equal((await signUp("curta@example.com", "1234567")).body.code, "PASSWORD_TOO_SHORT");
  assert.equal((await post("sign-up/email", { name: " ", email: "x@example.com", password: "senha-certa" })).body.code, "INVALID_NAME");
  await signUp("repetido@example.com");
  assert.equal((await signUp("repetido@example.com")).body.code, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
});

test("senha errada e email inexistente dão a mesma resposta", async () => {
  await signUp("existe@example.com");
  const wrong = await signIn("existe@example.com", "senha-errada");
  const missing = await signIn("nao-existe@example.com", "senha-errada");
  assert.equal(wrong.status, 401);
  assert.deepEqual([missing.status, missing.body], [wrong.status, wrong.body]);
});

test("limite por email vale mesmo trocando de IP, e zera ao entrar", async () => {
  await signUp("alvo@example.com");
  for (let i = 0; i < 4; i++) assert.equal((await signIn("alvo@example.com", "errada-123", `203.0.113.${i + 10}`)).status, 401);
  assert.equal((await signIn("alvo@example.com")).status, 200);
  for (let i = 0; i < 5; i++) assert.equal((await signIn("Alvo@example.com", "errada-123", `203.0.113.${i + 20}`)).status, 401);
  assert.equal((await signIn("alvo@example.com", "senha-certa", "203.0.113.30")).status, 429);
  await api.db.update(rateLimit).set({ lastRequest: Date.now() - 16 * 60_000 });
  assert.equal((await signIn("alvo@example.com")).status, 200);
});

test("tentativas simultâneas não passam do limite", async () => {
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => signIn("junto@example.com", "errada-123", `198.51.100.${i}`)));
  assert.equal(all.filter((r) => r.status === 401).length, 5);
});

test("limite por IP vale mesmo trocando de email", async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 21; i++) statuses.push((await signIn(`p${i}@example.com`, "errada-123")).status);
  assert.deepEqual([statuses[19], statuses[20]], [401, 429]);
  assert.equal((await signIn("outro@example.com", "errada-123", "203.0.113.99")).status, 401);
});

test("Google com o mesmo email usa a mesma conta e derruba a senha nunca confirmada", async () => {
  const created = await signUp("dono@example.com");
  const result = await google("dono@example.com");
  assert.equal(result.error, null);
  assert.deepEqual(await accountsOf("dono@example.com"), { providers: ["google"], users: 1 });
  assert.equal(await me(created.cookie), 401, "a sessão antiga caiu");
  assert.equal((await signIn("dono@example.com")).status, 401, "a senha antiga não entra");
  const [owner] = await api.db.select().from(user).where(eq(user.email, "dono@example.com"));
  assert.equal(owner!.emailVerified, true);
});

test("Google sem email confirmado não se une a uma conta existente", async () => {
  await signUp("suspeito@example.com");
  assert.ok((await google("suspeito@example.com", false)).error);
  assert.deepEqual(await accountsOf("suspeito@example.com"), { providers: ["credential"], users: 1 });
});

test("redefinir senha: link de uso único, derruba sessões e confirma o email", async () => {
  const created = await signUp("reset@example.com");
  assert.equal((await post("request-password-reset", { email: "ninguem@example.com" })).status, 200);
  assert.equal(sent.length, 0);
  assert.equal((await post("request-password-reset", { email: "reset@example.com" })).status, 200);
  assert.equal(sent[0]!.to, "reset@example.com");
  const url = new URL(sent[0]!.url);
  assert.equal(url.origin + url.pathname, `${ORIGIN}/nova-senha`);
  const body = { token: url.searchParams.get("token"), newPassword: "senha-nova-1" };
  assert.equal((await post("reset-password", body)).status, 200);
  assert.equal((await post("reset-password", body)).body.code, "INVALID_TOKEN");
  assert.equal(await me(created.cookie), 401);
  assert.equal((await signIn("reset@example.com")).status, 401);
  assert.equal((await signIn("reset@example.com", "senha-nova-1")).status, 200);
  await google("reset@example.com");
  assert.deepEqual(await accountsOf("reset@example.com"), { providers: ["credential", "google"], users: 1 });
  assert.equal((await signIn("reset@example.com", "senha-nova-1")).status, 200, "email confirmado mantém a senha");
  assert.ok((await api.db.select().from(session)).length > 0);
});

test("sem Resend configurado, a opção de redefinir fica desligada", async () => {
  const options = async (a: typeof api) => (await a.anonymous("GET", "/public/auth-options")).body;
  assert.deepEqual(await options(api), { passwordReset: true });
  const without = await startApi();
  assert.deepEqual(await options(without), { passwordReset: false });
  await without.close();
});
