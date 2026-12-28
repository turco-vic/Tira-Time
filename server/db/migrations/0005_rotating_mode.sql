CREATE TYPE "public"."rotating_mode" AS ENUM('team', 'field', 'rotation');--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "rotating_mode" "rotating_mode" DEFAULT 'team' NOT NULL;