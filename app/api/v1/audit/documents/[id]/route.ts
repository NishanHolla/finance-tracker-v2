import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import { auditFilePath } from '@/lib/services/audit-files';
export const runtime = 'nodejs';
export const GET = withWorkspace(async (_request: Request, { params }: { params: Promise<{ id: string }> }, { id: workspaceId, prisma }: WorkspaceContext) => {
  const { id } = await params;
  const doc = await prisma.auditDocument.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  try {
    const bytes = await fs.readFile(auditFilePath(doc.storedName));
    return new Response(bytes, { headers: { 'Content-Type': doc.mimeType, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.filename)}`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return NextResponse.json({ error: 'The local document is unavailable on this server.' }, { status: 404 }); }
});
export const DELETE = withWorkspace(async (_request: Request, { params }: { params: Promise<{ id: string }> }, { id: workspaceId, prisma }: WorkspaceContext) => {
  const { id } = await params;
  const doc = await prisma.auditDocument.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  await prisma.auditDocument.delete({ where: { id } });
  await fs.unlink(auditFilePath(doc.storedName)).catch(() => {});
  return NextResponse.json({ success: true });
});
