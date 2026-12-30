import { formatShareDate } from "./formatDate.js";
import { mapLink } from "./maps.js";
import { groupTitle, rotatingSlot } from "./overall.js";
import { reserveName } from "./playerNames.js";
import { shirtLabel } from "./shirts.js";
import { reserveTeam } from "./swap.js";
import type { DrawResult, Formation, SportConfig } from "./types.js";

type ShareInput = {
  config: SportConfig;
  formation: Formation;
  result: DrawResult;
  names: ReadonlyMap<string, string>;
  title: string;
  startsAt: Date | string;
  location?: string | null;
  mapUrl?: string | null;
  /** Link público. */
  url: string;
  /** Falso: só data, local e link, para quando a imagem já mostra os times. */
  withTeams?: boolean;
};

/** O WhatsApp corta a legenda de uma imagem depois disso. */
export const CAPTION_LIMIT = 1024;

/** Tira o que o WhatsApp leria como formatação e quebras de linha. */
const clean = (text: string) => text.replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();

/** Texto para o WhatsApp. Não leva notas nem overalls: só admins podem ver. */
export function shareText({ config, formation, result, names, title, startsAt, location, mapUrl, url, withTeams = true }: ShareInput): string {
  const name = (id: string) => clean(names.get(id) ?? "");
  const rotatingId = rotatingSlot(config, formation)?.id;
  const abbr = config.positions.find((p) => p.id === config.rotatingPositionId)?.abbr;
  const map = mapLink(location, mapUrl);

  const lineups = [
    ...result.teams.map((team) => [
      `*${clean(team.name)}*${team.shirt ? ` (${shirtLabel(team.shirt)})` : ""}`,
      ...formation.slots.flatMap((slot) => {
        const id = team.lineup[slot.id];
        return id ? [`${name(id)}${slot.id === rotatingId ? ` (${abbr})` : ""}`] : [];
      }),
    ]),
    result.fixed?.length ? [`*${groupTitle(config)} fixos:*`, ...result.fixed.map(name)] : [],
    result.reserves.length ? ["*Reservas:*", ...result.reserves.map((id) => reserveName(name(id), result.teams[reserveTeam(result, id) ?? -1]?.name))] : [],
  ];
  const blocks = [
    [`*${clean(title)}*`, formatShareDate(startsAt)],
    [...(location ? [clean(location)] : []), ...(map ? [map] : [])],
    ...(withTeams ? lineups : []),
    ["Placar ao vivo:", url],
  ];
  return blocks
    .filter((lines) => lines.length)
    .map((lines) => lines.join("\n"))
    .join("\n\n");
}
