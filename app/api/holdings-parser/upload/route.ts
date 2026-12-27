import { NextResponse } from 'next/server';
import { extractPdfLines, pdfUpload } from '@/lib/parsers/pdf-text';
import { parseHoldingsLines } from '@/lib/parsers/holdings';
import { InputError } from '@/lib/services/ledger-movements';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const lines = await extractPdfLines(await pdfUpload(request));
    const result = parseHoldingsLines(lines);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof InputError)) console.error('PDF parser runtime failure:', error instanceof Error ? error.message : 'Unknown runtime error');
    return NextResponse.json({ error: error instanceof InputError ? error.message : 'Could not parse this PDF. Please review its format.' }, { status: error instanceof InputError ? error.status : 500 });
  }
}
