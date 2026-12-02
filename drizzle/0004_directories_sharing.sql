CREATE TABLE `directories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`parent_id` text,
	`depth` integer NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `directories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "directories_name_check" CHECK(length(trim("directories"."name")) between 1 and 80 and "directories"."name" = trim("directories"."name") and instr("directories"."name", '/') = 0),
	CONSTRAINT "directories_description_check" CHECK(length("directories"."description") <= 500),
	CONSTRAINT "directories_parent_not_self" CHECK("directories"."parent_id" is null or "directories"."parent_id" <> "directories"."id"),
	CONSTRAINT "directories_depth_check" CHECK("directories"."depth" between 0 and 4 and ("directories"."parent_id" is null) = ("directories"."depth" = 0)),
	CONSTRAINT "directories_is_default_check" CHECK("directories"."is_default" in (0, 1) and ("directories"."is_default" = 0 or "directories"."parent_id" is null)),
	CONSTRAINT "directories_created_by_check" CHECK("directories"."created_by" = lower("directories"."created_by") and length("directories"."created_by") > 0)
);
--> statement-breakpoint
CREATE INDEX `directories_parent_id_idx` ON `directories` (`parent_id`);--> statement-breakpoint
CREATE INDEX `directories_depth_name_idx` ON `directories` (`depth`,lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX `directories_root_name_uidx` ON `directories` (lower("name")) WHERE "directories"."parent_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `directories_parent_name_uidx` ON `directories` (`parent_id`,lower("name")) WHERE "directories"."parent_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `directories_single_default_uidx` ON `directories` (`is_default`) WHERE "directories"."is_default" = 1;--> statement-breakpoint
CREATE TABLE `directory_shares` (
	`id` text PRIMARY KEY NOT NULL,
	`directory_id` text NOT NULL,
	`principal_type` text NOT NULL,
	`principal_id` text NOT NULL,
	`role` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`directory_id`) REFERENCES `directories`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "directory_shares_principal_type_check" CHECK("directory_shares"."principal_type" in ('member', 'all_members')),
	CONSTRAINT "directory_shares_principal_id_check" CHECK(("directory_shares"."principal_type" = 'all_members' and "directory_shares"."principal_id" = '*') or ("directory_shares"."principal_type" = 'member' and "directory_shares"."principal_id" = lower("directory_shares"."principal_id") and length("directory_shares"."principal_id") > 0 and "directory_shares"."principal_id" <> '*')),
	CONSTRAINT "directory_shares_role_check" CHECK("directory_shares"."role" in ('viewer', 'editor', 'manager')),
	CONSTRAINT "directory_shares_created_by_check" CHECK("directory_shares"."created_by" = lower("directory_shares"."created_by") and length("directory_shares"."created_by") > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `directory_shares_dir_principal_uidx` ON `directory_shares` (`directory_id`,`principal_type`,`principal_id`);--> statement-breakpoint
CREATE INDEX `directory_shares_principal_idx` ON `directory_shares` (`principal_type`,`principal_id`);--> statement-breakpoint
ALTER TABLE `members` ADD `role` text DEFAULT 'member' NOT NULL CONSTRAINT "members_role_check" CHECK(`role` in ('admin', 'member'));--> statement-breakpoint
CREATE INDEX `members_role_removed_at_idx` ON `members` (`role`,`removed_at`);--> statement-breakpoint
INSERT INTO `directories` (`id`, `name`, `description`, `parent_id`, `depth`, `is_default`, `created_by`, `created_at`, `updated_at`) VALUES ('dir_default_shared', 'チーム共有', '', NULL, 0, 1, 'system', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));--> statement-breakpoint
INSERT INTO `directory_shares` (`id`, `directory_id`, `principal_type`, `principal_id`, `role`, `created_by`, `created_at`, `updated_at`) VALUES ('share_default_all_members', 'dir_default_shared', 'all_members', '*', 'editor', 'system', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));--> statement-breakpoint
ALTER TABLE `skills` ADD `directory_id` text REFERENCES directories(id) ON DELETE restrict;--> statement-breakpoint
UPDATE `skills` SET `directory_id` = 'dir_default_shared' WHERE `directory_id` IS NULL;--> statement-breakpoint
CREATE INDEX `skills_directory_updated_at_idx` ON `skills` (`directory_id`,`updated_at`);--> statement-breakpoint
CREATE TRIGGER `skills_directory_id_default_insert` AFTER INSERT ON `skills` FOR EACH ROW WHEN NEW.`directory_id` IS NULL BEGIN UPDATE `skills` SET `directory_id` = 'dir_default_shared' WHERE `id` = NEW.`id`; END;--> statement-breakpoint
CREATE TRIGGER `skills_directory_id_not_null_update` BEFORE UPDATE OF `directory_id` ON `skills` FOR EACH ROW WHEN NEW.`directory_id` IS NULL BEGIN SELECT RAISE(ABORT, 'skills.directory_id は空にできません'); END;--> statement-breakpoint
CREATE TRIGGER `directories_depth_insert` BEFORE INSERT ON `directories` FOR EACH ROW WHEN NEW.`parent_id` IS NOT NULL BEGIN SELECT RAISE(ABORT, 'directories.depth は親の depth + 1 でなければなりません') WHERE NEW.`depth` IS NOT (SELECT `depth` + 1 FROM `directories` WHERE `id` = NEW.`parent_id`); END;--> statement-breakpoint
CREATE TRIGGER `directories_parent_depth_update` BEFORE UPDATE OF `parent_id`, `depth` ON `directories` FOR EACH ROW WHEN NEW.`parent_id` IS NOT NULL BEGIN SELECT RAISE(ABORT, 'directories.depth は親の depth + 1 でなければなりません') WHERE NEW.`depth` IS NOT (SELECT `depth` + 1 FROM `directories` WHERE `id` = NEW.`parent_id`); SELECT RAISE(ABORT, 'directories が循環します') WHERE EXISTS (WITH RECURSIVE `ancestors`(`id`) AS (SELECT NEW.`parent_id` UNION SELECT `d`.`parent_id` FROM `directories` `d` JOIN `ancestors` `a` ON `d`.`id` = `a`.`id` WHERE `d`.`parent_id` IS NOT NULL) SELECT 1 FROM `ancestors` WHERE `id` = NEW.`id`); END;--> statement-breakpoint
CREATE TRIGGER `directories_protect_default_delete` BEFORE DELETE ON `directories` FOR EACH ROW WHEN OLD.`is_default` = 1 BEGIN SELECT RAISE(ABORT, '既定のディレクトリは削除できません'); END;--> statement-breakpoint
CREATE TRIGGER `directories_protect_default_update` BEFORE UPDATE ON `directories` FOR EACH ROW WHEN OLD.`is_default` = 1 AND (NEW.`is_default` <> 1 OR NEW.`parent_id` IS NOT NULL OR NEW.`id` <> OLD.`id`) BEGIN SELECT RAISE(ABORT, '既定のディレクトリは移動も変更もできません'); END;--> statement-breakpoint
ALTER TABLE `uploads` ADD `target_directory_id` text REFERENCES directories(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `uploads_target_directory_id_idx` ON `uploads` (`target_directory_id`);
