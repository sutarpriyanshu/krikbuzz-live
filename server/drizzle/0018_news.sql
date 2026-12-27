CREATE TABLE "news" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"items" jsonb NOT NULL,
	"updated_at" timestamp with time zone,
	"next_at" timestamp with time zone NOT NULL
);
