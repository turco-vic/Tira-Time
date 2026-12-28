ALTER TABLE "games" ADD COLUMN "field_type_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "players_per_team" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "formation" jsonb NOT NULL;