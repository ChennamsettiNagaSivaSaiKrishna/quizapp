// Faculty: team tasks from a file, for several teams or the one it was opened from.
// Only faculty screens show this, and the server takes it from faculty only.
import { RowUpload } from '../../components/RowUpload.jsx';
import { downloadTaskTemplate, readTaskFile } from '../people/sheetFile.js';
import { shortDay } from './parts.jsx';

const send = ({ row, team, title, regId, due, priority, details, milestone }) => ({ row, team, title, regId, due, priority, details, milestone });

const describe = (row, good) => ({
  name: good?.title || row.title || 'No task name',
  detail: good
    ? [good.team, good.assignee ?? 'no one yet', good.due ? `due ${shortDay(good.due)}` : '', good.priority === 'normal' ? '' : `${good.priority} priority`].filter(Boolean).join(' · ')
    : [row.team, row.regId, row.due].filter(Boolean).join(' · '),
});

/** `team` ({ id, name }) is set when opened from a team. */
export function TaskUpload({ team = null, onClose, onAdded }) {
  return (
    <RowUpload
      title={team ? `Upload tasks for ${team.name}` : 'Upload tasks'}
      noun="task"
      columns="Team, Task, Roll no, Due, Priority, Details, Milestone"
      help={`${team ? `Leave Team empty for ${team.name}.` : 'Team and Task are needed.'} Roll no is the member who gets it. Due is like 2030-12-05 or 05/12/2030 (day first). Priority is low, normal or high. A milestone must already be in the team. Up to 500 rows.`}
      footnote="To correct a row, change it in your file and upload again. Tasks already there are not added twice."
      added=""
      inputId="task-file"
      read={(file) => readTaskFile(file, { needTeam: !team })}
      template={() => downloadTaskTemplate(team?.name)}
      url="/teams/tasks/upload"
      extra={team ? { teamId: team.id } : undefined}
      send={send}
      describe={describe}
      onClose={onClose}
      onAdded={onAdded}
    />
  );
}
