-- Screenshot proof for coding problems, and problems the faculty write themselves.

-- A written problem has a description and no link.
ALTER TABLE coding_problems
  ADD COLUMN description TEXT NULL,
  MODIFY url VARCHAR(500) NULL;

-- `decided_at` is set only when a person confirmed or sent back, never for an automatic Codeforces solve.
-- After faculty undo a confirmation, only faculty decide it, until the student sends it again.
ALTER TABLE coding_solves
  ADD COLUMN decided_at DATETIME NULL,
  ADD COLUMN faculty_only TINYINT(1) NOT NULL DEFAULT 0;

UPDATE coding_solves SET decided_at = COALESCE(solved_at, sent_at, UTC_TIMESTAMP()) WHERE decided_by IS NOT NULL;

-- One row per screenshot; the picture is a file on disk. `stored_name` is emptied when the picture
-- is deleted for age, and the fingerprints stay so a later copy is still noticed.
CREATE TABLE IF NOT EXISTS coding_shots (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  problem_id   INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  position     TINYINT UNSIGNED NOT NULL,
  stored_name  VARCHAR(80)  NULL,
  mime         VARCHAR(20)  NOT NULL,
  bytes        INT UNSIGNED NOT NULL,
  -- SHA-256 of the stored bytes, and of the student's own file before the browser shrank it.
  file_hash    CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  source_hash  CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  KEY ix_coding_shots_solve (problem_id, user_id),
  KEY ix_coding_shots_user (user_id),
  KEY ix_coding_shots_file (file_hash),
  KEY ix_coding_shots_source (source_hash),
  CONSTRAINT fk_coding_shot_problem FOREIGN KEY (problem_id) REFERENCES coding_problems (id) ON DELETE CASCADE,
  CONSTRAINT fk_coding_shot_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
