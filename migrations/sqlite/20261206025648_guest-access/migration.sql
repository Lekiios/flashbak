CREATE TABLE `devices` (
	`id` text PRIMARY KEY,
	`first_name` text,
	`email` text,
	`roll_size` integer,
	`is_birthday` integer DEFAULT false NOT NULL,
	`blocked` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY,
	`name` text DEFAULT 'Flashbak' NOT NULL,
	`password_hash` text,
	`default_roll_size` integer DEFAULT 15 NOT NULL,
	`birthday_roll_size` integer DEFAULT 20 NOT NULL,
	`session_starts_at` integer,
	`session_ends_at` integer,
	`reveal_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL
);
