const PRIVATE_SEGMENTS: [RegExp, string][] = [
  [/^\/j\/marcar\/[^/]+/, "/j/marcar/:token"],
  [/^\/j\/(?!marcar\/)[^/]+/, "/j/:slug"],
  [/^\/g\/[^/]+/, "/g/:groupId"],
  [/\/jogadores\/(?!novo(?:\/|$))[^/]+/, "/jogadores/:playerId"],
  [/\/jogos\/(?!novo(?:\/|$))[^/]+/, "/jogos/:gameId"],
];

/** Tira ids, slug público e parâmetros: quem tem o slug abre o jogo, então ele não vai para as analytics. */
export function analyticsUrl(url: string): string {
  const { origin, pathname } = new URL(url);
  return origin + PRIVATE_SEGMENTS.reduce((path, [pattern, label]) => path.replace(pattern, label), pathname);
}
