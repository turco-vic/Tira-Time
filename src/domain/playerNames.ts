type Named = { name: string; nickname: string | null };

/** Como o jogador aparece fora do cadastro: o apelido, se houver, ou o nome completo. */
export const shownName = ({ name, nickname }: Named) => nickname || name;

/** Os jogadores com o nome que aparece nos times. */
export const shownPlayers = <T extends Named & { id: string }>(players: T[]) =>
  new Map(players.map((p) => [p.id, { ...p, name: shownName(p) }]));
