-- Topics a team learns, its shared links and files, and each member's weekly update.

CREATE TABLE IF NOT EXISTS team_topics (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  team_id     INT UNSIGNED NOT NULL,
  title       VARCHAR(160)  NOT NULL,
  details     VARCHAR(2000) NULL,
  links       JSON          NULL,
  due_on      DATE          NULL,
  created_by  INT UNSIGNED  NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_team_topics_team (team_id),
  CONSTRAINT fk_team_topics_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_topics_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_topic_learners (
  topic_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  learnt_at   DATETIME      NULL,
  note        VARCHAR(1000) NULL,
  PRIMARY KEY (topic_id, user_id),
  KEY ix_team_learners_user (user_id),
  CONSTRAINT fk_team_learners_topic FOREIGN KEY (topic_id) REFERENCES team_topics (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_learners_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A link, or a file kept on the server's disk under `stored_name`.
CREATE TABLE IF NOT EXISTS team_resources (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  team_id      INT UNSIGNED NOT NULL,
  kind         ENUM('link','file') NOT NULL,
  title        VARCHAR(160) NOT NULL,
  url          VARCHAR(500) NULL,
  file_name    VARCHAR(160) NULL,
  stored_name  VARCHAR(80)  NULL,
  bytes        INT UNSIGNED NOT NULL DEFAULT 0,
  pinned       TINYINT(1)   NOT NULL DEFAULT 0,
  added_by     INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_team_resources_team (team_id),
  CONSTRAINT fk_team_resources_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_resources_by FOREIGN KEY (added_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One update per member per week; posting again replaces it.
CREATE TABLE IF NOT EXISTS team_updates (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  team_id     INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  week_start  DATE          NOT NULL,
  done_text   VARCHAR(1000) NOT NULL,
  next_text   VARCHAR(1000) NOT NULL,
  blocked     VARCHAR(300)  NULL,
  posted_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_team_updates_week (team_id, user_id, week_start),
  CONSTRAINT fk_team_updates_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_updates_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
