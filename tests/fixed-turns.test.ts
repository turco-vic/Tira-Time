import assert from "node:assert/strict";
import { test } from "node:test";
import { fixedTurns, type Turn } from "../src/domain/fixedTurns.js";
import { fullRound, nextMatch, type Match } from "../src/domain/matches.js";

type Pair = Pick<Match, "teamA" | "teamB">;
const pairs = (list: [number, number][]): Pair[] => list.map(([teamA, teamB]) => ({ teamA, teamB }));
const rounds = (teams: number, count: number) => {
  const played: Pair[] = [];
  for (let i = 0; i < count; i++) played.push(...pairs(fullRound(teams, played.map((p) => ({ ...p, scoreA: 0, scoreB: 0 })))));
  return played;
};
const times = (matches: Pair[], turns: Turn[], team: number, id: string) =>
  matches.filter((m, i) => (m.teamA === team && turns[i]![0] === id) || (m.teamB === team && turns[i]![1] === id)).length;

test("3 times e 2 goleiros: em cada rodada todo time joga uma vez com cada um", () => {
  const matches = rounds(3, 4);
  const turns = fixedTurns(["M", "R"], matches);
  assert.deepEqual(turns.slice(0, 3), [["M", "R"], ["R", "M"], ["M", "R"]]);
  for (let round = 0; round < 4; round++) {
    const [from, to] = [round * 3, round * 3 + 3];
    for (const team of [0, 1, 2]) for (const id of ["M", "R"]) assert.equal(times(matches.slice(from, to), turns.slice(from, to), team, id), 1, `rodada ${round + 1}, time ${team + 1}`);
  }
});

test("2 times: os goleiros trocam de lado a cada jogo", () => {
  assert.deepEqual(fixedTurns(["M", "R"], pairs([[0, 1], [0, 1], [0, 1]])), [["M", "R"], ["R", "M"], ["M", "R"]]);
});

test("outros números de times e quem perde sai: a diferença por time fica pequena", () => {
  const cases: [number, Pair[]][] = [4, 5, 6].map((n) => [n, rounds(n, 2)]);
  for (let seed = 1; seed <= 30; seed++) {
    const played: Match[] = [];
    for (let i = 0; i < 12; i++) {
      const [teamA, teamB] = nextMatch(3, "loserLeaves", played).teams;
      const scoreA = (seed * (i + 3) * 7) % 3;
      played.push({ id: "", teamA, teamB, scoreA, scoreB: 1, startedAt: null, finished: true, goals: [] });
    }
    cases.push([3, played]);
  }
  for (const [teams, matches] of cases) {
    const turns = fixedTurns(["M", "R"], matches);
    for (let t = 0; t < teams; t++) {
      const gap = Math.abs(times(matches, turns, t, "M") - times(matches, turns, t, "R"));
      assert.ok(gap <= 2, `${teams} times, time ${t + 1}: ${gap}`);
    }
  }
});

test("3 goleiros descansam por igual; 1 goleiro alterna; nenhum não gera nada", () => {
  const matches = rounds(3, 2);
  const three = fixedTurns(["M", "R", "Z"], matches);
  for (const id of ["M", "R", "Z"]) assert.equal(three.flat().filter((x) => x === id).length, 4);
  assert.ok(three.every(([a, b]) => a !== b));
  assert.deepEqual(fixedTurns(["M"], pairs([[0, 1], [0, 1]])), [["M", null], [null, "M"]]);
  assert.deepEqual(fixedTurns([], matches), []);
});

test("jogos novos na fila não mudam os que já estavam", () => {
  const matches = rounds(4, 3);
  const all = fixedTurns(["M", "R"], matches);
  for (let n = 1; n < matches.length; n++) assert.deepEqual(fixedTurns(["M", "R"], matches.slice(0, n)), all.slice(0, n));
});
