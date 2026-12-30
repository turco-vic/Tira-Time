import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema.js";
import { MATCH_RULES } from "../../src/domain/matches.js";
import { ROTATING_MODES, type DrawResult, type Formation, type Ratings, type SportConfig } from "../../src/domain/types.js";

export * from "./auth-schema.js";

const createdAt = timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp("updated_at", { withTimezone: true })
  .notNull()
  .defaultNow()
  .$onUpdate(() => new Date());

export const memberRole = pgEnum("member_role", ["owner", "admin"]);
export const drawMode = pgEnum("draw_mode", ["balanced", "random"]);
export const rotatingMode = pgEnum("rotating_mode", ROTATING_MODES);
export const matchRule = pgEnum("match_rule", MATCH_RULES);

/** Populada pelo seed. */
export const sports = pgTable("sports", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  config: jsonb("config").$type<SportConfig>().notNull(),
  updatedAt,
});

export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    sportId: text("sport_id").notNull().references(() => sports.id),
    ownerId: text("owner_id").notNull().references(() => user.id),
    createdAt,
    updatedAt,
  },
  (t) => [index("groups_owner_idx").on(t.ownerId)],
);

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    index("group_members_user_idx").on(t.userId),
    uniqueIndex("group_members_one_owner").on(t.groupId).where(sql`${t.role} = 'owner'`),
  ],
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    /** Nulo na v1. Na v2 o jogador assume o próprio perfil. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    nickname: text("nickname"),
    photoUrl: text("photo_url"),
    /** Excluir arquiva: jogos antigos continuam mostrando o nome. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt,
    updatedAt,
  },
  (t) => [
    index("players_group_idx").on(t.groupId),
    uniqueIndex("players_group_user").on(t.groupId, t.userId),
  ],
);

export const playerSportProfiles = pgTable(
  "player_sport_profiles",
  {
    playerId: uuid("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    sportId: text("sport_id").notNull().references(() => sports.id),
    /** Vazio ({}): ainda sem notas. */
    ratings: jsonb("ratings").$type<Ratings>().notNull(),
    primaryPositionId: text("primary_position_id").notNull(),
    secondaryPositionIds: text("secondary_position_ids").array().notNull().default(sql`'{}'::text[]`),
    updatedAt,
  },
  (t) => [primaryKey({ columns: [t.playerId, t.sportId] })],
);

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    /** Instante absoluto. Exibido em America/Sao_Paulo. */
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    location: text("location"),
    /** Link do Google Maps ou do Waze. Nulo: o app monta uma busca pelo nome do local. */
    mapUrl: text("map_url"),
    fieldTypeId: text("field_type_id").notNull(),
    playersPerTeam: integer("players_per_team").notNull(),
    /** Cópia da formação usada: mudar a config do esporte não altera jogos existentes. */
    formation: jsonb("formation").$type<Formation>().notNull(),
    teamCount: integer("team_count").notNull().default(2),
    drawMode: drawMode("draw_mode").notNull().default("balanced"),
    rotatingMode: rotatingMode("rotating_mode").notNull().default("team"),
    /** Duração combinada de cada partida. */
    matchMinutes: integer("match_minutes").notNull().default(10),
    /** Só faz diferença com 3 ou mais times. */
    matchRule: matchRule("match_rule").notNull().default("loserLeaves"),
    /** Nulo até o primeiro sorteio. */
    drawResult: jsonb("draw_result").$type<DrawResult>(),
    /** nanoid de 16 caracteres, gerado na API. Nunca sequencial. */
    publicSlug: text("public_slug").notNull().unique(),
    createdAt,
    updatedAt,
  },
  (t) => [
    index("games_group_date_idx").on(t.groupId, t.startsAt),
    check("games_team_count_min", sql`${t.teamCount} >= 2`),
    check("games_match_minutes_min", sql`${t.matchMinutes} >= 1`),
  ],
);

/** Presentes. */
export const gamePlayers = pgTable(
  "game_players",
  {
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").notNull().references(() => players.id),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.playerId] }),
    index("game_players_player_idx").on(t.playerId),
  ],
);

/** Um confronto dentro do jogo. Com 3+ times, um jogo tem vários. */
export const gameMatches = pgTable(
  "game_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    /** Índices em drawResult.teams */
    teamA: integer("team_a").notNull(),
    teamB: integer("team_b").notNull(),
    scoreA: integer("score_a").notNull().default(0),
    scoreB: integer("score_b").notNull().default(0),
    /** Nulo: ainda na fila. */
    startedAt: timestamp("started_at", { withTimezone: true }),
    /** Nulo: na fila ou em andamento. */
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Sobe a cada mudança: quem salva por cima de algo que não viu é recusado. */
    version: integer("version").notNull().default(0),
    createdAt,
  },
  (t) => [
    index("game_matches_game_idx").on(t.gameId),
    check("game_matches_distinct_teams", sql`${t.teamA} <> ${t.teamB}`),
    check("game_matches_score_min", sql`${t.scoreA} >= 0 and ${t.scoreB} >= 0`),
  ],
);

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id").notNull().references(() => gameMatches.id, { onDelete: "cascade" }),
    /** Nulo: gol sem autor registrado. */
    playerId: uuid("player_id").references(() => players.id),
    /** Time que recebeu o ponto. */
    team: integer("team").notNull(),
    ownGoal: boolean("own_goal").notNull().default(false),
    createdAt,
  },
  (t) => [index("goals_match_idx").on(t.matchId), index("goals_player_idx").on(t.playerId)],
);

/** Um link de marcador por pessoa. Vence às 23:59 do dia seguinte à pelada, conta feita na leitura. */
export const gameMarkers = pgTable(
  "game_markers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    /** nanoid de 32 caracteres. Quem tem o link marca os jogos desta pelada. */
    token: text("token").notNull().unique(),
    /** O nome que a pessoa digitou ao abrir. */
    name: text("name"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [index("game_markers_game_idx").on(t.gameId)],
);

/** Histórico. O texto é gravado pronto: continua igual mesmo se o jogo for excluído ou o jogador mudar de nome. */
export const gameEvents = pgTable(
  "game_events",
  {
    /** Nas ações de marcador vem do aparelho: repetir um envio não registra duas vezes. */
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    markerId: uuid("marker_id").references(() => gameMarkers.id, { onDelete: "set null" }),
    actor: text("actor").notNull(),
    what: text("what").notNull(),
    /** Falso: só os admins veem. */
    isPublic: boolean("is_public").notNull(),
    createdAt,
  },
  (t) => [index("game_events_game_idx").on(t.gameId, t.createdAt)],
);
