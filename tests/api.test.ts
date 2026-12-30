import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { gameMatches, goals, groupMembers, playerSportProfiles } from "../server/db/schema.js";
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

const START = "2026-12-30T23:00:00.000Z";
const matchBody = (change = {}) => ({ teamA: 0, teamB: 1, scoreA: 0, scoreB: 0, finished: false, goals: [] as object[], startedAt: START as string | null, ...change });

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
    ["PUT", `${path}/games/${game.id}/matches/${randomUUID()}`, matchBody()], ["DELETE", `${path}/games/${game.id}/matches/${randomUUID()}`],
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

test("sem notas: entra com {}, conta com a média do grupo no jogo e deixa de ser desconhecido ao receber notas", async () => {
  const { path, ids } = await newGroup(ana, 6);
  const created = await ana("POST", `${path}/players`, { ...playerBody("Novato", "ca"), ratings: {} });
  assert.equal(created.status, 201, created.text);
  assert.deepEqual([created.body.unknown, created.body.ratings], [true, {}]);
  const game = (await ana("POST", `${path}/games`, gameBody([...ids, created.body.id]))).body;
  const inGame = game.players.find((p: { id: string }) => p.id === created.body.id);
  assert.equal(inGame.unknown, true);
  assert.equal(inGame.ratings.pas, (1 + 2 + 3 + 4 + 5 + 1) / 6, "aqui os goleiros também jogam na linha");
  assert.equal(inGame.ratings.ref, 1.5, "média dos dois goleiros");
  assert.equal((await ana("POST", `${path}/games/${game.id}/draw`)).status, 200);
  assert.doesNotMatch((await api.anonymous("GET", `/public/games/${game.publicSlug}`)).text, /unknown|rating/);

  const renamed = await ana("PATCH", `${path}/players/${created.body.id}`, { name: "Novato 2" });
  assert.deepEqual([renamed.body.unknown, renamed.body.ratings], [true, {}]);
  const known = await ana("PATCH", `${path}/players/${created.body.id}`, { ratings: ratings(4) });
  assert.equal(known.body.unknown, false);
  assert.ok((await ana("GET", `${path}/players`)).body.every((p: { unknown: boolean }) => !p.unknown));
});

test("fixos no campo: times só de linha, fixos à parte no app e no link público", async () => {
  const { path, ids } = await newGroup(ana);
  const field = { ...gameBody(ids), playersPerTeam: 4, rotatingMode: "field" };
  assert.equal((await ana("POST", `${path}/games`, { ...field, playersPerTeam: 7 })).status, 400, "7 com goleiro são 6 de linha");
  const game = (await ana("POST", `${path}/games`, field)).body;
  assert.equal(game.formation.slots.length, 4);
  const url = `${path}/games/${game.id}`;
  const { drawResult } = (await ana("POST", `${url}/draw`)).body;
  assert.deepEqual([...drawResult.fixed].sort(), ids.slice(0, 2).sort());
  assert.equal(drawResult.reserves.length, 1);
  assert.equal((await ana("PUT", `${url}/result`, drawResult)).status, 200);
  assert.equal((await ana("PUT", `${url}/result`, { ...drawResult, fixed: undefined })).status, 409);
  const page = (await api.anonymous("GET", `/public/games/${game.publicSlug}`)).body;
  assert.deepEqual([page.fixed.title, page.fixed.players.sort()], ["Goleiros", ["Jogador 0", "Jogador 1"]]);
  assert.equal((await ana("PATCH", url, { playerIds: ids.slice(2), discardDraw: true })).status, 200);
  assert.equal((await ana("POST", `${url}/draw`)).status, 422, "sem ninguém para ficar fixo");
});

test("migração dos atributos novos: começam em 3, sem mexer nas notas nem em quem não tem", async () => {
  const { path, ids } = await newGroup(ana, 2);
  const profile = (id: string) => eq(playerSportProfiles.playerId, id);
  const old = { vel: 5, for: 1, agi: 2, ref: 4, pas: 5, fin: 1, dri: 2, def: 4 };
  await api.db.update(playerSportProfiles).set({ ratings: old }).where(profile(ids[0]!));
  await api.db.update(playerSportProfiles).set({ ratings: {} }).where(profile(ids[1]!));
  const migration = sql.raw(await readFile("server/db/migrations/0006_new_attributes.sql", "utf8"));
  await api.db.execute(migration);
  await api.db.execute(migration);
  const found = (await ana("GET", `${path}/players`)).body;
  assert.deepEqual(found.map((p: { ratings: unknown }) => p.ratings), [{ ...old, res: 3, pos: 3, sai: 3, rep: 3 }, {}]);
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
  assert.deepEqual(Object.keys(page.body).sort(), ["events", "field", "fixed", "groupName", "location", "matchMinutes", "matches", "reserveTeams", "reserves", "scorers", "startsAt", "teams"]);
  assert.deepEqual(Object.keys(page.body.teams[0].slots[0]).sort(), ["label", "player", "rotating", "x", "y"]);
  assert.doesNotMatch(page.text, /rating|overall|weight|email|ana@/i);
  for (const id of ids) assert.ok(!page.text.includes(id));
  assert.equal(page.body.teams.length, 2);
  assert.equal(page.body.reserves.length, 1);
});

test("camiseta e reserva de um time: salvam, aparecem no link público e a cor fica no novo sorteio", async () => {
  const { path, ids } = await newGroup(ana);
  const game = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  const url = `${path}/games/${game.id}`;
  const { drawResult } = (await ana("POST", `${url}/draw`)).body;
  const put = (change: object) => ana("PUT", `${url}/result`, { ...drawResult, ...change });
  const teams = drawResult.teams.map((t: object, i: number) => ({ ...t, shirt: i ? "branca" : "preta" }));
  const shirts = (r: { teams: { shirt?: string }[] }) => r.teams.map((t) => t.shirt);
  assert.equal((await put({ teams, reserveTeams: [1] })).status, 200);
  const page = (await api.anonymous("GET", `/public/games/${game.publicSlug}`)).body;
  assert.deepEqual([shirts(page), page.reserveTeams], [["preta", "branca"], [1]]);
  assert.equal((await put({ reserveTeams: [2] })).status, 409, "time inexistente");
  assert.equal((await put({ reserveTeams: [1, 1] })).status, 409, "mais vínculos que reservas");
  assert.equal((await put({ teams: teams.map((t: object) => ({ ...t, shirt: "xadrez" })) })).status, 400);
  // App antigo, que não conhece os campos, não apaga o que foi escolhido.
  const old = (await put({})).body.drawResult;
  assert.deepEqual([shirts(old), old.reserveTeams], [["preta", "branca"], [1]]);
  const free = (await put({ teams: teams.map((t: object) => ({ ...t, shirt: null })), reserveTeams: [null] })).body.drawResult;
  assert.deepEqual(free, drawResult);
  await put({ teams, reserveTeams: [1] });
  const again = (await ana("POST", `${url}/draw`)).body.drawResult;
  assert.deepEqual([shirts(again), again.reserveTeams], [["preta", "branca"], undefined]);
});

test("mudar presentes ou formato só descarta o sorteio com confirmação; mudar local não pede", async () => {
  const { path, ids } = await newGroup(ana);
  const url = `${path}/games/${(await ana("POST", `${path}/games`, gameBody(ids))).body.id}`;
  const redraw = () => ana("POST", `${url}/draw`);
  await redraw();
  const moved = (await ana("PATCH", url, { location: "Outro", playerIds: [...ids].reverse(), teamCount: 2 })).body;
  assert.equal(moved.location, "Outro");
  assert.ok(moved.drawResult);
  for (const change of [{ playerIds: ids.slice(1) }, { playersPerTeam: 6 }, { fieldTypeId: "society" }, { formationId: "quadra-5-2-2" }, { teamCount: 3 }, { rotatingMode: "rotation" }]) {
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

test("mudar a presença não mexe na configuração", async () => {
  const { path, ids } = await newGroup(ana);
  const url = `${path}/games/${(await ana("POST", `${path}/games`, gameBody([]))).body.id}`;
  const { teamCount, playersPerTeam, rotatingMode } = (await ana("PATCH", url, { playerIds: ids.slice(0, 8) })).body;
  assert.deepEqual([teamCount, playersPerTeam, rotatingMode], [2, 5, "team"]);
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

test("apelido: opcional, some quando vazio e aparece no jogo e no link público", async () => {
  const { path } = await newGroup(ana, 0);
  const add = async (name: string, nickname?: string | null) => (await ana("POST", `${path}/players`, { ...playerBody(name), nickname })).body;
  const all = [await add("José Roberto", "  Beto "), await add("João Pedro"), await add("Carlos Souza", ""), await add("Davi Lima")];
  await add("João Victor"); // no grupo, mas fora do jogo
  assert.deepEqual(all.map((p) => p.nickname), ["Beto", null, null, null]);
  assert.equal((await ana("POST", `${path}/players`, { ...playerBody("X"), nickname: "a".repeat(31) })).status, 400);
  const url = `${path}/players/${all[3].id}`;
  assert.equal((await ana("PATCH", url, { nickname: "Dadá" })).body.nickname, "Dadá");
  assert.equal((await ana("PATCH", url, { name: "Davi Melo" })).body.nickname, "Dadá", "quem não manda o apelido não apaga");
  assert.equal((await ana("PATCH", url, { nickname: null })).body.nickname, null);

  const game = (await ana("POST", `${path}/games`, gameBody(all.map((p) => p.id)))).body;
  const inGame = game.players.map((p: { name: string; nickname: string | null }) => [p.name, p.nickname]);
  assert.deepEqual(inGame.sort(), [["Carlos Souza", null], ["Davi Melo", null], ["José Roberto", "Beto"], ["João Pedro", null]].sort(), "o app recebe nome e apelido de quem está no jogo");
  await ana("POST", `${path}/games/${game.id}/draw`);
  const page = await api.anonymous("GET", `/public/games/${game.publicSlug}`);
  const shown = page.body.teams.flatMap((t: { slots: { player: string | null }[] }) => t.slots).flatMap((s: { player: string | null }) => s.player ?? []);
  assert.deepEqual(shown.sort(), ["Beto", "Carlos Souza", "Davi Melo", "João Pedro"]);
  assert.doesNotMatch(page.text, /Roberto/, "com apelido, o nome do cadastro não vai para o link público");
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

test("partidas: cria, repete o envio sem duplicar, guarda gols em ordem e mostra placar e autores no link público", async () => {
  const { path, ids } = await newGroup(ana);
  const created = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  assert.deepEqual([created.matchMinutes, created.matchRule, created.matches], [10, "loserLeaves", []]);
  const url = `${path}/games/${created.id}`;
  const [first, second] = [randomUUID(), randomUUID()];
  const put = (id: string, change?: object) => ana("PUT", `${url}/matches/${id}`, matchBody(change));
  assert.equal((await put(first)).status, 409, "sem sorteio não há times");
  await ana("POST", `${url}/draw`);

  assert.equal((await put(first)).status, 200);
  const goals = [2, 0, 1].map((i) => ({ team: 0, playerId: ids[i], ownGoal: false }));
  const played = { scoreA: 4, scoreB: 1, finished: true, goals: [...goals, { team: 1, playerId: null, ownGoal: true }] };
  for (let i = 0; i < 2; i++) assert.equal((await put(first, played)).status, 200);
  assert.equal((await put(second)).status, 200);
  const { matches, players } = (await ana("GET", url)).body;
  const nameOf = (id: string) => players.find((p: { id: string }) => p.id === id).name;
  assert.deepEqual(matches, [{ id: first, ...matchBody(played), version: 1 }, { id: second, ...matchBody(), version: 0 }]);

  for (const bad of [
    { teamB: 0 }, { teamB: 2 }, { teamA: -1 }, { scoreA: -1 }, { scoreA: 100 }, { finished: undefined },
    { goals: [goals[0]] }, { scoreA: 1, goals: [{ ...goals[0], team: 2 }] }, { scoreA: 1, goals: [{ ...goals[0], playerId: randomUUID() }] },
  ]) {
    assert.equal((await put(second, bad)).status, 400, JSON.stringify(bad));
  }

  const page = await api.anonymous("GET", `/public/games/${created.publicSlug}`);
  assert.deepEqual(page.body.matches, [
    { teamA: 0, teamB: 1, scoreA: 4, scoreB: 1, startedAt: START, finished: true, fixed: null, goals: [
      ...[2, 0, 1].map((i) => ({ team: 0, player: nameOf(ids[i]!), ownGoal: false })), { team: 1, player: null, ownGoal: true },
    ] },
    { teamA: 0, teamB: 1, scoreA: 0, scoreB: 0, startedAt: START, finished: false, fixed: null, goals: [] },
  ]);
  assert.deepEqual(page.body.scorers, [2, 0, 1].map((i) => ({ name: nameOf(ids[i]!), goals: 1 })));
  for (const id of [...ids, first, second]) assert.ok(!page.text.includes(id));

  assert.equal((await ana("PATCH", url, { matchMinutes: 7, matchRule: "rotation" })).body.matches.length, 2, "duração e regra não mexem no sorteio");
  for (const bad of [{ matchMinutes: 0 }, { matchMinutes: 91 }, { matchRule: "x" }]) assert.equal((await ana("PATCH", url, bad)).status, 400);
  for (let i = 0; i < 2; i++) assert.equal((await ana("DELETE", `${url}/matches/${second}`)).status, 204);
  assert.deepEqual((await ana("GET", url)).body.matches.map((m: { id: string }) => m.id), [first]);
});

test("goleiros fixos: o link público diz quem fica com cada time nos jogos por vir", async () => {
  const { path, ids } = await newGroup(ana);
  const created = await ana("POST", `${path}/games`, { ...gameBody(ids), playersPerTeam: 3, teamCount: 3, rotatingMode: "field" });
  assert.equal(created.status, 201, created.text);
  const url = `${path}/games/${created.body.id}`;
  const { drawResult } = (await ana("POST", `${url}/draw`)).body;
  assert.equal(drawResult.fixed.length, 2);
  for (const [teamA, teamB, finished] of [[0, 1, true], [0, 2, false], [1, 2, false]]) {
    await ana("PUT", `${url}/matches/${randomUUID()}`, matchBody({ teamA, teamB, finished, startedAt: finished ? START : null }));
  }
  const page = await api.anonymous("GET", `/public/games/${created.body.publicSlug}`);
  const turns = page.body.matches.map((m: { fixed: string[] | null }) => m.fixed);
  assert.equal(turns[0], null);
  assert.deepEqual(turns[2], [...turns[1]].reverse(), "o time 3 joga uma vez com cada um");
  assert.deepEqual([...turns[1]].sort(), [...page.body.fixed.players].sort());
  for (const id of ids) assert.ok(!page.text.includes(id));
});

test("link do mapa: salva, é lembrado na lista, não some em outra edição e recusa link de fora", async () => {
  const { path, ids } = await newGroup(ana);
  assert.equal((await ana("POST", `${path}/games`, gameBody(ids))).body.mapUrl, null, "opcional");
  const mapUrl = "https://maps.app.goo.gl/AbC1";
  const { body: game } = await ana("POST", `${path}/games`, { ...gameBody(ids), mapUrl: `Arena ${mapUrl}` });
  assert.equal(game.mapUrl, mapUrl);
  const url = `${path}/games/${game.id}`;
  assert.equal((await ana("PATCH", url, { location: "Arena 2" })).body.mapUrl, mapUrl);
  assert.ok((await ana("GET", `${path}/games`)).body.some((g: { mapUrl: string | null }) => g.mapUrl === mapUrl));
  assert.equal((await ana("PATCH", url, { mapUrl: "https://example.com/x" })).status, 400);
  assert.equal((await ana("PATCH", url, { mapUrl: null })).body.mapUrl, null);
});

test("partidas: a fila guarda a ordem, começa quando mandam e aparece no link público", async () => {
  const { path, ids } = await newGroup(ana);
  const created = (await ana("POST", `${path}/games`, gameBody(ids))).body;
  const url = `${path}/games/${created.id}`;
  await ana("POST", `${url}/draw`);
  const queue = [randomUUID(), randomUUID(), randomUUID()];
  const put = (id: string, change?: object) => ana("PUT", `${url}/matches/${id}`, matchBody(change));
  const list = async () => (await ana("GET", url)).body.matches as { id: string; startedAt: string | null }[];
  for (const id of queue) assert.equal((await put(id, { startedAt: null })).status, 200);
  assert.deepEqual((await list()).map((x) => [x.id, x.startedAt]), queue.map((id) => [id, null]));

  await put(queue[1]!);
  const page = (await api.anonymous("GET", `/public/games/${created.publicSlug}`)).body;
  assert.deepEqual(page.matches.map((x: { startedAt: string | null }) => x.startedAt), [START, null, null], "a que começou vem primeiro");

  // App antigo, que não manda startedAt: mantém o que está salvo, e partida nova já nasce começada.
  await put(queue[1]!, { startedAt: undefined, scoreA: 1 });
  const fresh = randomUUID();
  await put(fresh, { startedAt: undefined });
  await put(queue[2]!, { startedAt: null, finished: true });
  const saved = new Map((await list()).map((x) => [x.id, x.startedAt]));
  assert.equal(saved.get(queue[1]!), START);
  assert.ok(saved.get(fresh) && saved.get(queue[2]!), "encerrada sempre tem hora de início");
  assert.equal((await put(fresh, { startedAt: "ontem" })).status, 400);
});

test("partidas: outro jogo não alcança, e sortear de novo só apaga com confirmação", async () => {
  const { path, ids } = await newGroup(ana);
  const newGame = async () => {
    const url = `${path}/games/${(await ana("POST", `${path}/games`, gameBody(ids))).body.id}`;
    await ana("POST", `${url}/draw`);
    return url;
  };
  const [a, b] = [await newGame(), await newGame()];
  const id = randomUUID();
  await ana("PUT", `${a}/matches/${id}`, matchBody({ scoreA: 1, goals: [{ team: 0, playerId: ids[0], ownGoal: false }] }));
  assert.equal((await ana("PUT", `${b}/matches/${id}`, matchBody())).status, 404);
  await ana("DELETE", `${b}/matches/${id}`);
  const saved = (await ana("GET", a)).body;
  assert.equal(saved.matches[0].goals.length, 1);

  assert.equal((await ana("POST", `${a}/draw`)).status, 409);
  assert.deepEqual((await ana("GET", a)).body, saved);
  assert.deepEqual((await ana("POST", `${a}/draw?discardMatches=true`)).body.matches, []);
  assert.deepEqual((await ana("GET", a)).body.matches, []);

  await ana("PUT", `${a}/matches/${id}`, matchBody());
  assert.deepEqual((await ana("PATCH", a, { teamCount: 3, discardDraw: true })).body.matches, []);
});

test("grupo com esporte inexistente é recusado", async () => {
  assert.equal((await ana("POST", "/groups", { name: "X", sportId: "xadrez" })).status, 400);
  assert.equal((await ana("GET", "/me")).body.email, "ana@example.com");
  assert.equal((await ana("GET", "/sports")).body[0].id, "futebol");
});
