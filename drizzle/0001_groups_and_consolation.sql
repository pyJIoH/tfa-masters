ALTER TABLE `divisions` ADD `group_count` integer;--> statement-breakpoint
ALTER TABLE `divisions` ADD `advance` integer;--> statement-breakpoint
ALTER TABLE `entries` ADD `group_no` integer;--> statement-breakpoint
ALTER TABLE `matches` ADD `group_no` integer;--> statement-breakpoint
ALTER TABLE `tournaments` ADD `consolation` integer DEFAULT false NOT NULL;