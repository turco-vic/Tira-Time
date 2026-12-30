import assert from "node:assert/strict";
import { test } from "node:test";
import { brToIso, formatGameDate, fromInputs, isoToBr, isTime, maskDate, maskTime, toInputs, weekday } from "../src/domain/formatDate.js";
import { formationsFor } from "../src/domain/formations.js";
import { viewTeam } from "../src/domain/overall.js";
import { findMapUrl, mapLink } from "../src/domain/maps.js";
import { shareText } from "../src/domain/shareText.js";
import { isValidResult, reserveTeam, swapLimit, swapPlayers } from "../src/domain/swap.js";
import type { DrawResult } from "../src/domain/types.js";
import { byId, config, formation, player } from "./helpers.js";

const f = formation("quadra-5-1-2-1");
const players = [
  player("g1", "gol", [], 4), player("a1", "vol", [], 3), player("a2", "lat", [], 3), player("a3", "lat", [], 3), player("a4", "ca", [], 3),
  player("b0", "ca", [], 2), player("b1", "vol", [], 3), player("b2", "lat", [], 3), player("b3", "lat", [], 3), player("b4", "ca", [], 3),
  player("r1", "ca", [], 5),
];
const result: DrawResult = {
  teams: [
    { name: "Time 1", rotating: false, lineup: { gol: "g1", fixo: "a1", "ala-e": "a2", "ala-d": "a3", pivo: "a4" } },
    { name: "Time 2", rotating: true, lineup: { gol: "b0", fixo: "b1", "ala-e": "b2", "ala-d": "b3", pivo: "b4" } },
  ],
  reserves: ["r1"],
};
const context = { config, formation: f, rotatingMode: "team" as const, players: byId(players) };

test("troca entre times e com a reserva, sem alterar o original", () => {
  const before = structuredClone(result);
  const between = swapPlayers(result, "a1", "b1", context);
  assert.equal(between.teams[0]!.lineup.fixo, "b1");
  assert.equal(between.teams[1]!.lineup.fixo, "a1");
  const bench = swapPlayers(result, "a4", "r1", context);
  assert.equal(bench.teams[0]!.lineup.pivo, "r1");
  assert.deepEqual(bench.reserves, ["a4"]);
  const inside = swapPlayers(result, "a1", "a4", context);
  assert.deepEqual([inside.teams[0]!.lineup.fixo, inside.teams[0]!.lineup.pivo], ["a4", "a1"]);
  assert.deepEqual(result, before);
});

test("reserva de um time só troca com quem é dele, e quem sai fica no lugar", () => {
  const linked: DrawResult = { ...result, reserveTeams: [1] };
  assert.deepEqual(swapLimit(linked, "a4", "r1"), { reserve: "r1", team: 1 });
  assert.equal(swapPlayers(linked, "r1", "a4", context), linked);
  const swapped = swapPlayers(linked, "r1", "b4", context);
  assert.equal(swapped.teams[1]!.lineup.pivo, "r1");
  assert.deepEqual([swapped.reserves, reserveTeam(swapped, "b4"), reserveTeam(swapped, "r1")], [["b4"], 1, null]);
  assert.notEqual(swapPlayers(linked, "a1", "b1", context), linked, "os demais trocam entre times");
  const two: DrawResult = { ...result, reserves: ["r1", "r2", "r3"], reserveTeams: [1, 1, null] };
  assert.equal(swapLimit(two, "r1", "r2"), null);
  assert.ok(swapLimit(two, "r3", "r1"));
});

test("texto do WhatsApp com camiseta e reserva de um time", () => {
  const [first, second] = result.teams;
  const text = shareText({ config, formation: f, result: { ...result, teams: [{ ...first!, shirt: "preta" }, { ...second!, shirt: "sem camisa" }], reserveTeams: [1] }, names: new Map(players.map((p) => [p.id, p.id])), title: "Pelada", startsAt: "2026-12-30T23:00:00Z", url: "https://app.example.com/j/abc" });
  assert.match(text, /\*Time 1\* \(camiseta preta\)\n/);
  assert.match(text, /\*Time 2\* \(sem camisa\)\n/);
  assert.match(text, /\*Reservas:\*\nr1 \(Time 2\)\n/);
});

test("em rodízio, nem goleiro de posição tira o time do rodízio", () => {
  const swapped = swapPlayers(result, "g1", "b0", { ...context, rotatingMode: "rotation" });
  assert.deepEqual(swapped.teams.map((t) => t.rotating), [true, true]);
});

test("fixo no campo troca com jogador de time e conta na conferência dos presentes", () => {
  const line = formationsFor(config, "quadra", 4, "field")[0]!;
  const lineup = (t: string) => Object.fromEntries(line.slots.map((s, i) => [s.id, `${t}${i + 1}`]));
  const field: DrawResult = { teams: ["a", "b"].map((t) => ({ name: t, rotating: false, lineup: lineup(t) })), reserves: [], fixed: ["g1", "b0"] };
  const swapped = swapPlayers(field, "g1", "a1", { ...context, formation: line, rotatingMode: "field" });
  assert.deepEqual(swapped.fixed, ["a1", "b0"]);
  assert.ok(Object.values(swapped.teams[0]!.lineup).includes("g1"));
  const ids = players.map((p) => p.id).filter((id) => id !== "r1");
  assert.ok(isValidResult(swapped, line, 2, ids));
  assert.ok(!isValidResult({ ...swapped, fixed: [] }, line, 2, ids));
  const text = shareText({ config, formation: line, result: field, names: new Map(ids.map((id) => [id, id])), title: "Pelada", startsAt: "2026-12-30T23:00:00Z", url: "https://app.example.com/j/abc" });
  assert.match(text, /20:00\n\n\*a\*\na1\n[^]*\n\n\*Goleiros fixos:\*\ng1\nb0\n\nPlacar ao vivo:\n/);
});

test("overall muda na troca, e desfazer volta ao estado inicial", () => {
  const view = (r: DrawResult) => viewTeam(config, f, r.teams[0]!, context.players).overall;
  const swapped = swapPlayers(result, "a4", "r1", context);
  assert.ok(view(swapped) > view(result));
  assert.deepEqual(swapPlayers(swapped, "a4", "r1", context), result);
});

test("levar o goleiro para o outro time muda quem está em rodízio", () => {
  const swapped = swapPlayers(result, "g1", "b0", context);
  assert.deepEqual(swapped.teams.map((t) => t.rotating), [true, false]);
});

test("quem está no rodízio não conta na força nem aparece como improvisado", () => {
  const view = viewTeam(config, f, result.teams[1]!, context.players);
  assert.equal(view.overall, 60);
  assert.equal(view.slots[0]!.outOfPosition, false);
});

test("id desconhecido ou repetido não faz nada", () => {
  assert.equal(swapPlayers(result, "a1", "nada", context), result);
  assert.equal(swapPlayers(result, "a1", "a1", context), result);
});

test("resultado editado precisa ter todos os presentes uma vez", () => {
  const ids = players.map((p) => p.id);
  assert.ok(isValidResult(result, f, 2, ids));
  const repeated = structuredClone(result);
  repeated.teams[0]!.lineup.fixo = "a4";
  assert.ok(!isValidResult(repeated, f, 2, ids));
  const extraSlot = structuredClone(result);
  extraSlot.teams[0]!.lineup.outra = null;
  assert.ok(!isValidResult(extraSlot, f, 2, ids));
});

test("data sai em horário de Brasília", () => {
  assert.equal(formatGameDate("2026-12-31T01:30:00Z"), "qua, 30/12, 22:30");
  assert.equal(formatGameDate("2026-12-30T03:00:00Z"), "qua, 30/12, 00:00");
});

test("texto do WhatsApp", () => {
  const names = new Map(players.map((p) => [p.id, p.id === "a1" ? "Zé *Bala*" : p.id]));
  const text = shareText({ config, formation: f, result, names, title: "Pelada de quarta", startsAt: "2026-12-30T23:00:00Z", location: "Arena", url: "https://app.example.com/j/abc" });
  assert.equal(text, `*Pelada de quarta*
Qua, 30/12 às 20:00

Arena
https://www.google.com/maps/search/?api=1&query=Arena

*Time 1*
g1 (GOL)
Zé Bala
a2
a3
a4

*Time 2*
b0 (GOL)
b1
b2
b3
b4

*Reservas:*
r1

Placar ao vivo:
https://app.example.com/j/abc`);
  const bare = shareText({ config, formation: f, result: { ...result, reserves: [] }, names, title: "P", startsAt: "2026-12-30T23:00:00Z", url: "https://x.y/j/a" });
  assert.match(bare, /20:00\n\n\*Time 1\*/);
  assert.doesNotMatch(bare, /Reservas|fixos|maps/);
});

test("texto sem os times: só data, local, mapa e link", () => {
  const text = shareText({
    config, formation: f, result: { ...result, fixed: ["g1"] }, names: new Map(players.map((p) => [p.id, p.id])), title: "Pelada",
    startsAt: "2026-12-30T23:00:00Z", location: "Arena", mapUrl: "https://waze.com/ul/abc", url: "https://app.example.com/j/abc", withTeams: false,
  });
  assert.equal(text, "*Pelada*\nQua, 30/12 às 20:00\n\nArena\nhttps://waze.com/ul/abc\n\nPlacar ao vivo:\nhttps://app.example.com/j/abc");
});

test("link do mapa: vale o informado; sem ele, busca pelo nome do local", () => {
  assert.equal(mapLink("Nova Acec (quadra 3) & Cia", null), "https://www.google.com/maps/search/?api=1&query=Nova%20Acec%20%28quadra%203%29%20%26%20Cia");
  assert.equal(mapLink("Arena", "https://waze.com/ul/abc"), "https://waze.com/ul/abc");
  assert.equal(mapLink(" ", null), null);
});

test("link colado: aceita Google Maps e Waze, com ou sem o nome junto, e recusa o resto", () => {
  for (const ok of ["https://maps.app.goo.gl/AbC1", "https://www.google.com/maps/place/Nova+Acec/@-23.5,-46.6,17z", "https://www.google.com.br/maps?q=1", "https://waze.com/ul/h6gy", "https://ul.waze.com/ul?ll=1%2C2"]) {
    assert.equal(findMapUrl(ok), ok);
  }
  assert.equal(findMapUrl("Nova Acec https://maps.app.goo.gl/AbC1 "), "https://maps.app.goo.gl/AbC1");
  assert.equal(findMapUrl("maps.app.goo.gl/AbC1"), "https://maps.app.goo.gl/AbC1");
  assert.equal(findMapUrl("http://waze.com/ul/a"), "https://waze.com/ul/a");
  for (const bad of ["", "Nova Acec", "https://example.com/maps", "https://google.com.golpe.net/maps", "https://google.com@golpe.net/", "javascript:alert(1)", "https://notwaze.com/ul"]) assert.equal(findMapUrl(bad), null, bad);
});
test("campos de data e hora usam Brasília nos dois sentidos", () => {
  assert.equal(fromInputs("2026-12-30", "20:00"), "2026-12-30T23:00:00.000Z");
  assert.deepEqual(toInputs("2026-12-31T01:30:00Z"), { date: "2026-12-30", time: "22:30" });
});

test("data dd/mm/aaaa e hora de 24h, enquanto digita e depois", () => {
  assert.deepEqual(["3", "30", "301", "30122026", "30/12/20269", "5/1"].map(maskDate), ["3", "30", "30/1", "30/12/2026", "30/12/2026", "05/1"]);
  assert.deepEqual(["2", "20", "200", "2000", "8:00", "08:00 PM"].map(maskTime), ["2", "20", "20:0", "20:00", "08:00", "08:00"]);
  assert.equal(brToIso("30/12/2026"), "2026-12-30");
  assert.equal(isoToBr("2026-12-30"), "30/12/2026");
  for (const bad of ["31/02/2026", "12/30/2026", "30/12/26", ""]) assert.equal(brToIso(bad), null, bad);
  assert.deepEqual(["20:00", "00:00", "23:59", "24:00", "20:60", "8:00"].map(isTime), [true, true, true, false, false, false]);
  assert.equal(weekday("2026-12-30"), "quarta-feira");
});
