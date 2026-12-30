import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";
import { gameMarkers, games } from "../server/db/schema.js";
import { applyAction, describeChange, markerExpiry, type MarkAction, type MarkedMatch } from "../src/domain/marking.js";
import { ORIGIN, startApi } from "./api-helpers.js";
import { config } from "./helpers.js";

let api: Awaited<ReturnType<typeof startApi>>;
let ana: Awaited<ReturnType<typeof api.login>>;
let bia: typeof ana;
before(async () => {
  api = await startApi();
  ana = await api.login("ana");
  bia = await api.login("bia");
});
after(() => api.close());

/** Chama a API só com o token, sem cookie. */
const marker = (token: string | null) => async (method: string, path: string, body?: unknown) => {
  const res = await api.app.request(`${ORIGIN}/api/marker${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, body: text ? JSON.parse(text) : null };
};
type Link = { id: string; token: string; name: string | null };
type Event = { by: string; what: string };

async function setup() {
  const group = (await ana("POST", "/groups", { name: "Quarta", sportId: "futebol" })).body;
  const ids: string[] = [];
  for (let i = 0; i < 11; i++) {
    const ratings = Object.fromEntries(config.attributes.map((a) => [a.id, 1 + (i % 5)]));
    const made = await ana("POST", `/groups/${group.id}/players`, { name: `Jogador ${i}`, primaryPositionId: i < 2 ? "gol" : "zag", secondaryPositionIds: [], ratings });
    ids.push(made.body.id);
  }
  const created = await ana("POST", `/groups/${group.id}/games`, {
    startsAt: new Date().toISOString(), location: "Arena", fieldTypeId: "quadra", playersPerTeam: 5, teamCount: 2, drawMode: "balanced", playerIds: ids,
  });
  const url = `/groups/${group.id}/games/${created.body.id}`;
  const { drawResult } = (await ana("POST", `${url}/draw`)).body;
  const invite = async () => ((await ana("POST", `${url}/markers`)).body.links as Link[]).at(-1)!;
  const queue = async () => {
    const id = randomUUID();
    assert.equal((await ana("PUT", `${url}/matches/${id}`, body())).status, 200);
    return id;
  };
  return { url, ids, game: created.body, slug: created.body.publicSlug as string, drawResult, invite, queue };
}
const body = (change = {}) => ({ teamA: 0, teamB: 1, scoreA: 0, scoreB: 0, startedAt: null as string | null, finished: false, goals: [] as object[], ...change });
const act = (call: ReturnType<typeof marker>, action: object, by = "Carlão") => call("POST", "/actions", { by, action: { id: randomUUID(), ...action } });

test("marcador: começa, marca, desfaz e encerra, e tudo fica no histórico com o nome", async () => {
  const { url, slug, ids, invite, queue } = await setup();
  const link = await invite();
  assert.match(link.token, /^[\w-]{32}$/);
  const carlos = marker(link.token);
  assert.equal((await carlos("PUT", "/name", { name: "Carlão" })).status, 204);
  assert.equal((await ana("GET", `${url}/markers`)).body.links[0].name, "Carlão");

  const matchId = await queue();
  assert.equal((await act(carlos, { type: "goal", matchId, team: 0, playerId: ids[2], ownGoal: false })).status, 409, "ainda na fila");
  assert.equal((await act(carlos, { type: "start", matchId })).status, 200);
  assert.equal((await act(carlos, { type: "start", matchId })).status, 409);

  const goalId = randomUUID();
  const goal = { by: "Carlão", action: { id: goalId, type: "goal", matchId, team: 1, playerId: ids[2], ownGoal: false } };
  for (let i = 0; i < 3; i++) assert.equal((await carlos("POST", "/actions", goal)).status, 200, "repetir o envio");
  await act(carlos, { type: "goal", matchId, team: 0, playerId: null, ownGoal: true });
  let [match] = (await carlos("GET", "/game")).body.matches;
  assert.deepEqual([match.scoreA, match.scoreB, match.goals.length], [1, 1, 2]);
  assert.equal((await act(carlos, { type: "undo", matchId, goalId })).status, 200);
  assert.equal((await act(carlos, { type: "undo", matchId, goalId })).status, 409);
  assert.equal((await act(carlos, { type: "finish", matchId })).status, 200);
  assert.equal((await act(carlos, { type: "goal", matchId, team: 0, playerId: ids[2], ownGoal: false })).status, 409, "encerrado");
  [match] = (await ana("GET", url)).body.matches;
  assert.deepEqual([match.scoreA, match.scoreB, match.finished], [1, 0, true]);

  const page = await api.anonymous("GET", `/public/games/${slug}`);
  assert.deepEqual(page.body.events.map((e: Event) => `${e.by} · ${e.what}`).reverse(), [
    "ana · pôs na fila Time 1 x Time 2",
    "Carlão · começou Time 1 x Time 2",
    "Carlão · gol de Jogador 2 (Time 2)",
    "Carlão · gol contra (Time 1)",
    "Carlão · desfez gol de Jogador 2 (Time 2)",
    "Carlão · encerrou Time 1 x Time 2 em 1 x 0",
  ]);
  assert.deepEqual(Object.keys(page.body.events[0]).sort(), ["at", "by", "what"]);
  for (const secret of [link.token, link.id, goalId, ...ids]) assert.ok(!page.text.includes(secret));
  const all = (await ana("GET", `${url}/matches`)).body.events.map((e: Event) => e.what);
  for (const what of ["criou a pelada", "sorteou os times", "criou um link de marcador"]) assert.ok(all.includes(what), what);
});

test("marcador: não vê notas nem overalls, e o token não abre mais nada", async () => {
  const { url, ids, invite, queue } = await setup();
  const { token } = await invite();
  const view = await marker(token)("GET", "/game");
  assert.deepEqual(Object.keys(view.body).sort(), ["fixed", "groupName", "location", "matchMinutes", "matches", "reserves", "startsAt", "teams"]);
  assert.deepEqual(Object.keys(view.body.teams[0].players[0]).sort(), ["id", "name"]);
  assert.doesNotMatch(view.text, /rating|overall|weight|email|ana@|token|unknown/i);

  const matchId = await queue();
  for (const [method, path] of [["GET", url], ["PUT", `${url}/matches/${matchId}`], ["DELETE", `${url}/matches/${matchId}`], ["POST", `${url}/draw`], ["PUT", `${url}/result`], ["PATCH", url], ["POST", `${url}/markers`], ["GET", `${url}/markers`]] as const) {
    const res = await api.app.request(`${ORIGIN}/api${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
  const call = marker(token);
  for (const bad of [
    { type: "delete", matchId }, { type: "goal", matchId, team: 0, playerId: null, ownGoal: false }, { type: "goal", matchId, team: 0, playerId: ids[0], ownGoal: true },
    { type: "goal", matchId, team: 0, playerId: randomUUID(), ownGoal: false }, { type: "start", matchId, scoreA: 9 },
  ]) assert.equal((await act(call, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await act(call, { type: "start", matchId }, " ")).status, 400, "sem nome");
});

test("marcador: token, pelada e validade são conferidos em todas as rotas", async () => {
  const [a, b] = [await setup(), await setup()];
  const [linkA, matchB] = [await a.invite(), await b.queue()];
  assert.equal((await act(marker(linkA.token), { type: "start", matchId: matchB })).status, 409, "jogo de outra pelada");
  assert.equal((await ana("GET", b.url)).body.matches[0].startedAt, null);
  const matchA = await a.queue();

  const refused = async (token: string | null, why: string) => {
    for (const [method, path, sent] of [["GET", "/game"], ["PUT", "/name", { name: "X" }], ["POST", "/actions", { by: "X", action: { id: randomUUID(), type: "start", matchId: matchA } }]] as const) {
      assert.equal((await marker(token)(method, path, sent)).status, 403, `${why}: ${method} ${path}`);
    }
  };
  await refused(null, "sem token");
  await refused("x".repeat(32), "token inventado");
  await refused(linkA.token.slice(0, -1), "token cortado");

  const other = await a.invite();
  assert.equal((await ana("DELETE", `${b.url}/markers/${linkA.id}`)).status, 204, "outra pelada não alcança");
  assert.equal((await marker(linkA.token)("GET", "/game")).status, 200);
  assert.equal((await bia("DELETE", `${a.url}/markers/${linkA.id}`)).status, 404);
  assert.equal((await bia("GET", `${a.url}/markers`)).status, 404);
  assert.equal((await ana("DELETE", `${a.url}/markers/${linkA.id}`)).status, 204);
  await refused(linkA.token, "desativado");
  assert.equal((await marker(other.token)("GET", "/game")).status, 200, "os outros continuam");
  assert.deepEqual((await ana("GET", `${a.url}/markers`)).body.links.map((l: Link) => l.id), [other.id]);

  await api.db.update(games).set({ startsAt: new Date(Date.now() - 49 * 3_600_000) }).where(eq(games.id, a.game.id));
  await refused(other.token, "vencido");
  assert.equal((await ana("POST", `${a.url}/markers`)).status, 409);
  assert.equal((await api.db.select().from(gameMarkers).where(eq(gameMarkers.gameId, a.game.id))).length, 2);
});

test("vence às 23:59 do dia seguinte, no horário de Brasília", () => {
  assert.equal(markerExpiry("2026-12-30T20:00:00-03:00").toISOString(), "2027-01-01T02:59:00.000Z");
  assert.equal(markerExpiry("2026-12-30T23:30:00-03:00").toISOString(), "2027-01-01T02:59:00.000Z", "em UTC já é outro dia");
});

test("duas pessoas marcando: nenhum gol se perde, e o admin não salva por cima do que não viu", async () => {
  const { url, ids, invite, queue } = await setup();
  const [one, two] = [marker((await invite()).token), marker((await invite()).token)];
  const matchId = await queue();
  await act(one, { type: "start", matchId });
  const [seen] = (await ana("GET", url)).body.matches;
  for (let i = 0; i < 4; i++) {
    const both = await Promise.all([one, two].map((call, team) => act(call, { type: "goal", matchId, team, playerId: ids[i], ownGoal: false })));
    assert.deepEqual(both.map((r) => r.status), [200, 200]);
  }
  const put = (base: number | undefined, change: object) => ana("PUT", `${url}/matches/${matchId}`, { ...body({ startedAt: seen.startedAt }), ...change, base });
  assert.equal((await put(seen.version, { scoreA: 1 })).status, 409);
  const [match] = (await ana("GET", url)).body.matches;
  assert.deepEqual([match.scoreA, match.scoreB, match.goals.length], [4, 4, 8]);

  const { id: _, version, ...same } = match;
  assert.deepEqual((await put(version, { ...same, scoreA: 5 })).body, { version: version + 1 });
  assert.deepEqual((await put(version, { ...same, scoreA: 5 })).body, { version: version + 1 }, "a resposta se perdeu e o app repetiu");
  const goals = (await one("GET", "/game")).body.matches[0].goals;
  assert.equal((await act(one, { type: "undo", matchId, goalId: goals[0].id })).status, 200, "salvar do admin mantém os gols do marcador");

  await ana("DELETE", `${url}/matches/${matchId}`);
  assert.equal((await put(version + 2, {})).status, 409, "excluído não volta");
});

test("histórico do admin: placar antes e autor depois não contam como dois gols", () => {
  const start: MarkedMatch = { id: "m", teamA: 0, teamB: 1, scoreA: 0, scoreB: 0, startedAt: "2026-12-30T23:00:00.000Z", finished: false, goals: [] };
  const goal = { id: "g", team: 1, playerId: "p", ownGoal: false };
  const say = (a: MarkedMatch | null, b: MarkedMatch) => describeChange(a, b, (t) => `Time ${t + 1}`, () => "Victor de Gelo");
  const scored = { ...start, scoreB: 1 };
  assert.deepEqual(say(null, start), ["começou Time 1 x Time 2"]);
  assert.deepEqual(say(start, scored), ["gol sem autor (Time 2)"]);
  assert.deepEqual(say(scored, { ...scored, goals: [goal] }), ["marcou o autor: gol de Victor de Gelo (Time 2)"]);
  assert.deepEqual(say(start, { ...scored, goals: [goal] }), ["gol de Victor de Gelo (Time 2)"]);
  assert.deepEqual(say({ ...scored, goals: [goal] }, start), ["desfez gol de Victor de Gelo (Time 2)"]);
  assert.deepEqual(say({ ...scored, goals: [goal] }, scored), ["tirou o autor: gol de Victor de Gelo (Time 2)"]);
  assert.deepEqual(say(scored, start), ["desfez gol sem autor (Time 2)"]);

  const undo: MarkAction = { id: "u", matchId: "m", type: "undo", goalId: "g" };
  assert.equal(applyAction(scored, undo, ""), null);
  assert.deepEqual(applyAction({ ...scored, goals: [goal] }, undo, ""), start);
});
