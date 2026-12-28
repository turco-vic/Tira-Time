CREATE TYPE "public"."match_rule" AS ENUM('loserLeaves', 'rotation');--> statement-breakpoint
ALTER TABLE "game_matches" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "match_minutes" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "match_rule" "match_rule" DEFAULT 'loserLeaves' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_match_minutes_min" CHECK ("games"."match_minutes" >= 1);