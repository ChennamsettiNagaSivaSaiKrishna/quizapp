-- Full schema (section 10). Every statement is safe to run again.
-- All times are stored in UTC.

CREATE TABLE IF NOT EXISTS departments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  code        VARCHAR(16)  NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_departments_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subjects (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  code          VARCHAR(24)  NULL,
  department_id INT UNSIGNED NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_subjects_name (name),
  CONSTRAINT fk_subjects_department FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  reg_id               VARCHAR(24)  NOT NULL,
  role                 ENUM('faculty','student') NOT NULL,
  name                 VARCHAR(120) NOT NULL,
  year                 TINYINT UNSIGNED NULL,
  department_id        INT UNSIGNED NULL,
  password_hash        VARCHAR(255) NOT NULL,
  must_change_password TINYINT(1)   NOT NULL DEFAULT 1,
  active               TINYINT(1)   NOT NULL DEFAULT 1,
  deleted_at           DATETIME     NULL,
  last_login_at        DATETIME     NULL,
  created_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_reg_id (reg_id),
  KEY ix_users_role (role, deleted_at, department_id, year),
  KEY ix_users_name (name),
  CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id    INT UNSIGNED NOT NULL PRIMARY KEY,
  email      VARCHAR(190) NULL,
  phone      VARCHAR(24)  NULL,
  avatar     JSON         NULL,
  anonymous  TINYINT(1)   NOT NULL DEFAULT 0,
  CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A token is valid only while its version matches this row (no row = version 0).
CREATE TABLE IF NOT EXISTS user_revocations (
  user_id       INT UNSIGNED NOT NULL PRIMARY KEY,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  revoked_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_revocations_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tests (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title                 VARCHAR(200) NOT NULL,
  subject_id            INT UNSIGNED NULL,
  status                ENUM('draft','live','upcoming','completed') NOT NULL DEFAULT 'draft',
  duration_sec          INT UNSIGNED NOT NULL,
  min_submit_sec        INT UNSIGNED NOT NULL DEFAULT 0,
  closes_at             DATETIME     NULL,
  visibility            ENUM('all','selected') NOT NULL DEFAULT 'all',
  target_department_id  INT UNSIGNED NULL,
  target_year           TINYINT UNSIGNED NULL,
  max_attempts          TINYINT UNSIGNED NOT NULL DEFAULT 1,
  questions_per_student SMALLINT UNSIGNED NULL,
  shuffle_questions     TINYINT(1)   NOT NULL DEFAULT 1,
  shuffle_options       TINYINT(1)   NOT NULL DEFAULT 0,
  allow_report          TINYINT(1)   NOT NULL DEFAULT 0,
  show_leaderboard      TINYINT(1)   NOT NULL DEFAULT 0,
  proctored             ENUM('off','warnings','full') NOT NULL DEFAULT 'off',
  proctor_custom        JSON         NULL,
  question_types        JSON         NOT NULL,
  created_by            INT UNSIGNED NULL,
  created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at            DATETIME     NULL,
  KEY ix_tests_list (deleted_at, status, closes_at),
  KEY ix_tests_creator (created_by, deleted_at),
  KEY ix_tests_subject (subject_id),
  CONSTRAINT fk_tests_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE SET NULL,
  CONSTRAINT fk_tests_department FOREIGN KEY (target_department_id) REFERENCES departments (id) ON DELETE SET NULL,
  CONSTRAINT fk_tests_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS questions (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  test_id     INT UNSIGNED NOT NULL,
  position    SMALLINT UNSIGNED NOT NULL,
  body        TEXT         NOT NULL,
  options     JSON         NULL,
  answer_idx  TINYINT UNSIGNED NULL,
  kind        ENUM('mcq','tf','typed') NOT NULL DEFAULT 'mcq',
  accepted    JSON         NULL,
  match_case  TINYINT(1)   NOT NULL DEFAULT 0,
  explanation TEXT         NULL,
  KEY ix_questions_test (test_id, position),
  CONSTRAINT fk_questions_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_audience (
  test_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (test_id, user_id),
  KEY ix_audience_user (user_id),
  CONSTRAINT fk_audience_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
  CONSTRAINT fk_audience_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_attempt_grants (
  test_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  extra      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  granted_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (test_id, user_id),
  KEY ix_grants_user (user_id),
  CONSTRAINT fk_grants_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
  CONSTRAINT fk_grants_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_grants_by FOREIGN KEY (granted_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_attempts (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  test_id      INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  attempt_no   TINYINT UNSIGNED NOT NULL,
  paper        JSON         NOT NULL,
  state        JSON         NULL,
  started_at   DATETIME(3)  NOT NULL,
  last_seen_at DATETIME(3)  NOT NULL,
  submitted_at DATETIME(3)  NULL,
  reason       VARCHAR(24)  NULL,
  violations   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  cam_ok       TINYINT(1)   NULL,
  score        SMALLINT UNSIGNED NULL,
  total        SMALLINT UNSIGNED NULL,
  counted      TINYINT(1)   NOT NULL DEFAULT 0,
  UNIQUE KEY uq_attempts (test_id, user_id, attempt_no),
  KEY ix_attempts_user (user_id, submitted_at),
  KEY ix_attempts_submitted (test_id, submitted_at),
  KEY ix_attempts_seen (test_id, last_seen_at),
  CONSTRAINT fk_attempts_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
  CONSTRAINT fk_attempts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS proctor_events (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  attempt_id INT UNSIGNED NOT NULL,
  type       VARCHAR(32)  NOT NULL,
  detail     JSON         NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_events_attempt (attempt_id, created_at),
  CONSTRAINT fk_events_attempt FOREIGN KEY (attempt_id) REFERENCES test_attempts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS proctor_captures (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  attempt_id INT UNSIGNED NOT NULL,
  file_name  VARCHAR(255) NOT NULL,
  bytes      INT UNSIGNED NOT NULL,
  reason     VARCHAR(32)  NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_captures_attempt (attempt_id),
  KEY ix_captures_created (created_at),
  CONSTRAINT fk_captures_attempt FOREIGN KEY (attempt_id) REFERENCES test_attempts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_xp (
  user_id    INT UNSIGNED NOT NULL PRIMARY KEY,
  xp         INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_xp (xp),
  CONSTRAINT fk_xp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_days (
  user_id INT UNSIGNED NOT NULL,
  day     DATE         NOT NULL,
  hits    SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, day),
  CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_badges (
  user_id   INT UNSIGNED NOT NULL,
  badge     VARCHAR(32)  NOT NULL,
  tier      TINYINT UNSIGNED NOT NULL DEFAULT 1,
  shown     TINYINT(1)   NOT NULL DEFAULT 0,
  earned_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, badge),
  CONSTRAINT fk_badges_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  name       VARCHAR(64) NOT NULL PRIMARY KEY,
  value      JSON        NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
