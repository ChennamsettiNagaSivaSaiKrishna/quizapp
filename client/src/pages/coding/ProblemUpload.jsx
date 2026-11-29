// Coding problems from a file.
import { RowUpload } from '../../components/RowUpload.jsx';
import { downloadProblemTemplate, readProblemFile } from '../people/sheetFile.js';

const send = ({ row, url, title, description }) => ({ row, url, title, description });

const describe = (row, good) => ({
  name: good?.title || row.title || row.url || 'No title',
  detail: good ? `${good.site} · ${good.auto ? 'checked automatically' : 'screenshot'}, 15 XP` : row.url || row.description.slice(0, 80),
});

export function ProblemUpload({ onClose, onAdded }) {
  return (
    <RowUpload
      title="Upload problems"
      noun="problem"
      columns="Link, Title, Description"
      help="A row with a link needs nothing else. A row without one is your own problem and needs a title and a description. Up to 200 rows."
      footnote="To correct a row, change it in your file and upload again. Rows already added are not added twice."
      added="Assign them from your list."
      inputId="problem-file"
      read={readProblemFile}
      template={downloadProblemTemplate}
      url="/coding/problems/upload"
      send={send}
      describe={describe}
      onClose={onClose}
      onAdded={onAdded}
    />
  );
}
