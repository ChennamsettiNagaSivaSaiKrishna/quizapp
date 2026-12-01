// Lab marks as a file: one lab with every problem, or every lab so far added up.
import { fileName } from '../../lib/download.js';
import { toExcel, toPdf, toWord } from '../../lib/tables.js';

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
/** A problem's cell: marks, or what is still to happen. */
const cell = (value) => (value === undefined ? '' : value === 'sent' ? 'Not marked' : value === 'back' ? 'Sent back' : value);

export function rows(data, tillNow) {
  if (!tillNow) {
    const [lab] = data.labs;
    const head = ['Roll no', 'Student', 'Section', ...lab.problems.map((p, i) => `${i + 1}. ${p.title} (${p.marks})`), 'Extra work', `Total (${lab.max})`];
    const body = data.students.map((s) => {
      const mine = s.labs[lab.id];
      if (mine?.absent) return [s.regId, s.name, s.section ?? '', ...lab.problems.map(() => ''), '', 'Absent'];
      return [s.regId, s.name, s.section ?? '', ...lab.problems.map((p) => cell(mine?.marks[p.id])), mine?.extras ?? 0, mine?.total ?? 0];
    });
    return { title: lab.title, head, body };
  }
  const max = data.labs.reduce((sum, l) => sum + l.max, 0);
  const head = ['Roll no', 'Student', 'Section', ...data.labs.map((l) => `${l.title} (${l.max})`), `Total (${max})`, 'Labs absent'];
  const body = data.students.map((s) => {
    let total = 0;
    let absent = 0;
    const cells = data.labs.map((l) => {
      const mine = s.labs[l.id];
      if (mine === null) return '—';
      if (mine.absent) {
        absent += 1;
        return 'Absent';
      }
      total += mine.total;
      return mine.waiting ? `${mine.total} (${mine.waiting} not marked)` : mine.total;
    });
    return [s.regId, s.name, s.section ?? '', ...cells, total, absent];
  });
  return { title: 'Labs till now', head, body };
}

export function downloadLabReport(data, { year, section, tillNow }, format) {
  const { title, head, body } = rows(data, tillNow);
  const name = fileName(`${title} · Year ${year}${section ? ` · ${section}` : ''}`, format);
  if (format === 'xlsx') {
    return toExcel([{ name: 'Marks', rows: [head.map((v) => ({ v, s: 'head' })), ...body], widths: head.map((_, i) => (i === 1 ? 26 : i < 3 ? 12 : 14)), freeze: { rows: 1, cols: 2 } }], name);
  }
  return (format === 'pdf' ? toPdf : toWord)({
    title,
    facts: [
      ['Year', String(year)],
      ['Section', section ?? 'All sections'],
      ['Labs', data.labs.map((l) => `${l.title} (${day.format(new Date(l.opensAt))})`).join(', ')],
      ['Students', String(body.length)],
      ['Made', new Date().toLocaleString('en-IN')],
    ],
    tables: [{ heading: 'Marks', head: [head], body, weights: head.map((_, i) => (i === 1 ? 18 : 8)) }],
  }, name);
}
