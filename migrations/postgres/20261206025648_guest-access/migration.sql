CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY,
	"first_name" text,
	"email" text,
	"roll_size" integer,
	"is_birthday" boolean DEFAULT false NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" text PRIMARY KEY,
	"name" text DEFAULT 'Flashbak' NOT NULL,
	"password_hash" text,
	"default_roll_size" integer DEFAULT 15 NOT NULL,
	"birthday_roll_size" integer DEFAULT 20 NOT NULL,
	"session_starts_at" timestamp with time zone,
	"session_ends_at" timestamp with time zone,
	"reveal_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
