-- A fingerprint of the pasted code (comments, spaces and name lines left out), so faculty see who sent the
-- same code for a problem.
ALTER TABLE coding_solves
  ADD COLUMN code_key CHAR(64) NULL,
  ADD KEY ix_coding_solves_code_key (problem_id, code_key);
