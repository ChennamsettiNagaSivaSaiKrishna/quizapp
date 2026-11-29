// Who a waiting screenshot is with. For a problem a team lead assigned, the lead of the student's team
// looks first; everything else, everything the lead has passed on, and all late work is with the faculty.

/** SQL condition on a `coding_solves s` row: it is waiting for a team lead. */
export const WITH_LEAD = `(s.status = 'waiting' AND s.late = 0 AND s.faculty_only = 0 AND s.lead_checked_at IS NULL AND EXISTS (
  SELECT 1 FROM coding_assignments wa
    JOIN users giver ON giver.id = wa.assigned_by AND giver.role = 'student'
    JOIN team_members wm ON wm.user_id = wa.user_id
    JOIN teams wt ON wt.id = wm.team_id AND wt.lead_id <> wa.user_id
    JOIN users lead_now ON lead_now.id = wt.lead_id AND lead_now.active = 1 AND lead_now.deleted_at IS NULL
   WHERE wa.problem_id = s.problem_id AND wa.user_id = s.user_id))`;
