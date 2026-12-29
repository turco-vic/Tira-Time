import { formatGameDate } from "./formatDate.js";
import { groupTitle, rotatingSlot, slotLabel } from "./overall.js";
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
  url?: string;
};

/** Tira o que o WhatsApp leria como formatação e quebras de linha. */
const clean = (text: string) => text.replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();

/** Texto para o WhatsApp. Não leva notas nem overalls: só admins podem ver. */
export function shareText({ config, formation, result, names, title, startsAt, location, url }: ShareInput): string {
  const name = (id: string) => clean(names.get(id) ?? "");
  const rotatingId = rotatingSlot(config, formation)?.id;

  const header = [`*${clean(title)}*`, formatGameDate(startsAt), ...(location ? [clean(location)] : [])];
  const teams = result.teams.map((team) => [
    `*${clean(team.name)}*${team.shirt ? ` (${shirtLabel(team.shirt)})` : ""}`,
    ...formation.slots.flatMap((slot) => {
      const id = team.lineup[slot.id];
      if (!id) return [];
      return [`${slotLabel(config, slot)}: ${name(id)}${team.rotating && slot.id === rotatingId ? " (rodízio)" : ""}`];
    }),
  ]);
  const fixed = result.fixed?.length ? [[`*${groupTitle(config)}*`, ...result.fixed.map(name)]] : [];
  const reserves = result.reserves.length ? [["*Reservas*", ...result.reserves.map((id) => reserveName(name(id), result.teams[reserveTeam(result, id) ?? -1]?.name))]] : [];
  return [header, ...fixed, ...teams, ...reserves, ...(url ? [[url]] : [])].map((block) => block.join("\n")).join("\n\n");
}
