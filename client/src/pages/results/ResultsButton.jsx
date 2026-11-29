import { ChevronDown, Download, FileSpreadsheet, FileText, FileType } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { useToast } from '../../components/ui.jsx';
import { FORMAT_ITEMS } from './format.js';
import { downloadResults } from './resultsFile.js';

export const FORMAT_ICONS = { xlsx: FileSpreadsheet, pdf: FileText, docx: FileType };

export const formatItems = (download) => FORMAT_ITEMS.map(([format, text]) => ({ text, icon: FORMAT_ICONS[format], onSelect: () => download(format) }));

/** Excel on the button, PDF and Word in the drop-down beside it. */
export function ResultsButton({ quiz, onError }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const download = async (format) => {
    setBusy(true);
    onError('');
    try {
      await downloadResults(await api(`/quizzes/${quiz.id}/results`), format);
      toast('Results downloaded');
    } catch (error) {
      onError(`${quiz.title}: ${error.status === undefined ? 'the file could not be made. Try another format.' : error.message}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setBusy(false);
  };

  return (
    <span className="split">
      <button type="button" className="btn btn-soft btn-sm" onClick={() => download('xlsx')} disabled={busy} aria-label={`Results for ${quiz.title} in Excel`}>
        <Download aria-hidden="true" />{busy ? 'Preparing…' : 'Results'}
      </button>
      <RowMenu label={`Choose a results format for ${quiz.title}`} className="btn btn-soft btn-sm" disabled={busy} items={formatItems(download)}>
        <ChevronDown aria-hidden="true" />
      </RowMenu>
    </span>
  );
}
