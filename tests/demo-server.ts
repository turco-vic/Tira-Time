// API completa com banco em memória e login automático, para ver as telas sem Google nem Neon.
// Só para uso local: nada aqui vai para produção.
import { serve } from "@hono/node-server";
import { startApi } from "./api-helpers.js";
import { config } from "./helpers.js";

const api = await startApi();
const call = await api.login("demo");

const rated = ["vel", "for", "agi", "ref", "pas", "fin", "dri", "def"]; // os demais ficam na nota inicial
const people: [string, string, string[], number[]][] = [
  ["Marcão", "gol", [], [2, 4, 4, 4, 3, 2, 2, 3]],
  ["Diego", "zag", ["vol"], [3, 4, 3, 3, 3, 2, 2, 4]],
  ["Rafa", "zag", ["lat"], [3, 4, 3, 3, 3, 2, 2, 4]],
  ["Tonhão", "zag", [], [2, 5, 2, 2, 2, 2, 2, 4]],
  ["Lucas", "lat", ["ponta"], [4, 3, 4, 3, 4, 3, 4, 3]],
  ["Vitinho", "lat", ["mc"], [5, 2, 4, 3, 3, 3, 4, 2]],
  ["Beto", "lat", ["zag"], [3, 3, 3, 3, 3, 2, 3, 4]],
  ["João Pedro", "lat", [], [4, 3, 4, 2, 3, 3, 3, 3]],
  ["Neto", "mc", ["vol"], [3, 3, 3, 3, 5, 4, 4, 3]],
  ["Gui", "mc", ["ponta"], [4, 2, 4, 3, 4, 3, 4, 2]],
  ["Caio", "ca", ["ponta"], [4, 4, 4, 2, 3, 5, 4, 2]],
  ["Wesley", "ca", [], [3, 4, 3, 2, 3, 4, 3, 2]],
  ["Felipe", "ponta", ["ca"], [5, 2, 4, 2, 3, 4, 5, 2]],
  ["Sérgio", "vol", ["zag"], [2, 4, 3, 3, 4, 2, 2, 4]],
  ["André", "ca", ["mc"], [3, 3, 3, 2, 3, 3, 3, 2]],
  ["Leandro", "zag", ["vol"], [3, 4, 3, 3, 3, 2, 2, 4]],
  ["Thiaguinho", "ponta", ["lat"], [5, 2, 5, 2, 3, 3, 4, 2]],
  ["Paulo", "vol", ["mc"], [3, 3, 3, 3, 4, 3, 3, 4]],
  ["Ricardo", "gol", ["zag"], [2, 4, 3, 4, 3, 1, 1, 3]],
  ["João Victor", "mc", [], [3, 3, 3, 2, 4, 3, 3, 3]],
  ["Christopher", "lat", [], [4, 3, 3, 3, 3, 2, 3, 3]],
  ["Zeca", "ca", [], [2, 4, 2, 2, 3, 4, 2, 2]],
  ["Primo do Beto", "mc", [], []],
];

const group = (await call("POST", "/groups", { name: "Pelada de quarta", sportId: "futebol" })).body;
const ids: string[] = [];
for (const [name, primaryPositionId, secondaryPositionIds, notes] of people) {
  const ratings = notes.length ? Object.fromEntries(config.attributes.map((a) => [a.id, notes[rated.indexOf(a.id)] ?? 3])) : {};
  ids.push((await call("POST", `/groups/${group.id}/players`, { name, primaryPositionId, secondaryPositionIds, ratings })).body.id);
}
const inDays = (days: number) => new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + days * 86_400_000).toISOString();
for (const [days, fieldTypeId, playersPerTeam, teamCount, present] of [
  [-5, "society", 7, 2, 14],
  [2, "society", 7, 2, 15],
  [9, "quadra", 5, 4, 19],
] as const) {
  const game = await call("POST", `/groups/${group.id}/games`, {
    startsAt: inDays(days), location: "Arena Central", fieldTypeId, playersPerTeam, teamCount, drawMode: "balanced", playerIds: ids.slice(0, present),
  });
  await call("POST", `/groups/${group.id}/games/${game.body.id}/draw`);
}

const redirect = (cookie: string, location: string) => new Response(null, { status: 302, headers: { "set-cookie": cookie, location } });

const port = Number(process.env.PORT ?? 3001);
serve({
  port,
  hostname: "127.0.0.1",
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/auth/sign-in/social") return Response.json({ url: "/api/demo-login" });
    if (pathname === "/api/demo-login") return redirect(`${call.cookie}; Path=/; HttpOnly; SameSite=Lax`, "/");
    if (pathname === "/api/auth/sign-out") {
      return Response.json({}, { headers: { "set-cookie": "better-auth.session_token=; Path=/; Max-Age=0" } });
    }
    return api.app.fetch(request);
  },
}, () => console.log(`Demonstração em http://localhost:${port}`));
