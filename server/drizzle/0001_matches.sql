CREATE TABLE "balls" (
	"match_id" text NOT NULL,
	"seq" integer NOT NULL,
	"loop" integer NOT NULL,
	"innings" smallint NOT NULL,
	"over" smallint NOT NULL,
	"ball" smallint NOT NULL,
	"striker" text NOT NULL,
	"non_striker" text NOT NULL,
	"bowler" text NOT NULL,
	"bat_runs" smallint NOT NULL,
	"extra" jsonb,
	"wicket" jsonb,
	"free_hit" boolean NOT NULL,
	"score" jsonb NOT NULL,
	"bowled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balls_match_id_seq_pk" PRIMARY KEY("match_id","seq")
);
--> statement-breakpoint
CREATE TABLE "match_loops" (
	"match_id" text NOT NULL,
	"loop" integer NOT NULL,
	"fixture" jsonb NOT NULL,
	"first_seq" integer NOT NULL,
	"final_state" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_loops_match_id_loop_pk" PRIMARY KEY("match_id","loop")
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"loop" integer DEFAULT 0 NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_loops" ADD CONSTRAINT "match_loops_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;