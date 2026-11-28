CREATE TABLE `trip_documents` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`data` text NOT NULL,
	`updated_at` text NOT NULL,
	`write_token` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trip_history` (
	`revision` integer PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`created_at` text NOT NULL,
	`author` text NOT NULL,
	`summary` text NOT NULL
);
