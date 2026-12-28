import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { auditFileType, auditFilePath, ensureAuditDirectory } from '@/lib/services/audit-files';
import { auditText } from '@/lib/services/audit-validation';
import { accountId, InputError } from '@/lib/services/ledger-movements';
export const runtime = 'nodejs';
export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  let written: string | null = null;
  try {
    if (Number(request.headers.get('content-length') ?? 0) > 11 * 1024 * 1024) throw new InputError('Documents must be 10 MB or smaller.');
    const form = await request.formData(), file = form.get('file');
    if (!(file instanceof File) || file.size === 0 || file.size > 10 * 1024 * 1024) throw new InputError('Choose a PDF/image up to 10 MB.');
    const bytes = Buffer.from(await file.arrayBuffer()), type = auditFileType(bytes);
    const jobId = form.get('jobId') ? accountId(form.get('jobId')) : null;
    if (jobId && !await prisma.auditJob.findUnique({ where: { id: jobId } })) throw new InputError('Job not found.');
    const kind = auditText(form.get('kind') ?? 'OTHER', 'document type', true, 40);
    if (!['SALARY', 'TAX', 'BANK', 'PF', 'INVESTMENT', 'OTHER'].includes(kind)) throw new InputError('Invalid document type.');
    const month = auditText(form.get('month') ?? '', 'month', false, 7);
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new InputError('Invalid document month.');
    const storedName = randomUUID() + type.extension;
    await ensureAuditDirectory();
    written = auditFilePath(storedName);
    await fs.writeFile(written, bytes, { mode: 0o600, flag: 'wx' });
    const filename = file.name.replace(/[\\/\r\n]/g, '_').slice(0, 180) || 'document' + type.extension;
    const doc = await prisma.auditDocument.create({ data: { userId: workspaceId, filename, storedName, mimeType: type.mime, size: bytes.length, kind, note: auditText(form.get('note') ?? '', 'document note'), jobId, month: month || null } });
    written = null;
    return NextResponse.json({ id: doc.id });
  } catch (error) {
    if (written) await fs.unlink(written).catch(() => {});
    return NextResponse.json({ error: error instanceof InputError ? error.message : 'Document upload failed.' }, { status: error instanceof InputError ? error.status : 500 });
  }
});
