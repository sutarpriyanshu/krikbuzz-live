CREATE TABLE "small_usage" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"day" text NOT NULL,
	"asked" integer NOT NULL,
	"cards" integer NOT NULL,
	"next_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "real_matches" ADD COLUMN "small" jsonb;