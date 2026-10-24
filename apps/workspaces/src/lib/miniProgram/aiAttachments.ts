/// <reference path="../../types/pdfjs-webpack.d.ts" />
import * as xlsx from 'xlsx';

export interface AiAttachment {
  id: string;
  name: string;
  text: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_CHARS = 6_000;
const MAX_PDF_PAGES = 20;

function csvText(file: File, source: ArrayBuffer, remaining: number): string {
  const workbook = xlsx.read(source, { type: 'array', sheets: undefined });
  return workbook.SheetNames.slice(0, 5).map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    return `Sheet: ${sheetName}\n${xlsx.utils.sheet_to_csv(sheet)}`;
  }).join('\n\n').slice(0, remaining) || `File: ${file.name}`;
}

async function pdfText(source: ArrayBuffer, remaining: number): Promise<string> {
  const pdfjs = await import('pdfjs-dist/webpack.mjs');
  const document = await pdfjs.getDocument({ data: new Uint8Array(source) }).promise;
  const parts: string[] = [];
  let size = 0;
  try {
    for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, MAX_PDF_PAGES) && size < remaining; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const line = content.items.map((item) => 'str' in item ? item.str : '').filter(Boolean).join(' ');
      if (line) { parts.push(line); size += line.length; }
    }
  } finally {
    await document.destroy();
  }
  return parts.join('\n').slice(0, remaining);
}

/** Read supported office files in-browser; original file bytes never leave this tab. */
export async function readAiAttachment(file: File, currentChars: number): Promise<AiAttachment> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is over the 10 MB limit.`);
  const remaining = MAX_TOTAL_CHARS - currentChars;
  if (remaining <= 0) throw new Error('Attachments are limited to 6,000 extracted characters. Remove a file first.');
  const extension = file.name.toLowerCase().split('.').pop();
  if (!['xlsx', 'xls', 'csv', 'pdf'].includes(extension ?? '')) throw new Error(`${file.name} is not an Excel, CSV, or PDF file.`);
  const source = await file.arrayBuffer();
  const text = extension === 'pdf' ? await pdfText(source, remaining) : csvText(file, source, remaining);
  if (!text.trim()) throw new Error(`${file.name} has no extractable text. Scanned PDFs need OCR, which is not available here.`);
  return { id: `${file.name}-${file.lastModified}-${file.size}`, name: file.name, text };
}

export function attachmentContext(attachments: AiAttachment[]): string {
  if (!attachments.length) return '';
  return attachments.map((file) => `--- ${file.name} ---\n${file.text}`).join('\n\n');
}
