CREATE TABLE "innings_summaries" (
	"match_id" text NOT NULL,
	"loop" integer NOT NULL,
	"innings" smallint NOT NULL,
	"team" text NOT NULL,
	"score" text NOT NULL,
	"headline" text NOT NULL,
	"highlights" text[] NOT NULL,
	"written_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "innings_summaries_match_id_loop_innings_pk" PRIMARY KEY("match_id","loop","innings")
);
--> statement-breakpoint
ALTER TABLE "balls" ADD COLUMN "detail" jsonb;--> statement-breakpoint
ALTER TABLE "balls" ADD COLUMN "commentary" text;--> statement-breakpoint
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;