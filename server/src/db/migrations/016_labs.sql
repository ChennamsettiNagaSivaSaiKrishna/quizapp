-- Labs: a timed session for one year (or some of its sections) with problems. Students send screenshots
-- for each problem and any extra work; faculty give marks later. Uploads are refused outside the time.
CREATE TABLE IF NOT EXISTS labs (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(160) NOT NULL,
  year        TINYINT UNSIGNED NOT NULL,
  opens_at    DATETIME     NOT NULL,
  closes_at   DATETIME     NOT NULL,
  extra_ok    TINYINT(1)   NOT NULL DEFAULT 1,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_labs_opens (opens_at),
  CONSTRAINT fk_labs_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- No rows: the whole year.
CREATE TABLE IF NOT EXISTS lab_sections (
  lab_id      INT UNSIGNED NOT NULL,
  section_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (lab_id, section_id),
  CONSTRAINT fk_lab_sections_lab FOREIGN KEY (lab_id) REFERENCES labs (id) ON DELETE CASCADE,
  CONSTRAINT fk_lab_sections_section FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lab_problems (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lab_id       INT UNSIGNED NOT NULL,
  position     SMALLINT UNSIGNED NOT NULL,
  title        VARCHAR(160) NOT NULL,
  description  TEXT NULL,
  marks        SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  KEY ix_lab_problems_lab (lab_id, position),
  CONSTRAINT fk_lab_problems_lab FOREIGN KEY (lab_id) REFERENCES labs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- More time for some students only.
CREATE TABLE IF NOT EXISTS lab_extensions (
  lab_id     INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  closes_at  DATETIME NOT NULL,
  PRIMARY KEY (lab_id, user_id),
  CONSTRAINT fk_lab_extensions_lab FOREIGN KEY (lab_id) REFERENCES labs (id) ON DELETE CASCADE,
  CONSTRAINT fk_lab_extensions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What a student sent: one row per problem (sent again replaces it), or any number of extra pieces
-- (problem_id NULL). Marks are given by faculty, during or after the lab.
CREATE TABLE IF NOT EXISTS lab_works (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lab_id      INT UNSIGNED NOT NULL,
  problem_id  INT UNSIGNED NULL,
  user_id     INT UNSIGNED NOT NULL,
  note        VARCHAR(300) NULL,
  sent_at     DATETIME NOT NULL,
  status      ENUM('sent','checked','back') NOT NULL DEFAULT 'sent',
  marks       SMALLINT UNSIGNED NULL,
  reason      VARCHAR(300) NULL,
  checked_by  INT UNSIGNED NULL,
  checked_at  DATETIME NULL,
  UNIQUE KEY ux_lab_works_problem (problem_id, user_id),
  KEY ix_lab_works_lab (lab_id, user_id),
  CONSTRAINT fk_lab_works_lab FOREIGN KEY (lab_id) REFERENCES labs (id) ON DELETE CASCADE,
  CONSTRAINT fk_lab_works_problem FOREIGN KEY (problem_id) REFERENCES lab_problems (id) ON DELETE CASCADE,
  CONSTRAINT fk_lab_works_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_lab_works_by FOREIGN KEY (checked_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per screenshot; the picture is a file under files/lab.
CREATE TABLE IF NOT EXISTS lab_shots (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  work_id      INT UNSIGNED NOT NULL,
  position     TINYINT UNSIGNED NOT NULL,
  stored_name  VARCHAR(80) NOT NULL,
  mime         VARCHAR(20) NOT NULL,
  bytes        INT UNSIGNED NOT NULL,
  KEY ix_lab_shots_work (work_id),
  CONSTRAINT fk_lab_shots_work FOREIGN KEY (work_id) REFERENCES lab_works (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
