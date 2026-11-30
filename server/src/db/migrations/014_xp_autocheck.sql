-- Test cases for a problem's auto-check, the code a student pasted and what the check found, and XP that
-- faculty give or take by hand (with the reason the student sees).
ALTER TABLE coding_problems ADD COLUMN tests JSON NULL;
ALTER TABLE coding_solves
  ADD COLUMN code TEXT NULL,
  ADD COLUMN check_result VARCHAR(10) NULL,
  ADD COLUMN check_note VARCHAR(200) NULL,
  ADD COLUMN check_detail TEXT NULL;

CREATE TABLE IF NOT EXISTS xp_grants (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id   INT UNSIGNED NOT NULL,
  xp        INT          NOT NULL,
  reason    VARCHAR(200) NOT NULL,
  given_by  INT UNSIGNED NULL,
  given_at  DATETIME     NOT NULL,
  KEY ix_xp_grants_user (user_id, given_at),
  CONSTRAINT fk_xp_grants_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_xp_grants_by FOREIGN KEY (given_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
