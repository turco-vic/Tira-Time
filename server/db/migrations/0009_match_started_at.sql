ALTER TABLE "game_matches" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
UPDATE "game_matches" SET "started_at" = "created_at";