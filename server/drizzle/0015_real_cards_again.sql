-- Scorecards stored before today lack who did not bat. They are fetched again when a fan opens them.
UPDATE "real_matches" SET "card" = NULL, "card_asked_at" = NULL, "card_at" = NULL;
