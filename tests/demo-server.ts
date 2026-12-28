// API completa com banco em memória e login automático, para ver as telas sem Google nem Neon.
// Só para uso local: nada aqui vai para produção.
import { serve } from "@hono/node-server";
import { startApi } from "./api-helpers.js";
import { config } from "./helpers.js";

const api = await startApi();
const call = await api.login("demo");

// Notas na ordem: VEL FOR AGI REF PAS FIN DRI DEF
const people: [string, string, string[], number[]][] = [
  ["Marcão", "gol", [], [4, 8, 7, 8, 5, 3, 3, 6]],
  ["Diego", "zag", ["vol"], [5, 8, 5, 5, 6, 4, 4, 8]],
  ["Rafa", "zag", ["lat"], [6, 7, 6, 5, 5, 3, 4, 7]],
  ["Tonhão", "zag", [], [3, 9, 3, 4, 4, 4, 3, 7]],
  ["Lucas", "lat", ["ponta"], [8, 5, 8, 5, 7, 6, 7, 5]],
  ["Vitinho", "lat", ["mc"], [9, 4, 8, 5, 6, 5, 8, 4]],
  ["Beto", "lat", ["zag"], [6, 6, 6, 5, 6, 4, 5, 7]],
  ["João Pedro", "lat", [], [7, 5, 7, 4, 6, 5, 6, 6]],
  ["Neto", "mc", ["vol"], [5, 5, 6, 5, 9, 7, 7, 6]],
  ["Gui", "mc", ["ponta"], [7, 4, 8, 5, 8, 6, 8, 4]],
  ["Caio", "ca", ["ponta"], [8, 7, 7, 4, 5, 9, 7, 3]],
  ["Wesley", "ca", [], [6, 8, 5, 4, 5, 8, 5, 3]],
  ["Felipe", "ponta", ["ca"], [9, 4, 8, 4, 6, 7, 9, 3]],
  ["Sérgio", "vol", ["zag"], [4, 7, 5, 5, 7, 4, 4, 8]],
  ["André", "ca", ["mc"], [5, 6, 5, 4, 6, 6, 5, 4]],
  ["Leandro", "zag", ["vol"], [5, 7, 5, 5, 6, 3, 4, 7]],
  ["Thiaguinho", "ponta", ["lat"], [9, 3, 9, 4, 6, 6, 8, 3]],
  ["Paulo", "vol", ["mc"], [5, 6, 6, 5, 7, 5, 5, 7]],
  ["Ricardo", "gol", ["zag"], [3, 7, 6, 7, 5, 2, 2, 6]],
  ["João Victor", "mc", [], [6, 5, 6, 4, 7, 6, 6, 5]],
  ["Christopher", "lat", [], [7, 6, 6, 5, 5, 4, 6, 6]],
  ["Zeca", "ca", [], [4, 7, 4, 4, 5, 7, 4, 4]],
];

const group = (await call("POST", "/groups", { name: "Pelada de quarta", sportId: "futebol" })).body;
const ids: string[] = [];
for (const [name, primaryPositionId, secondaryPositionIds, notes] of people) {
  const ratings = Object.fromEntries(config.attributes.map((a, i) => [a.id, notes[i]]));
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
