// Sample teams for the preview, so Teams and My team have something to show.
// Local preview only. The three sample teams are made afresh on every start; teams you add stay.
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, dayOf } from '../server/src/modules/rewards/rules.js';
import { weekOf } from '../server/src/modules/teams/learning.rules.js';

// Offsets are days from today. Status: todo, doing, review or done.
const TEAMS = [
  {
    name: 'Team Orbit', project: 'Library seat booking', members: ['22CS045', '22CS101', '22CS104', '22CS105'], lead: '22CS045',
    milestones: [['Requirements and design', -9], ['Booking screens', 6], ['Admin view and reports', 18], ['Testing and demo', 25]],
    tasks: [
      // title, who, milestone, status, due, extra
      ['Use case list', '22CS045', 0, 'done', -11], ['Screen sketches', '22CS101', 0, 'done', -9], ['Database design', '22CS104', 0, 'done', -10],
      ['Project plan', '22CS045', 0, 'done', -12], ['Interview the librarian', '22CS105', 0, 'done', -13], ['Pick the tools', '22CS045', 0, 'done', -14],
      ['Booking form', '22CS105', 1, 'review', 4, { note: 'Form checks the time slot and shows the free seats.' }],
      ['Database tables', '22CS104', 1, 'review', 3, { note: 'Tables and sample rows are on the branch.' }],
      ['Draw the seat map', '22CS104', 1, 'doing', 2, { priority: 'high', blocked: 'No access to the seat plan file' }],
      ['Sign-in screen', '22CS101', 1, 'doing', 3],
      ['Seat details panel', '22CS045', 1, 'doing', 4],
      ['Cancel a booking', '22CS105', 1, 'todo', 5],
      ['Email reminder', '22CS101', 1, 'todo', -2],
      ['Admin list of bookings', '22CS104', 2, 'todo', 14],
    ],
  },
  {
    name: 'Team Kestrel', project: 'Canteen pre-order app', members: ['22CS112', '22CS106', '22CS107', '22CS108'], lead: '22CS112',
    milestones: [['Order screens', 10]],
    tasks: [
      ['Menu page', '22CS112', 0, 'done', -3], ['Cart', '22CS106', 0, 'done', -1], ['Payment note', '22CS107', 0, 'done', -2],
      ['Order history', '22CS108', 0, 'doing', 8],
    ],
  },
  { name: 'Team Banyan', project: 'Attendance from timetable', members: ['22CS111', '22CS109', '22CS110'], lead: '22CS111', milestones: [], tasks: [['Read the timetable file', '22CS109', null, 'todo', 7]] },
];

// A one-page PDF, written out by hand so the preview needs no other tool.
function samplePdf(text) {
  const stream = `BT /F1 18 Tf 60 780 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

// Topics: title, learners, due in days, links, and who has learnt it with what they wrote.
const TOPICS = [
  ['How JWT sign-in works', ['22CS101', '22CS104'], 3, ['https://jwt.io/introduction', 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Authentication'], { '22CS101': 'The server signs the token, so it can tell if anyone changed it.' }],
  ['SQL joins for bookings', ['22CS104'], 6, ['https://dev.mysql.com/doc/refman/8.0/en/join.html'], {}],
  ['Git branches and pull requests', ['22CS045', '22CS101', '22CS104', '22CS105'], -2, ['https://git-scm.com/book/en/v2/Git-Branching-Branches-in-a-Nutshell'], {
    '22CS045': 'Small pull requests are reviewed faster.', '22CS101': 'Pull before starting, to avoid conflicts.',
    '22CS104': 'A branch is only a pointer to a commit.', '22CS105': 'One branch per task, and a pull request before merging.',
  }],
];
// Weekly updates: who, days ago, done, next, blocked.
const UPDATES = {
  'Team Orbit': [
    ['22CS045', 0, 'Reviewed the booking form and planned next week.', 'Finish the seat details panel.', null],
    ['22CS105', 2, 'Sketched the screens and built the booking form.', 'Add cancelling a booking.', null],
    ['22CS104', 1, 'Made the database tables.', 'Draw the seat map.', 'Waiting for the seat plan file'],
    ['22CS101', 8, 'Finished the screen sketches.', 'Start the sign-in screen.', null],
  ],
  'Team Kestrel': [['22CS112', 0, 'Menu and cart work.', 'Order history.', null]],
  'Team Banyan': [['22CS111', 9, 'Collected last term\'s timetable.', 'Read it into a table.', null]],
};

export async function teamsDemo(db, timeZone, fileDir) {
  const [users] = await db.query('SELECT id, reg_id AS regId FROM users');
  const ids = new Map(users.map((user) => [user.regId, user.id]));
  const faculty = ids.get('EMP014');
  const today = dayOf(new Date(), timeZone);
  const ago = (days) => new Date(Date.now() - days * 86_400_000);

  mkdirSync(fileDir, { recursive: true });
  for (const team of TEAMS) {
    // Only the sample teams' own files are removed; files you add to your own teams stay.
    const [old] = await db.execute('SELECT r.stored_name AS name FROM team_resources r JOIN teams t ON t.id = r.team_id WHERE t.name = ? AND r.stored_name IS NOT NULL', [team.name]);
    for (const { name } of old) rmSync(join(fileDir, name), { force: true });
    await db.execute('DELETE FROM teams WHERE name = ?', [team.name]);
  }
  for (const team of TEAMS) {
    const members = team.members.map((regId) => ids.get(regId)).filter(Boolean);
    // Someone you have since put in a team of your own stays there.
    const [taken] = await db.query('SELECT user_id AS id FROM team_members WHERE user_id IN (?)', [members]);
    if (taken.length) continue;
    const [made] = await db.execute('INSERT INTO teams (name, project, lead_id, created_by) VALUES (?, ?, ?, ?)', [team.name, team.project, ids.get(team.lead), faculty]);
    for (const id of members) await db.execute('INSERT INTO team_members (user_id, team_id) VALUES (?, ?)', [id, made.insertId]);

    const milestones = [];
    for (const [title, due] of team.milestones) {
      const [row] = await db.execute('INSERT INTO team_milestones (team_id, title, due_on) VALUES (?, ?, ?)', [made.insertId, title, addDays(today, due)]);
      milestones.push(row.insertId);
    }
    for (const [title, who, milestone, status, due, extra = {}] of team.tasks) {
      const [row] = await db.execute(
        `INSERT INTO team_tasks (team_id, milestone_id, title, assignee_id, created_by, priority, due_on, status, blocked_reason, submit_note, sent_at, done_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [made.insertId, milestone === null ? null : milestones[milestone], title, ids.get(who), ids.get(team.lead), extra.priority ?? 'normal', addDays(today, due), status,
          extra.blocked ?? null, extra.note ?? null, status === 'review' ? ago(1) : null, status === 'done' ? ago(Math.max(1, -due)) : null],
      );
      if (extra.blocked) await db.execute("INSERT INTO team_comments (task_id, user_id, kind, body) VALUES (?, ?, 'blocked', ?)", [row.insertId, ids.get(who), extra.blocked]);
    }

    await db.execute('UPDATE teams SET created_at = ? WHERE id = ?', [ago(20), made.insertId]);
    for (const [who, back, done, next, blocked] of UPDATES[team.name] ?? []) {
      const posted = ago(back);
      await db.execute('INSERT INTO team_updates (team_id, user_id, week_start, done_text, next_text, blocked, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [made.insertId, ids.get(who), weekOf(dayOf(posted, timeZone)), done, next, blocked, posted]);
    }
    if (team.name === 'Team Orbit') await learning(db, made.insertId, ids, { today, faculty, fileDir, ago });
  }
}

async function learning(db, teamId, ids, { today, faculty, fileDir, ago }) {
  for (const [title, learners, due, links, notes] of TOPICS) {
    const [topic] = await db.execute('INSERT INTO team_topics (team_id, title, links, due_on, created_by) VALUES (?, ?, ?, ?, ?)',
      [teamId, title, JSON.stringify(links), addDays(today, due), ids.get('22CS045')]);
    for (const regId of learners) {
      await db.execute('INSERT INTO team_topic_learners (topic_id, user_id, learnt_at, note) VALUES (?, ?, ?, ?)',
        [topic.insertId, ids.get(regId), notes[regId] ? ago(3) : null, notes[regId] ?? null]);
    }
  }
  const link = (title, url, who) => db.execute("INSERT INTO team_resources (team_id, kind, title, url, added_by) VALUES (?, 'link', ?, ?, ?)", [teamId, title, url, who]);
  const file = async (title, fileName, data, who, pinned) => {
    const stored = `${teamId}-${Date.now()}-${randomBytes(6).toString('hex')}.${fileName.split('.').at(-1)}`;
    writeFileSync(join(fileDir, stored), data);
    await db.execute("INSERT INTO team_resources (team_id, kind, title, file_name, stored_name, bytes, pinned, added_by) VALUES (?, 'file', ?, ?, ?, ?, ?, ?)",
      [teamId, title, fileName, stored, data.length, pinned ? 1 : 0, who]);
  };
  await file('Meeting notes 20 Nov', 'meeting-notes.md', Buffer.from('# Meeting notes\n\n- Seat map first\n- Cancel a booking next\n'), ids.get('22CS105'), false);
  await link('Screen designs', 'https://www.figma.com/', ids.get('22CS101'));
  await link('Source code', 'https://github.com/', ids.get('22CS045'));
  await file('Project problem statement', 'problem-statement.pdf', samplePdf('Library seat booking: problem statement (sample)'), faculty, true);
}
