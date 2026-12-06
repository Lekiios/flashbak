CREATE TABLE `photos` (
	`id` text PRIMARY KEY,
	`client_id` text NOT NULL,
	`device_id` text NOT NULL,
	`shot_number` integer NOT NULL,
	`captured_at` integer NOT NULL,
	`full_file_id` text NOT NULL,
	`album_file_id` text NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	CONSTRAINT `fk_photos_device_id_devices_id_fk` FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photos_client_id_idx` ON `photos` (`client_id`);--> statement-breakpoint
CREATE INDEX `photos_device_id_idx` ON `photos` (`device_id`);