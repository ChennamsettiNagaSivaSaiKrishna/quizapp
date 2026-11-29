export const FORMAT_ITEMS = [
  ['xlsx', 'Excel (.xlsx)'],
  ['pdf', 'PDF'],
  ['docx', 'Word (.docx)'],
];

export const ENDED = {
  submitted: 'Submitted',
  time: 'Time ran out',
  deadline: 'Quiz closed',
  closed: 'Closed by faculty',
  violations: '3 warnings',
};

export const MEDALS = ['gold', 'silver', 'bronze'];

export const percent = (value) => (value === null || value === undefined ? '–' : `${value}%`);

/** Splits columns into groups of at most `size`, so wide tables still fit a page. */
export const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
