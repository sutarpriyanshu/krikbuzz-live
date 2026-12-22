CREATE TABLE "commentary_lines" (
	"kind" text NOT NULL,
	"template" text NOT NULL,
	CONSTRAINT "commentary_lines_kind_template_pk" PRIMARY KEY("kind","template")
);
