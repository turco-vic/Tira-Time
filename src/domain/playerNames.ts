type Named = { name: string; nickname: string | null };

/** Como o jogador aparece fora do cadastro: o apelido, se houver, ou o nome completo. */
export const shownName = ({ name, nickname }: Named) => nickname || name;

/** Reserva de um time só leva o nome dele: "Beto (Time 2)". */
export const reserveName = (name: string, team: string | null | undefined) => (team ? `${name} (${team})` : name);

/** Os jogadores com o nome que aparece nos times. */
export const shownPlayers = <T extends Named & { id: string }>(players: T[]) =>
  new Map(players.map((p) => [p.id, { ...p, name: shownName(p) }]));

/** Maiúsculas, acentos e espaços não bastam para diferenciar dois jogadores. */
const nameKey = (p: Named) =>
  shownName(p).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export const sameShownName = (a: Named, b: Named) => nameKey(a) === nameKey(b);

/** Quem aparece com o mesmo nome no grupo, em conjuntos de dois ou mais. */
export function repeatedNames<T extends Named>(players: T[]) {
  const byName = new Map<string, T[]>();
  for (const p of players) byName.set(nameKey(p), [...(byName.get(nameKey(p)) ?? []), p]);
  return [...byName.values()].filter((same) => same.length > 1);
}

export const repeatedTitle = (name: string) => `Já existe um ${name} no grupo.`;
export const REPEATED_HINT = "Use outro apelido para diferenciar.";
