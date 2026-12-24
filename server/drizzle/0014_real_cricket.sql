CREATE TABLE "real_matches" (
	"id" text PRIMARY KEY NOT NULL,
	"day" date NOT NULL,
	"match" jsonb NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"card" jsonb,
	"card_asked_at" timestamp with time zone,
	"card_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "real_tables" (
	"league_id" text NOT NULL,
	"season" integer NOT NULL,
	"groups" jsonb NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "real_tables_league_id_season_pk" PRIMARY KEY("league_id","season")
);
--> statement-breakpoint
CREATE TABLE "real_usage" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"day" text NOT NULL,
	"asked" integer NOT NULL,
	"asked_for" jsonb NOT NULL,
	"scores_asked_at" timestamp with time zone,
	"scores_at" timestamp with time zone
);
