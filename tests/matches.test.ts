import assert from "node:assert/strict";
import { test } from "node:test";
import { fullRound, inOrder, nextMatch, summarize, withScore, type Match, type MatchRule } from "../src/domain/matches.js";

const m = (teamA: number, teamB: number, scoreA: number, scoreB: number, extra: Partial<Match> = {}): Match => ({
  id: `${teamA}${teamB}${scoreA}${scoreB}`, teamA, teamB, scoreA, scoreB, startedAt: "2026-12-30T23:00:00.000Z", finished: true, goals: [], ...extra,
});
const teams = (count: number, rule: MatchRule, played: Match[]) => nextMatch(count, rule, played).teams;

test("primeira partida e jogo de dois times: sempre 1 x 2", () => {
  assert.deepEqual(teams(3, "loserLeaves", []), [0, 1]);
  assert.deepEqual(teams(2, "loserLeaves", [m(0, 1, 0, 3)]), [0, 1]);
});

test("quem perde sai e entra quem espera há mais tempo", () => {
  assert.deepEqual(nextMatch(3, "loserLeaves", [m(0, 1, 2, 1)]), { teams: [0, 2], leaves: 1, draw: false });
  assert.deepEqual(teams(3, "loserLeaves", [m(0, 1, 2, 1), m(0, 2, 0, 1)]), [2, 1]);
  assert.deepEqual(teams(4, "loserLeaves", [m(0, 1, 2, 1), m(0, 2, 1, 0)]), [0, 3], "o time 4 ainda não jogou");
  assert.deepEqual(teams(4, "loserLeaves", [m(0, 1, 2, 1), m(0, 2, 1, 0), m(0, 3, 1, 0)]), [0, 1]);
});

test("empate: sai quem jogou mais seguido", () => {
  assert.deepEqual(nextMatch(3, "loserLeaves", [m(0, 1, 2, 1), m(0, 2, 1, 1)]), { teams: [2, 1], leaves: 0, draw: true });
  assert.deepEqual(nextMatch(3, "loserLeaves", [m(0, 1, 0, 1), m(2, 1, 1, 1)]), { teams: [2, 0], leaves: 1, draw: true });
  assert.deepEqual(teams(3, "loserLeaves", [m(0, 1, 1, 1)]), [0, 2], "empate na primeira: fica o primeiro");
});

test("rodízio fixo: todos os confrontos se repetem por igual, sem olhar o placar", () => {
  for (const count of [3, 4, 5]) {
    const pairs = (count * (count - 1)) / 2;
    const played: Match[] = [];
    for (let i = 0; i < pairs * 2; i++) {
      const [a, b] = teams(count, "rotation", played);
      played.push(m(a, b, i % 3, 1));
      if (i === pairs - 1) assert.equal(new Set(played.map((p) => [p.teamA, p.teamB].join())).size, pairs);
    }
    const games = Array.from({ length: count }, (_, t) => played.filter((p) => p.teamA === t || p.teamB === t).length);
    assert.ok(games.every((g) => g === 2 * (count - 1)));
    if (count === 3) assert.deepEqual(played.slice(0, 3).map((p) => [p.teamA, p.teamB]), [[0, 1], [0, 2], [1, 2]]);
  }
});

test("rodada: todos contra todos uma vez, sem depender do que já foi jogado", () => {
  assert.deepEqual(fullRound(2, []), [[0, 1]]);
  assert.deepEqual(fullRound(3, []), [[0, 1], [0, 2], [1, 2]]);
  assert.deepEqual(fullRound(3, [m(0, 1, 1, 0)])[0]!.includes(2), true, "quem ficou de fora entra primeiro");
  for (const count of [3, 4, 5, 8]) {
    const round = fullRound(count, [m(0, 1, 1, 0), m(0, 1, 2, 0)]);
    assert.equal(round.length, (count * (count - 1)) / 2);
    assert.equal(new Set(round.map(String)).size, round.length);
  }
  const four = fullRound(4, []);
  assert.deepEqual([four[0], four[1]], [[0, 1], [2, 3]], "com 4 times, ninguém joga duas seguidas no começo");
});

test("ordem dos jogos: os que começaram pela hora, depois a fila", () => {
  const at = (id: string, startedAt: string | null) => ({ id, startedAt });
  const list = [at("a", null), at("b", "2026-12-30T23:20:00.000Z"), at("c", null), at("d", "2026-12-30T23:00:00.000Z")];
  assert.deepEqual(inOrder(list).map((x) => x.id), ["d", "b", "a", "c"]);
});

test("diminuir o placar tira o último autor que não cabe, só daquele time", () => {
  const goal = (team: number, playerId: string) => ({ team, playerId, ownGoal: false });
  const match = m(0, 2, 2, 1, { goals: [goal(0, "a"), goal(2, "x"), goal(0, "b")] });
  assert.deepEqual(withScore(match, 0, 1), { ...match, scoreA: 1, goals: [goal(0, "a"), goal(2, "x")] });
  assert.deepEqual(withScore(match, 2, 3), { ...match, scoreB: 3 });
});

test("resumo: só partidas encerradas, sem contar gol contra para o artilheiro", () => {
  const goal = (playerId: string | null, ownGoal = false) => ({ team: 0, playerId, ownGoal });
  const summary = summarize(3, [
    m(0, 1, 2, 1, { goals: [goal("a"), goal("b")] }),
    m(0, 2, 1, 1, { goals: [goal("b")] }),
    m(1, 2, 0, 2, { goals: [goal("c", true), goal(null)] }),
    m(0, 1, 5, 0, { finished: false, goals: [goal("a")] }),
  ]);
  assert.equal(summary.matches, 3);
  assert.deepEqual(summary.teams, [
    { team: 2, played: 2, wins: 1, draws: 1, balance: 2 },
    { team: 0, played: 2, wins: 1, draws: 1, balance: 1 },
    { team: 1, played: 2, wins: 0, draws: 0, balance: -3 },
  ]);
  assert.deepEqual(summary.scorers, [{ playerId: "b", goals: 2 }, { playerId: "a", goals: 1 }]);
});
