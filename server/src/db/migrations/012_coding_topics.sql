-- Coding problems can be kept under a topic, such as "If statement".
-- Removing a topic keeps its problems.
CREATE TABLE IF NOT EXISTS coding_topics (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80)  NOT NULL,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_coding_topics_name (name),
  CONSTRAINT fk_coding_topics_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE coding_problems
  ADD COLUMN topic_id INT UNSIGNED NULL,
  ADD KEY ix_coding_problems_topic (topic_id),
  ADD CONSTRAINT fk_coding_problem_topic FOREIGN KEY (topic_id) REFERENCES coding_topics (id) ON DELETE SET NULL;
