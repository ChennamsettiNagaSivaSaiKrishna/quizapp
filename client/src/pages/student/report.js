// The student's report as an Excel, PDF or Word file, made in the browser.
// Each library is loaded only when that format is asked for.
import { duration } from './format.js';

const fileName = (data, ext) => `${data.result.quiz.title} - ${data.student.regId}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 120) + `.${ext}`;

function facts({ result, student }) {
  return [
    ['Quiz', result.quiz.title],
    ['Subject', result.quiz.subject || ''],
    ['Student', student.name],
    ['ID', student.regId],
    ['Score', `${result.score} of ${result.total} (${result.percent}%)`],
    ['Submitted', new Date(result.submittedAt).toLocaleString('en-IN')],
    ['Time taken', duration(result.timeTakenSec)],
  ];
}

function sections({ items }) {
  const missed = items.filter((item) => !item.correct);
  const right = items.filter((item) => item.correct);
  return [
    [`Questions you missed (${missed.length})`, missed],
    [`Questions you got right (${right.length})`, right],
  ].filter(([, list]) => list.length);
}

const answerText = (item) => item.yourAnswer ?? 'Not answered';

function save(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

async function excel(data) {
  const XLSX = await import('xlsx');
  const rows = [...facts(data), []];
  for (const [heading, list] of sections(data)) {
    rows.push([heading], ['No.', 'Question', 'Your answer', 'Right answer', 'Explanation']);
    for (const item of list) rows.push([item.number, item.question, answerText(item), item.rightAnswer, item.explanation || '']);
    rows.push([]);
  }
  // Every value is stored as text or a number, so nothing is read as a formula.
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [{ wch: 12 }, { wch: 60 }, { wch: 28 }, { wch: 28 }, { wch: 50 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Report');
  XLSX.writeFile(book, fileName(data, 'xlsx'));
}

// The PDF's built-in fonts hold Latin letters only, so common maths signs are spelled out.
const SPELLED = {
  '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~=', '−': '-', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"',
  '…': '...', '•': '*', 'π': 'pi', 'θ': 'theta', 'λ': 'lambda', 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'Δ': 'Delta', 'Σ': 'sum', 'Ω': 'Omega', 'μ': 'u',
  '√': 'sqrt', '∞': 'infinity', '∈': ' in ', '∪': ' U ', '∩': ' n ', '₀': '_0', '₁': '_1', '₂': '_2', '₃': '_3', 'ⁿ': '^n', '⁴': '^4', '₹': 'Rs ',
};
const latin = (text) => String(text ?? '').replace(/[^\u0000-ÿ]/g, (ch) => SPELLED[ch] ?? '?');

async function pdf(data) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 40;
  doc.setFont('helvetica', 'bold').setFontSize(16);
  const title = doc.splitTextToSize(latin(data.result.quiz.title), doc.internal.pageSize.getWidth() - margin * 2);
  doc.text(title, margin, 50);
  autoTable(doc, {
    startY: 50 + title.length * 18,
    margin,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 90 } },
    body: facts(data).slice(1).map((row) => row.map(latin)),
  });
  for (const [heading, list] of sections(data)) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      margin,
      styles: { fontSize: 9, cellPadding: 5, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: [60, 52, 100] },
      columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 220 }, 2: { cellWidth: 100 }, 3: { cellWidth: 'auto' } },
      head: [[{ content: heading, colSpan: 4 }], ['No.', 'Question and explanation', 'Your answer', 'Right answer']],
      body: list.map((item) => [item.number, latin(item.explanation ? `${item.question}\n\nExplanation: ${item.explanation}` : item.question), latin(answerText(item)), latin(item.rightAnswer)]),
    });
  }
  save(doc.output('blob'), fileName(data, 'pdf'));
}

const xml = (text) =>
  String(text ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .toWellFormed()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function paragraph(text, { bold = false, size = 22, color = '', space = 60 } = {}) {
  const props = `${bold ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${size}"/>`;
  const lines = String(text).split('\n').map((line) => `<w:t xml:space="preserve">${xml(line)}</w:t>`).join('<w:br/>');
  return `<w:p><w:pPr><w:spacing w:after="${space}"/></w:pPr><w:r><w:rPr>${props}</w:rPr>${lines}</w:r></w:p>`;
}

async function word(data) {
  const { strToU8, zipSync } = await import('fflate');
  const body = [paragraph(data.result.quiz.title, { bold: true, size: 32, space: 160 })];
  for (const [label, value] of facts(data).slice(1)) body.push(paragraph(`${label}: ${value}`));
  for (const [heading, list] of sections(data)) {
    body.push(paragraph(heading, { bold: true, size: 26, space: 120 }));
    for (const item of list) {
      body.push(paragraph(`${item.number}. ${item.question}`, { bold: true }));
      body.push(paragraph(`Your answer: ${answerText(item)}`, { color: item.correct ? '1B6B40' : 'A32D33' }));
      if (!item.correct) body.push(paragraph(`Right answer: ${item.rightAnswer}`, { color: '1B6B40' }));
      if (item.explanation) body.push(paragraph(item.explanation, { color: '666666', size: 20 }));
      body.push(paragraph(''));
    }
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`,
  };
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
  save(new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), fileName(data, 'docx'));
}

export const FORMATS = { xlsx: excel, pdf, docx: word };
