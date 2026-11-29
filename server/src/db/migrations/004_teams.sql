-- Project teams: members, a lead, milestones, tasks and what was said on them.

CREATE TABLE IF NOT EXISTS teams (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80)  NOT NULL,
  project     VARCHAR(200) NOT NULL DEFAULT '',
  lead_id     INT UNSIGNED NULL,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_teams_name (name),
  CONSTRAINT fk_teams_lead FOREIGN KEY (lead_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_teams_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One team per student: the student is the key.
CREATE TABLE IF NOT EXISTS team_members (
  user_id  INT UNSIGNED NOT NULL PRIMARY KEY,
  team_id  INT UNSIGNED NOT NULL,
  KEY ix_team_members_team (team_id),
  CONSTRAINT fk_team_members_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_members_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_milestones (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  team_id     INT UNSIGNED NOT NULL,
  title       VARCHAR(120) NOT NULL,
  due_on      DATE         NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_team_milestones_team (team_id),
  CONSTRAINT fk_team_milestones_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_tasks (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  team_id         INT UNSIGNED NOT NULL,
  milestone_id    INT UNSIGNED NULL,
  title           VARCHAR(160)  NOT NULL,
  details         VARCHAR(2000) NULL,
  assignee_id     INT UNSIGNED NULL,
  created_by      INT UNSIGNED NULL,
  priority        ENUM('low','normal','high') NOT NULL DEFAULT 'normal',
  due_on          DATE          NULL,
  status          ENUM('todo','doing','review','done') NOT NULL DEFAULT 'todo',
  blocked_reason  VARCHAR(300)  NULL,
  submit_note     VARCHAR(1000) NULL,
  sent_at         DATETIME      NULL,
  done_at         DATETIME      NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_team_tasks_team (team_id, status),
  KEY ix_team_tasks_assignee (assignee_id),
  CONSTRAINT fk_team_tasks_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_tasks_milestone FOREIGN KEY (milestone_id) REFERENCES team_milestones (id) ON DELETE SET NULL,
  CONSTRAINT fk_team_tasks_assignee FOREIGN KEY (assignee_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_team_tasks_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_comments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  task_id     INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NULL,
  kind        ENUM('comment','back','blocked') NOT NULL DEFAULT 'comment',
  body        VARCHAR(1000) NOT NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_team_comments_task (task_id),
  CONSTRAINT fk_team_comments_task FOREIGN KEY (task_id) REFERENCES team_tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_team_comments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
