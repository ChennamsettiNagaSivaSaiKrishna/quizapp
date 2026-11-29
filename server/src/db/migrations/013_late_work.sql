-- Work sent after its deadline gives XP only once faculty approve it. This marks such a solve,
-- while it waits and afterwards.
ALTER TABLE coding_solves ADD COLUMN late TINYINT(1) NOT NULL DEFAULT 0;
