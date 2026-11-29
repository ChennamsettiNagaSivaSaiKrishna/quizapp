-- Sections under years. A student is in at most one section, and a team belongs to one.

-- Only years that run in semesters need a row; term is 1 or 2, the half of the year now running.
CREATE TABLE IF NOT EXISTS class_years (
  year  TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  term  TINYINT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sections (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  year        TINYINT UNSIGNED NOT NULL,
  name        VARCHAR(20)  NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sections_year_name (year, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE users
  ADD COLUMN section_id INT UNSIGNED NULL AFTER year,
  ADD KEY ix_users_section (section_id),
  ADD CONSTRAINT fk_users_section FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE SET NULL;

ALTER TABLE teams
  ADD COLUMN section_id INT UNSIGNED NULL AFTER project,
  ADD KEY ix_teams_section (section_id),
  ADD CONSTRAINT fk_teams_section FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE SET NULL;
