-- A screenshot for a problem a team lead assigned is looked at by the lead first, then faculty give the XP.
-- These say which lead passed it on, and when. Both are cleared when the student sends new pictures.
ALTER TABLE coding_solves
  ADD COLUMN lead_checked_by INT UNSIGNED NULL,
  ADD COLUMN lead_checked_at DATETIME NULL,
  ADD CONSTRAINT fk_coding_solve_checker FOREIGN KEY (lead_checked_by) REFERENCES users (id) ON DELETE SET NULL;
