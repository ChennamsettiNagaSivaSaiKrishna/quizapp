// Shared by every file the browser makes: naming, saving, and safe text for PDF and Office files.

export const fileName = (title, ext) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 120)}.${ext}`;

export function save(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// The PDF's built-in fonts hold Latin letters only, so common maths signs are spelled out.
const SPELLED = {
  '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~=', '−': '-', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"',
  '…': '...', '•': '*', 'π': 'pi', 'θ': 'theta', 'λ': 'lambda', 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'Δ': 'Delta', 'Σ': 'sum', 'Ω': 'Omega', 'μ': 'u',
  '√': 'sqrt', '∞': 'infinity', '∈': ' in ', '∪': ' U ', '∩': ' n ', '₀': '_0', '₁': '_1', '₂': '_2', '₃': '_3', 'ⁿ': '^n', '⁴': '^4', '₹': 'Rs ',
};
export const latin = (text) => String(text ?? '').replace(/[^\u0000-ÿ]/g, (ch) => SPELLED[ch] ?? '?');

/** Text for an XML part: characters XML cannot hold are dropped, the rest escaped. */
export const xml = (text) =>
  String(text ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .toWellFormed()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** An Office file is a zip of XML parts. fflate is loaded only when one is made. */
export async function officeBlob(parts, type) {
  const { strToU8, zipSync } = await import('fflate');
  const zip = zipSync(Object.fromEntries(Object.entries(parts).map(([name, text]) => [name, strToU8(XML_HEAD + text)])));
  return new Blob([zip], { type });
}
