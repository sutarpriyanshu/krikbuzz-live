CREATE TABLE "super_matches" (
	"id" text PRIMARY KEY NOT NULL,
	"season" integer NOT NULL,
	"number" smallint NOT NULL,
	"stage" text NOT NULL,
	"home" text,
	"away" text,
	"starts_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"winner" text,
	"result" text,
	"innings" jsonb
);
--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "is_once" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "super_matches_season_number_index" ON "super_matches" USING btree ("season","number");