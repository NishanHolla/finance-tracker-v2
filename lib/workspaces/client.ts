export const WORKSPACE_STORAGE = 'finance-workspace-id';
export function workspaceFetch(input: string, options: RequestInit = {}) {
  const id = window.sessionStorage.getItem(WORKSPACE_STORAGE);
  if (!id) throw new Error('Select a workspace first.');
  const headers = new Headers(options.headers);
  headers.set('x-finance-workspace', id);
  return fetch(input, { ...options, headers, cache: 'no-store' });
}
export async function downloadWorkspaceDocument(id:string, filename:string) {
  const response = await workspaceFetch('/api/v1/audit/documents/' + id);
  if (!response.ok) throw new Error('Document not found in this workspace.');
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement('a'); a.href=url; a.download=filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
