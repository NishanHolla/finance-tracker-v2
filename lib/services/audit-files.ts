import { promises as fs } from 'node:fs';
import path from 'node:path';
import { InputError } from './ledger-movements';
export const auditDirectory = () => path.join(process.cwd(), 'local-data', 'audit');
export function auditFileType(bytes: Buffer) {
  if (bytes.subarray(0, 5).toString() === '%PDF-') return { extension: '.pdf', mime: 'application/pdf' };
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { extension: '.png', mime: 'image/png' };
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return { extension: '.jpg', mime: 'image/jpeg' };
  throw new InputError('Upload a PDF, PNG or JPEG document.');
}
export function auditFilePath(storedName: string) {
  if (!/^[a-f0-9-]{36}\.(pdf|png|jpg)$/.test(storedName)) throw new InputError('Invalid document path.');
  return path.join(auditDirectory(), storedName);
}
export async function ensureAuditDirectory() { await fs.mkdir(auditDirectory(), { recursive: true, mode: 0o700 }); }
