// Coloured tables as Excel, PDF or Word, made in the browser.
// A cell is a text, a number, or { v, s } where s is one of the styles below.
import { latin, officeBlob, save, xml } from './download.js';

const FILL = { head: 'E7E5EE', section: 'E7E5EE', key: 'E3DEFB', right: 'C6E9D3', wrong: 'F5C6C8', skipped: 'DADAE0' };
const BOLD = new Set(['head', 'section', 'key']);
const LINE = 'C9C5D3';

const valueOf = (cell) => (cell !== null && typeof cell === 'object' ? cell.v : cell) ?? '';
const styleOf = (cell, fallback) => (cell !== null && typeof cell === 'object' && cell.s) || fallback;

/* ---------- Excel ---------- */
// Written by hand because the spreadsheet library we use for uploads cannot colour cells.
const STYLE_NAMES = ['plain', ...Object.keys(FILL)];
const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const OFFICE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

function column(index) {
  let name = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function stylesXml() {
  const fills = Object.values(FILL).map((rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`);
  const edge = (side) => `<${side} style="thin"><color rgb="FF${LINE}"/></${side}>`;
  const xfs = STYLE_NAMES.map((name, i) =>
    `<xf numFmtId="0" fontId="${BOLD.has(name) ? 1 : 0}" fillId="${i ? i + 1 : 0}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>`);
  return `<styleSheet ${SHEET_NS}>`
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>'
    + `<fills count="${fills.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join('')}</fills>`
    + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(edge).join('')}<diagonal/></border></borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

function sheetXml({ rows, widths = [], freeze }) {
  const data = rows.map((row, r) => {
    const cells = row.map((cell, c) => {
      const value = valueOf(cell);
      const style = STYLE_NAMES.indexOf(styleOf(cell, 'plain'));
      const at = `r="${column(c)}${r + 1}" s="${style}"`;
      if (typeof value === 'number' && Number.isFinite(value)) return `<c ${at}><v>${value}</v></c>`;
      if (value === '') return `<c ${at}/>`;
      // Inline text is never read as a formula, whatever it begins with.
      return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(String(value).slice(0, 32_000))}</t></is></c>`;
    });
    return `<row r="${r + 1}">${cells.join('')}</row>`;
  });
  let view = '<sheetView workbookViewId="0"/>';
  if (freeze) {
    const { rows: top = 0, cols = 0 } = freeze;
    const pane = top && cols ? 'bottomRight' : top ? 'bottomLeft' : 'topRight';
    view = `<sheetView workbookViewId="0"><pane${cols ? ` xSplit="${cols}"` : ''}${top ? ` ySplit="${top}"` : ''} topLeftCell="${column(cols)}${top + 1}" activePane="${pane}" state="frozen"/></sheetView>`;
  }
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  return `<worksheet ${SHEET_NS}><sheetViews>${view}</sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${data.join('')}</sheetData></worksheet>`;
}

/** `sheets` is [{ name, rows, widths, freeze: { rows, cols } }]. */
export async function toExcel(sheets, name) {
  const part = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const parts = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${part}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${part}.styles+xml"/>`
      + `${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${part}.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook ${SHEET_NS} xmlns:r="${OFFICE_REL}"><sheets>${sheets.map((sheet, i) => `<sheet name="${xml(sheet.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG_REL}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${OFFICE_REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(),
  };
  sheets.forEach((sheet, i) => {
    parts[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet);
  });
  save(await officeBlob(parts, `${part}.sheet`), name);
}

/* ---------- PDF ---------- */
const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));

const pdfCell = (cell, fallback) => {
  const style = styleOf(cell, fallback);
  const styles = {};
  if (FILL[style]) styles.fillColor = rgb(FILL[style]);
  if (BOLD.has(style)) styles.fontStyle = 'bold';
  return { content: latin(valueOf(cell)), styles };
};

/**
 * `doc` is { title, facts: [[label, value]], tables: [{ heading, head, body, weights }] }.
 * Head rows repeat on every page, so an answer key placed there stays in view.
 */
export async function toPdf(doc, name) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape', compress: true });
  const margin = 32;
  const width = pdf.internal.pageSize.getWidth() - margin * 2;
  pdf.setFont('helvetica', 'bold').setFontSize(15);
  const title = pdf.splitTextToSize(latin(doc.title), width);
  pdf.text(title, margin, 40);
  let at = 40 + title.length * 16;
  if (doc.facts?.length) {
    autoTable(pdf, {
      startY: at, margin, theme: 'plain',
      styles: { fontSize: 9, cellPadding: 1.5 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 90 } },
      body: doc.facts.map((row) => row.map(latin)),
    });
    at = pdf.lastAutoTable.finalY;
  }
  for (const table of doc.tables) {
    const total = table.weights.reduce((a, b) => a + b, 0);
    autoTable(pdf, {
      startY: at + 16,
      margin,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 3, overflow: 'linebreak', valign: 'top', lineColor: rgb(LINE), lineWidth: 0.5, textColor: 25 },
      headStyles: { fillColor: rgb(FILL.head), textColor: 25 },
      columnStyles: Object.fromEntries(table.weights.map((w, i) => [i, { cellWidth: (width * w) / total }])),
      head: [
        [{ content: latin(table.heading), colSpan: table.weights.length, styles: { fillColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10, lineWidth: 0 } }],
        ...table.head.map((row) => row.map((cell) => pdfCell(cell, 'head'))),
      ],
      body: table.body.map((row) => row.map((cell) => pdfCell(cell, 'plain'))),
    });
    at = pdf.lastAutoTable.finalY;
  }
  save(pdf.output('blob'), name);
}

/* ---------- Word ---------- */
const WIDE = 15_398; // A4 landscape inside 1.27 cm margins, in twentieths of a point

const run = (text, { bold = false, size = 22 } = {}) =>
  `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
const para = (text, options = {}, space = 60) => `<w:p><w:pPr><w:spacing w:after="${space}"/></w:pPr>${run(text, options)}</w:p>`;

function wordTable({ head, body, weights }) {
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => Math.floor((WIDE * w) / total));
  const row = (cells, fallback, repeat) => {
    const tcs = cells.map((cell, i) => {
      const style = styleOf(cell, fallback);
      const shade = FILL[style] ? `<w:shd w:val="clear" w:color="auto" w:fill="${FILL[style]}"/>` : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${shade}</w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${run(valueOf(cell), { bold: BOLD.has(style), size: 15 })}</w:p></w:tc>`;
    });
    return `<w:tr>${repeat ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${tcs.join('')}</w:tr>`;
  };
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${WIDE}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`
    + `${head.map((cells) => row(cells, 'head', true)).join('')}${body.map((cells) => row(cells, 'plain', false)).join('')}</w:tbl>`;
}

/** Takes the same `doc` as toPdf. */
export async function toWord(doc, name) {
  const body = [para(doc.title, { bold: true, size: 30 }, 160)];
  for (const [label, value] of doc.facts ?? []) body.push(para(`${label}: ${value}`, { size: 20 }));
  for (const table of doc.tables) {
    body.push(para(''), para(table.heading, { bold: true, size: 24 }, 100), wordTable(table));
  }
  const parts = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:p/><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`,
  };
  save(await officeBlob(parts, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), name);
}
