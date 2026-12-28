import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";
import { gameMatches, goals, groupMembers } from "../server/db/schema.js";
import { startApi } from "./api-helpers.js";
import { config } from "./helpers.js";

let api: Awaited<ReturnType<typeof startApi>>;
type Call = Awaited<ReturnType<typeof api.login>>;
let ana: Call;
let bia: Call;

const ratings = (value = 3) => Object.fromEntries(config.attributes.map((a) => [a.id, value]));
const playerBody = (name: string, primaryPositionId = "zag", value = 3) => ({
  name, primaryPositionId, secondaryPositionIds: ["lat"], ratings: ratings(value),
});
const gameBody = (playerIds: string[]) => ({
  startsAt: "2026-12-30T20:00:00-03:00", location: "Arena", fieldTypeId: "quadra", playersPerTeam: 5, teamCount: 2, drawMode: "balanced", playerIds,
});

async function newGroup(call: Call, count = 11) {
  const group = (await call("POST", "/groups", { name: "Quarta", sportId: "futebol" })).body;
  const path = `/groups/${group.id}`;
  const positions = ["gol", "gol", "vol", "vol", "lat", "lat", "lat", "lat", "ca", "ca", "zag"];
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const created = await call("POST", `${path}/players`, playerBody(`Jogador ${i}`, positions[i], 1 + (i % 5)));
    assert.equal(created.status, 201, created.text);
    ids.push(created.body.id);
  }
  return { path, id: group.id as string, ids };
}

before(async () => {
  api = await startApi();
  ana = await api.login("ana");
  bia = await api.login("bia");
});
after(() => api.close());

test("sem login, só a rota pública responde", async () => {
  const { path, ids } = await newGroup(ana, 1);
  for (const [method, url] of [
    ["GET", "/me"], ["GET", "/sports"], ["GET", "/groups"], ["POST", "/groups"], ["GET", path], ["DELETE", path],
    ["GET", `${path}/players`], ["PATCH", `${path}/players/${ids[0]}`], ["GET", `${path}/games`], ["GET", "/nao-existe"],
  ] as const) {
    assert.equal((await api.anonymous(method, url)).status, 401, `${method} ${url}`);
  }
  assert.equal((await api.anonymous("GET", "/public/games/nao-existe")).status, 404);
});

test("quem não é admin recebe 404 em todas as rotas do grupo, e nada muda", async () => {
  const { path, ids } = await newGroup(ana, 4);
  const game = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  await ana("POST", `${path}/games/${game.id}/draw`);
  const before = (await ana("GET", `${path}/games/${game.id}`)).text;
  const calls: [string, string, unknown?][] = [
    ["GET", path], ["PATCH", path, { name: "X" }], ["DELETE", path],
    ["GET", `${path}/players`], ["POST", `${path}/players`, playerBody("X")],
    ["PATCH", `${path}/players/${ids[0]}`, { name: "X" }], ["DELETE", `${path}/players/${ids[0]}`],
    ["GET", `${path}/games`], ["POST", `${path}/games`, gameBody([])],
    ["GET", `${path}/games/${game.id}`], ["PATCH", `${path}/games/${game.id}`, { teamCount: 3 }], ["DELETE", `${path}/games/${game.id}`],
    ["POST", `${path}/games/${game.id}/draw`], ["PUT", `${path}/games/${game.id}/result`, { teams: [], reserves: [] }],
  ];
  for (const [method, url, body] of calls) assert.equal((await bia(method, url, body)).status, 404, `${method} ${url}`);
  assert.equal((await ana("GET", `${path}/games/${game.id}`)).text, before);
  assert.deepEqual((await bia("GET", "/groups")).body, []);
});

test("não dá para alcançar jogador ou jogo de outro grupo pelo próprio grupo", async () => {
  const a = await newGroup(ana, 2);
  const game = (await ana("POST", `${a.path}/games`, gameBody(a.ids))).body;
  const b = await newGroup(bia, 1);
  assert.equal((await bia("PATCH", `${b.path}/players/${a.ids[0]}`, { name: "X" })).status, 404);
  assert.equal((await bia("DELETE", `${b.path}/players/${a.ids[0]}`)).status, 404);
  assert.equal((await bia("POST", `${b.path}/games`, gameBody([a.ids[0]!]))).status, 400);
  for (const [method, suffix] of [["GET", ""], ["DELETE", ""], ["POST", "/draw"]] as const) {
    assert.equal((await bia(method, `${b.path}/games/${game.id}${suffix}`)).status, 404);
  }
});

test("jogador: valida, edita e arquiva", async () => {
  const { path, ids } = await newGroup(ana, 1);
  const url = `${path}/players`;
  const good = playerBody("Zé");
  const bad: unknown[] = [
    { ...good, name: "  " }, { ...good, ratings: ratings(6) }, { ...good, ratings: ratings(3.5) }, { ...good, ratings: { vel: 3 } },
    { ...good, ratings: { ...ratings(), outro: 3 } }, { ...good, primaryPositionId: "libero" }, { ...good, groupId: "x" }, undefined,
  ];
  for (const body of bad) assert.equal((await ana("POST", url, body)).status, 400, JSON.stringify(body));

  const edited = await ana("PATCH", `${url}/${ids[0]}`, { primaryPositionId: "lat", secondaryPositionIds: ["lat", "ca", "ca"] });
  assert.equal(edited.body.name, "Jogador 0");
  assert.deepEqual(edited.body.secondaryPositionIds, ["ca"]);
  assert.deepEqual((await ana("GET", url)).body, [edited.body]);

  assert.equal((await ana("DELETE", `${url}/${ids[0]}`)).status, 204);
  assert.deepEqual((await ana("GET", url)).body, []);
  assert.equal((await ana("PATCH", `${url}/${ids[0]}`, { name: "X" })).status, 404);
  assert.equal((await ana("PATCH", `${url}/abc`, { name: "X" })).status, 404);
});

test("cria jogador com cada nota da escala do seed, lida da API como a tela faz", async () => {
  const { path } = await newGroup(ana, 0);
  const { ratingScale, attributes } = (await ana("GET", "/sports")).body[0].config;
  const rated = (value: number) => ({ ...playerBody("Zé"), ratings: Object.fromEntries(attributes.map((a: { id: string }) => [a.id, value])) });
  assert.deepEqual([ratingScale.min, ratingScale.max, ratingScale.initial, ratingScale.labels.length], [1, 5, 3, 5]);
  for (let value = ratingScale.min; value <= ratingScale.max; value++) {
    const created = await ana("POST", `${path}/players`, rated(value));
    assert.equal(created.status, 201, created.text);
    assert.deepEqual(created.body.ratings, rated(value).ratings);
  }
  for (const value of [ratingScale.min - 1, ratingScale.max + 1]) {
    const refused = await ana("POST", `${path}/players`, rated(value));
    assert.deepEqual([refused.status, refused.body.error], [400, "Dados inválidos: ratings.vel"]);
  }
});

test("jogo: cria, sorteia, troca e mostra no link público sem notas", async () => {
  const { path, ids } = await newGroup(ana);
  const created = await ana("POST", `${path}/games`, gameBody(ids));
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.startsAt, "2026-12-30T23:00:00.000Z");
  assert.match(created.body.publicSlug, /^[\w-]{16}$/);
  const url = `${path}/games/${created.body.id}`;
  const publicUrl = `/public/games/${created.body.publicSlug}`;
  assert.equal((await api.anonymous("GET", publicUrl)).status, 404, "antes do sorteio não há o que mostrar");
  assert.equal((await ana("PUT", `${url}/result`, { teams: [], reserves: [] })).status, 409);

  const drawn = (await ana("POST", `${url}/draw`)).body;
  assert.equal(drawn.drawResult.reserves.length, 1);
  assert.ok(drawn.drawResult.teams.every((t: { rotating: boolean }) => !t.rotating));
  assert.deepEqual((await ana("GET", url)).body, drawn);

  // Troca o goleiro do time 1 pela reserva: o time passa a rodízio.
  const edited = structuredClone(drawn.drawResult);
  const keeper = edited.teams[0].lineup.gol;
  edited.teams[0].lineup.gol = edited.reserves[0];
  edited.reserves[0] = keeper;
  const saved = await ana("PUT", `${url}/result`, edited);
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.body.drawResult.teams[0].rotating, true);
  assert.equal(saved.body.drawResult.teams[0].name, "Time 1");

  const repeated = structuredClone(edited);
  repeated.reserves[0] = repeated.teams[1].lineup.gol;
  assert.equal((await ana("PUT", `${url}/result`, repeated)).status, 409);

  const page = await api.anonymous("GET", publicUrl);
  assert.equal(page.status, 200);
  assert.deepEqual(Object.keys(page.body).sort(), ["field", "groupName", "location", "reserves", "startsAt", "teams"]);
  assert.deepEqual(Object.keys(page.body.teams[0].slots[0]).sort(), ["label", "player", "rotating", "x", "y"]);
  assert.doesNotMatch(page.text, /rating|overall|weight|email|ana@/i);
  for (const id of ids) assert.ok(!page.text.includes(id));
  assert.equal(page.body.teams.length, 2);
  assert.equal(page.body.reserves.length, 1);
});

test("mudar presentes ou formato só descarta o sorteio com confirmação; mudar local não pede", async () => {
  const { path, ids } = await newGroup(ana);
  const url = `${path}/games/${(await ana("POST", `${path}/games`, gameBody(ids))).body.id}`;
  const redraw = () => ana("POST", `${url}/draw`);
  await redraw();
  const moved = (await ana("PATCH", url, { location: "Outro", playerIds: [...ids].reverse(), teamCount: 2 })).body;
  assert.equal(moved.location, "Outro");
  assert.ok(moved.drawResult);
  for (const change of [{ playerIds: ids.slice(1) }, { playersPerTeam: 6 }, { fieldTypeId: "society" }, { formationId: "quadra-5-2-2" }, { teamCount: 3 }]) {
    assert.equal((await ana("PATCH", url, { ...change, location: "Não salva" })).status, 409);
  }
  assert.deepEqual((await ana("GET", url)).body, moved, "sem confirmação, nada muda");
  const discardDraw = true;
  const fewer = (await ana("PATCH", url, { playerIds: ids.slice(1), discardDraw })).body;
  assert.equal(fewer.drawResult, null);
  assert.equal(fewer.players.length, 10);
  await redraw();
  assert.equal((await ana("PATCH", url, { playersPerTeam: 6, discardDraw })).body.drawResult, null);
  assert.equal((await ana("GET", url)).body.formation.id, "quadra-6-2-2-1");
  await redraw();
  assert.equal((await ana("PATCH", url, { teamCount: 3, discardDraw })).body.drawResult, null);
  await ana("PATCH", url, { playerIds: ids.slice(0, 5) });
  assert.equal((await redraw()).status, 422);
});

test("a presença grava a sugestão, e a configuração ajustada à mão fica", async () => {
  const { path, ids } = await newGroup(ana);
  const url = `${path}/games/${(await ana("POST", `${path}/games`, gameBody([]))).body.id}`;
  const setup = async (body: unknown) => {
    assert.equal((await ana("PATCH", url, body)).status, 200);
    const { teamCount, playersPerTeam, formation } = (await ana("GET", url)).body;
    assert.equal(formation.playerCount, playersPerTeam);
    return [teamCount, playersPerTeam];
  };
  assert.deepEqual(await setup({ playerIds: ids.slice(0, 8) }), [2, 4]);
  assert.deepEqual(await setup({ playerIds: ids }), [2, 5], "sem ajuste, a sugestão acompanha");
  assert.deepEqual(await setup({ teamCount: 3, playersPerTeam: 4 }), [3, 4]);
  assert.deepEqual(await setup({ playerIds: ids.slice(1) }), [3, 4], "ajuste salvo não é trocado");
  assert.deepEqual(await setup({ playerIds: [] }), [3, 4]);
  assert.deepEqual(await setup({ playerIds: ids.slice(0, 8) }), [2, 4], "lista refeita do zero volta a sugerir");
});

test("formação: a primeira é o padrão, e combinações inválidas são recusadas", async () => {
  const { path, ids } = await newGroup(ana, 4);
  const game = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  assert.equal(game.formation.id, "quadra-5-1-2-1");
  const url = `${path}/games/${game.id}`;
  assert.equal((await ana("PATCH", url, { formationId: "quadra-5-2-2" })).body.formation.name, "2-2");
  for (const bad of [{ playersPerTeam: 8 }, { playersPerTeam: 3 }, { formationId: "society-7-2-3-1" }, { fieldTypeId: "praia" }]) {
    assert.equal((await ana("PATCH", url, bad)).status, 400, JSON.stringify(bad));
  }
  const [listed] = (await ana("GET", `${path}/games`)).body;
  assert.equal(listed.playerCount, 4);
  assert.equal(listed.drawn, false);
  await ana("POST", `${url}/draw`);
  assert.equal((await ana("GET", `${path}/games`)).body[0].drawn, true);
});

test("jogador arquivado continua nos jogos antigos", async () => {
  const { path, ids } = await newGroup(ana, 4);
  const game = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  await ana("POST", `${path}/games/${game.id}/draw`);
  await ana("DELETE", `${path}/players/${ids[0]}`);
  assert.equal((await ana("GET", `${path}/games/${game.id}`)).body.players.length, 4);
  assert.match((await api.anonymous("GET", `/public/games/${game.publicSlug}`)).text, /Jogador 0/);
  assert.equal((await ana("PATCH", `${path}/games/${game.id}`, { playerIds: ids.slice(0, 3), discardDraw: true })).status, 200);
  assert.equal((await ana("POST", `${path}/games`, gameBody(ids))).status, 400);
});

test("admin convidado usa o grupo, mas só o dono apaga, mesmo com gols", async () => {
  const { path, id, ids } = await newGroup(ana, 4);
  await api.db.insert(groupMembers).values({ groupId: id, userId: "bia", role: "admin" });
  assert.equal((await bia("GET", `${path}/players`)).status, 200);
  assert.equal((await bia("DELETE", path)).status, 403);
  const game = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  const [match] = await api.db.insert(gameMatches).values({ gameId: game.id, teamA: 0, teamB: 1 }).returning();
  await api.db.insert(goals).values({ matchId: match!.id, playerId: ids[0], team: 0 });
  assert.equal((await ana("DELETE", path)).status, 204);
  assert.equal((await ana("GET", path)).status, 404);
  assert.equal((await api.db.select().from(groupMembers).where(eq(groupMembers.groupId, id))).length, 0);
});

test("grupo com esporte inexistente é recusado", async () => {
  assert.equal((await ana("POST", "/groups", { name: "X", sportId: "xadrez" })).status, 400);
  assert.equal((await ana("GET", "/me")).body.email, "ana@example.com");
  assert.equal((await ana("GET", "/sports")).body[0].id, "futebol");
});
