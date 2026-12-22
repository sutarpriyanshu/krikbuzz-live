CREATE TYPE "public"."prediction_bucket" AS ENUM('0-5', '6-10', '11+');--> statement-breakpoint
CREATE TABLE "over_results" (
	"match_id" text NOT NULL,
	"loop" integer NOT NULL,
	"innings" smallint NOT NULL,
	"over" smallint NOT NULL,
	"runs" smallint NOT NULL,
	"points" jsonb NOT NULL,
	CONSTRAINT "over_results_match_id_loop_innings_over_pk" PRIMARY KEY("match_id","loop","innings","over")
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"match_id" text NOT NULL,
	"loop" integer NOT NULL,
	"innings" smallint NOT NULL,
	"over" smallint NOT NULL,
	"user_id" uuid NOT NULL,
	"bucket" "prediction_bucket" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "predictions_match_id_loop_innings_over_user_id_pk" PRIMARY KEY("match_id","loop","innings","over","user_id")
);
--> statement-breakpoint
ALTER TABLE "over_results" ADD CONSTRAINT "over_results_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "predictions_user_id_index" ON "predictions" USING btree ("user_id");