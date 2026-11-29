-- Coding practice: problems on other sites, who they are assigned to, and who solved them.
-- The app holds links and results only. It runs no code.

CREATE TABLE IF NOT EXISTS coding_problems (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  platform     VARCHAR(20)  NOT NULL,
  -- The same problem always gives the same key, e.g. cf:4-A.
  problem_key  VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title        VARCHAR(160) NOT NULL,
  url          VARCHAR(500) NOT NULL,
  created_by   INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_coding_problem (problem_key),
  CONSTRAINT fk_coding_problem_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coding_assignments (
  problem_id   INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  assigned_by  INT UNSIGNED NULL,
  -- How it was assigned: everyone, year:2, team:Name, chosen, lead or topic.
  via          VARCHAR(100) NOT NULL,
  due_on       DATE         NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (problem_id, user_id),
  KEY ix_coding_assignments_user (user_id),
  CONSTRAINT fk_coding_assignment_problem FOREIGN KEY (problem_id) REFERENCES coding_problems (id) ON DELETE CASCADE,
  CONSTRAINT fk_coding_assignment_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_coding_assignment_by FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coding_solves (
  problem_id   INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  status       ENUM('waiting','solved','rejected') NOT NULL,
  proof_url    VARCHAR(500) NULL,
  note         VARCHAR(500) NULL,
  reason       VARCHAR(300) NULL,
  sent_at      DATETIME     NULL,
  solved_at    DATETIME     NULL,
  decided_by   INT UNSIGNED NULL,
  PRIMARY KEY (problem_id, user_id),
  KEY ix_coding_solves_user (user_id),
  CONSTRAINT fk_coding_solve_problem FOREIGN KEY (problem_id) REFERENCES coding_problems (id) ON DELETE CASCADE,
  CONSTRAINT fk_coding_solve_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_coding_solve_by FOREIGN KEY (decided_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- XP is given once for a problem, even if the problem is removed and added again.
CREATE TABLE IF NOT EXISTS coding_awards (
  user_id      INT UNSIGNED NOT NULL,
  problem_key  VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  xp           SMALLINT UNSIGNED NOT NULL,
  awarded_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, problem_key),
  CONSTRAINT fk_coding_award_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A student's name on Codeforces. `verified_handle` is set once they have shown it is theirs,
-- and only one student can hold a name.
CREATE TABLE IF NOT EXISTS coding_handles (
  user_id          INT UNSIGNED NOT NULL PRIMARY KEY,
  handle           VARCHAR(30)  NOT NULL,
  verified_handle  VARCHAR(30)  NULL,
  challenge_key    VARCHAR(20)  NULL,
  challenge_at     DATETIME     NULL,
  checked_at       DATETIME     NULL,
  UNIQUE KEY uq_coding_handle (verified_handle),
  CONSTRAINT fk_coding_handle_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Coding problems picked as part of a team topic.
CREATE TABLE IF NOT EXISTS team_topic_problems (
  topic_id    INT UNSIGNED NOT NULL,
  problem_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (topic_id, problem_id),
  CONSTRAINT fk_topic_problem_topic FOREIGN KEY (topic_id) REFERENCES team_topics (id) ON DELETE CASCADE,
  CONSTRAINT fk_topic_problem_problem FOREIGN KEY (problem_id) REFERENCES coding_problems (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
