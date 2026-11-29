-- The screenshot lists and the clean-up look solves up by their state; without this they read every row.
ALTER TABLE coding_solves ADD KEY ix_coding_solves_status (status, decided_at);
