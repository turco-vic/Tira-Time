export type Named = { id: string; name: string; nickname: string | null };
/** `shortName`: para quando `displayName` não cabe. */
export type ShownName = { displayName: string; shortName: string };

/** "João" e "joao" são o mesmo nome para quem lê. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function counter(texts: string[]) {
  const count = new Map<string, number>();
  for (const text of texts) count.set(plain(text), (count.get(plain(text)) ?? 0) + 1);
  return (text: string) => count.get(plain(text)) ?? 0;
}

/**
 * Como cada um aparece fora do cadastro: o apelido ou, sem ele, o primeiro nome.
 * Se repetir no grupo, primeiro nome e sobrenome ("João Silva"), ou a inicial se não couber ("João S.").
 * `people` é o grupo inteiro, para o nome não mudar de um jogo para outro.
 */
export function playerNames(people: Named[]): Map<string, ShownName> {
  const parts = people.map(({ id, name, nickname }) => {
    const words = name.trim().split(/\s+/);
    const first = words[0]!;
    const last = words.length > 1 ? words.at(-1)! : null;
    return {
      id,
      nickname,
      label: nickname || first,
      surnamed: last ? `${first} ${last}` : first,
      // Sobrenome de uma ou duas letras não fica mais curto com a inicial e o ponto.
      initial: !last ? first : last.length > 2 ? `${first} ${last[0]}.` : `${first} ${last}`,
      full: words.join(" "),
    };
  });
  const labels = counter(parts.map((p) => p.label));
  const nicknames = counter(parts.flatMap((p) => p.nickname || []));
  const repeats = (p: (typeof parts)[number]) => (p.nickname ? nicknames(p.nickname) : labels(p.label)) > 1;
  const surnamed = counter(parts.filter(repeats).map((p) => p.surnamed));
  const initials = counter(parts.filter(repeats).map((p) => p.initial));
  return new Map(
    parts.map((p) => {
      if (!repeats(p)) return [p.id, { displayName: p.label, shortName: p.label }];
      const displayName = surnamed(p.surnamed) > 1 ? p.full : p.surnamed;
      return [p.id, { displayName, shortName: initials(p.initial) > 1 ? displayName : p.initial }];
    }),
  );
}

/** Os jogadores com o nome que aparece nos times. */
export const shownPlayers = <T extends { id: string } & ShownName>(players: T[]) =>
  new Map(players.map((p) => [p.id, { ...p, name: p.displayName }]));

export const shortNamesOf = (players: ({ id: string } & ShownName)[]) => new Map(players.map((p) => [p.id, p.shortName]));
