import { Download, FileSpreadsheet, FileText, FileType } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { useToast } from '../../components/ui.jsx';
import { FORMATS } from './report.js';

export function ReportButton({ attemptId, title, className = 'btn btn-soft btn-sm', text = 'Report', onError }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const download = async (format) => {
    setBusy(true);
    onError('');
    try {
      await FORMATS[format](await api(`/attempts/${attemptId}/report`));
      toast('Report downloaded');
    } catch (error) {
      onError(error.status === undefined ? 'The report could not be made. Try another format.' : error.message);
    }
    setBusy(false);
  };

  return (
    <RowMenu
      label={`Download report for ${title}`}
      className={className}
      disabled={busy}
      items={[
        { text: 'Excel (.xlsx)', icon: FileSpreadsheet, onSelect: () => download('xlsx') },
        { text: 'PDF', icon: FileText, onSelect: () => download('pdf') },
        { text: 'Word (.docx)', icon: FileType, onSelect: () => download('docx') },
      ]}
    >
      <Download aria-hidden="true" />{busy ? 'Preparing…' : text}
    </RowMenu>
  );
}
