-- The highest tier of a badge the student has been shown the unlock for.
ALTER TABLE user_badges ADD COLUMN seen_tier TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER tier;
