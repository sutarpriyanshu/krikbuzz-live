CREATE TABLE "real_scores" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"matches" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone,
	"asked_at" timestamp with time zone DEFAULT '1970-01-01T00:00:00.000Z' NOT NULL,
	"day" text DEFAULT '' NOT NULL,
	"asked" integer DEFAULT 0 NOT NULL
);
