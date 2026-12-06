CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY,
	"client_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"shot_number" integer NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"full_file_id" uuid NOT NULL,
	"album_file_id" uuid NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "photos_client_id_idx" ON "photos" ("client_id");--> statement-breakpoint
CREATE INDEX "photos_device_id_idx" ON "photos" ("device_id");--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_device_id_devices_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE;