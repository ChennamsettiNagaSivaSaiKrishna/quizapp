-- "Upcoming" quizzes need a time they open. Optional: without it a quiz opens when published.
ALTER TABLE tests ADD COLUMN opens_at DATETIME NULL AFTER min_submit_sec;
