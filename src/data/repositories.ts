import type { MarkAction, MarkedMatch } from "../domain/marking";
import type { Match, MatchRule } from "../domain/matches";
import type { DrawMode, DrawResult, FieldType, Formation, RatedPlayer, RotatingMode, SportConfig } from "../domain/types";

// As telas só conhecem estas interfaces. A troca de implementação acontece em ./index.ts.

export type User = { id: string; name: string; email: string };
export type Sport = { id: string; name: string; config: SportConfig };
export type Group = { id: string; name: string; sportId: string; role: "owner" | "admin" };
export type PlayerInput = Omit<RatedPlayer, "id" | "unknown">;

export type GameSettings = {
  startsAt: string;
  location: string | null;
  mapUrl: string | null;
  fieldTypeId: string;
  playersPerTeam: number;
  teamCount: number;
  drawMode: DrawMode;
  rotatingMode: RotatingMode;
};
export type MatchSettings = { matchMinutes: number; matchRule: MatchRule };
type StoredGame = GameSettings & MatchSettings & { id: string; formation: Formation; publicSlug: string };
export type GameSummary = StoredGame & { playerCount: number; drawn: boolean };
export type GameDetails = StoredGame & { players: RatedPlayer[]; drawResult: DrawResult | null; matches: Match[] };
export type GameInput = GameSettings & Partial<MatchSettings> & { formationId: string; playerIds: string[] };

/** Uma linha do histórico: "20:14 · Carlão · gol de Victor (Time 2)". */
export type GameEvent = { at: string; by: string; what: string };
export type MarkerLinks = { expiresAt: string; links: { id: string; token: string; name: string | null }[] };

type Person = { id: string; name: string };
/** O que o marcador vê: só o necessário para marcar os jogos. */
export type MarkedGame = {
  groupName: string;
  startsAt: string;
  location: string | null;
  matchMinutes: number;
  matches: MarkedMatch[];
  teams: { name: string; players: Person[] }[];
  fixed: { title: string; players: Person[] };
  reserves: Person[];
};

export type PublicGame = {
  groupName: string;
  startsAt: string;
  location: string | null;
  field: Pick<FieldType, "width" | "height" | "shapes">;
  teams: { name: string; shirt: string | null; slots: { label: string; x: number; y: number; player: string | null; rotating: boolean }[] }[];
  /** Fixos no campo, que não são de nenhum time. */
  fixed: { title: string; players: string[] } | null;
  reserves: string[];
  /** Na ordem de `reserves`: o índice do time do reserva, ou null. */
  reserveTeams: (number | null)[];
  matchMinutes: number;
  /** Times são índices em `teams`. */
  matches: (Omit<Match, "id" | "goals" | "version"> & { goals: { team: number; player: string | null; ownGoal: boolean }[]; fixed: [string | null, string | null] | null })[];
  scorers: { name: string; goals: number }[];
  /** O mais recente primeiro. */
  events: GameEvent[];
};

export interface SessionRepository {
  me(): Promise<User>;
  options(): Promise<{ passwordReset: boolean }>;
  signIn(input: { email: string; password: string }): Promise<void>;
  signUp(input: { name: string; email: string; password: string }): Promise<void>;
  /** Leva o navegador para a tela do Google. */
  signInWithGoogle(): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(token: string, newPassword: string): Promise<void>;
  signOut(): Promise<void>;
}

export interface GroupRepository {
  sports(): Promise<Sport[]>;
  list(): Promise<Group[]>;
  create(input: { name: string; sportId: string }): Promise<Group>;
}

export interface PlayerRepository {
  list(groupId: string): Promise<RatedPlayer[]>;
  create(groupId: string, input: PlayerInput): Promise<RatedPlayer>;
  update(groupId: string, id: string, input: PlayerInput): Promise<RatedPlayer>;
  remove(groupId: string, id: string): Promise<void>;
}

export interface GameRepository {
  list(groupId: string): Promise<GameSummary[]>;
  get(groupId: string, id: string): Promise<GameDetails>;
  create(groupId: string, input: GameInput): Promise<GameDetails>;
  /** Mudança que apaga o sorteio falha com DrawWouldBeLost, a não ser que `discardDraw` seja verdadeiro. */
  update(groupId: string, id: string, input: Partial<GameInput>, discardDraw: boolean): Promise<GameDetails>;
  remove(groupId: string, id: string): Promise<void>;
  /** Com partidas registradas, falha se `discardMatches` não for verdadeiro. */
  draw(groupId: string, id: string, discardMatches?: boolean): Promise<GameDetails>;
  saveResult(groupId: string, id: string, result: DrawResult): Promise<GameDetails>;
  /** Os jogos e o histórico, que mudam enquanto outras pessoas marcam. */
  live(groupId: string, id: string): Promise<{ matches: Match[]; events: GameEvent[] }>;
  /** Cria ou substitui a partida com este id. Recusa se alguém a mudou depois de `match.version`. */
  saveMatch(groupId: string, id: string, match: Match): Promise<{ version: number }>;
  removeMatch(groupId: string, id: string, matchId: string): Promise<void>;
  public(slug: string): Promise<PublicGame>;
}

export interface MarkerRepository {
  links(groupId: string, gameId: string): Promise<MarkerLinks>;
  invite(groupId: string, gameId: string): Promise<MarkerLinks>;
  revoke(groupId: string, gameId: string, id: string): Promise<void>;
  /** Daqui para baixo, sem conta: quem tem o link. LinkClosed quando ele não vale mais. */
  game(token: string): Promise<MarkedGame>;
  rename(token: string, name: string): Promise<void>;
  act(token: string, by: string, action: MarkAction): Promise<{ matches: MarkedMatch[] }>;
}

export class RepositoryError extends Error {}
export class NotSignedIn extends RepositoryError {}
/** A API entendeu o pedido e não aceitou: repetir não adianta. */
export class Refused extends RepositoryError {}
/** O link de marcador venceu ou foi desativado. */
export class LinkClosed extends Refused {}
export class NotFound extends Refused {}
export class DrawWouldBeLost extends RepositoryError {}
