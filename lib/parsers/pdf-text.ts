import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { InputError } from '../services/ledger-movements';

export type PdfSpan = { text: string; start: number; end: number; x: number; width: number };
export type PdfLine = { text: string; spans: PdfSpan[]; page: number };

export function lineFromText(text: string, page = 1): PdfLine {
  return { text, page, spans: [{ text, start: 0, end: text.length, x: 0, width: text.length * 5 }] };
}
export function lineX(line: PdfLine, offset: number): number {
  const span = line.spans.find(s => offset >= s.start && offset <= s.end) ?? line.spans[line.spans.length - 1];
  if (!span) return offset * 5;
  return span.x + Math.max(0, Math.min(1, (offset - span.start) / Math.max(1, span.end - span.start))) * span.width;
}

export async function extractPdfLines(bytes: Uint8Array): Promise<PdfLine[]> {
  if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) throw new InputError('Upload a PDF up to 10 MB.');
  if (Buffer.from(bytes.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new InputError('The uploaded file is not a PDF.');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // Resolve the external ESM worker with Node rather than Webpack's require shim.
  const { createRequire } = await import(/* webpackIgnore: true */ 'node:module');
  const nodeRequire = createRequire(path.join(process.cwd(), 'package.json'));
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(nodeRequire.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, useWorkerFetch: false, disableFontFace: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { void task.destroy().catch(() => {}); reject(new InputError('PDF parsing timed out. Upload a smaller statement.')); }, 30000); });
    return await Promise.race([read(), timeout]);
    async function read() {
      const doc = await task.promise;
      if (doc.numPages > 300) throw new InputError('Upload at most 300 pages at a time.');
      const lines: PdfLine[] = [];
      let totalItems = 0;
      for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
        const page = await doc.getPage(pageNo);
        const content = await page.getTextContent();
        totalItems += content.items.length;
        if (totalItems > 500000) throw new InputError('This PDF is too complex. Split it into smaller files.');
        const items = content.items.filter((item): item is import('pdfjs-dist/types/src/display/api').TextItem => 'str' in item && Boolean(item.str.trim()));
        const groups: { y: number; items: typeof items }[] = [];
        for (const item of items.sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
          let group = groups[groups.length - 1];
          if (!group || Math.abs(group.y - item.transform[5]) > Math.max(1.5, Math.min(3, Math.abs(item.height) * 0.2))) { group = { y: item.transform[5], items: [] }; groups.push(group); }
          group.items.push(item);
        }
        for (const group of groups) {
          const spans: PdfSpan[] = [];
          let text = '';
          for (const item of group.items.sort((a, b) => a.transform[4] - b.transform[4])) {
            if (text) text += ' ';
            const start = text.length;
            text += item.str;
            spans.push({ text: item.str, start, end: text.length, x: item.transform[4], width: item.width });
          }
          if (text.trim()) lines.push({ text, spans, page: pageNo });
        }
        page.cleanup();
      }
      if (!lines.length) throw new InputError('No readable text found. Scanned/image-only PDFs need OCR; upload a text-based statement.');
      return lines;
    }
  } catch (error) {
    if (error instanceof InputError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') throw new InputError('This PDF is password-protected. Upload an unlocked copy.');
    throw new InputError('The PDF could not be read. Upload a valid text-based PDF.');
  } finally { if (timer) clearTimeout(timer); await task.destroy().catch(() => {}); }
}

export async function pdfUpload(request: Request): Promise<Uint8Array> {
  if (Number(request.headers.get('content-length') ?? 0) > 11 * 1024 * 1024) throw new InputError('Upload a PDF up to 10 MB.');
  const form = await request.formData(), file = form.get('file');
  if (!(file instanceof File) || file.size === 0 || file.size > 10 * 1024 * 1024) throw new InputError('Choose a PDF up to 10 MB.');
  return new Uint8Array(await file.arrayBuffer());
}
