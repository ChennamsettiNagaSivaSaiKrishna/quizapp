-- A quiz for a year may be limited to some of its sections.

-- by_section stays 1 even if those sections are later removed, so such a quiz never opens wider by itself.
ALTER TABLE tests ADD COLUMN by_section TINYINT(1) NOT NULL DEFAULT 0 AFTER target_year;

CREATE TABLE IF NOT EXISTS test_sections (
  test_id     INT UNSIGNED NOT NULL,
  section_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (test_id, section_id),
  KEY ix_test_sections_section (section_id),
  CONSTRAINT fk_test_sections_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
  CONSTRAINT fk_test_sections_section FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
