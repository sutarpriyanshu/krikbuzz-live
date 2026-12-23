CREATE UNLOGGED TABLE "league_loads" (
	"source" text PRIMARY KEY NOT NULL,
	"etag" text,
	"last_modified" text,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNLOGGED TABLE "league_matches" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"league" text NOT NULL,
	"event" text NOT NULL,
	"season" text NOT NULL,
	"format" text NOT NULL,
	"is_womens" boolean NOT NULL,
	"played_on" date NOT NULL,
	"stage" text,
	"teams" text[] NOT NULL,
	"venue" text NOT NULL,
	"result" text NOT NULL,
	"card" jsonb NOT NULL,
	"checksum" bigint NOT NULL
);
--> statement-breakpoint
CREATE UNLOGGED TABLE "league_performances" (
	"match_id" text NOT NULL,
	"player_id" text NOT NULL,
	"turn" smallint NOT NULL,
	"side" smallint NOT NULL,
	"runs" smallint,
	"balls_faced" smallint,
	"fours" smallint,
	"sixes" smallint,
	"is_out" boolean,
	"balls_bowled" smallint,
	"conceded" smallint,
	"wickets" smallint,
	"catches" smallint NOT NULL,
	CONSTRAINT "league_performances_match_id_player_id_turn_pk" PRIMARY KEY("match_id","player_id","turn")
);
--> statement-breakpoint
CREATE UNLOGGED TABLE "league_players" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE UNLOGGED TABLE "player_names" (
	"player_id" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "player_names_player_id_name_pk" PRIMARY KEY("player_id","name")
);
--> statement-breakpoint
ALTER TABLE "league_performances" ADD CONSTRAINT "league_performances_match_id_league_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."league_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "league_matches_league_season_played_on_index" ON "league_matches" USING btree ("league","season","played_on");--> statement-breakpoint
CREATE INDEX "league_matches_format_is_womens_played_on_index" ON "league_matches" USING btree ("format","is_womens","played_on");--> statement-breakpoint
CREATE INDEX "league_matches_event_index" ON "league_matches" USING btree ("event");--> statement-breakpoint
CREATE INDEX "league_performances_player_id_index" ON "league_performances" USING btree ("player_id");