import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { InputError, accountId } from '@/lib/services/ledger-movements';
import { workspaceFailure } from '@/lib/workspaces/server';
const select = { id:true, name:true, kind:true };
function fields(body:any) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) throw new InputError('Enter a workspace name between 1 and 80 characters.');
  const kind = body.kind ?? 'PERSONAL';
  if (!['PERSONAL','BUSINESS','FAMILY','OTHER'].includes(kind)) throw new InputError('Choose a valid workspace type.');
  return { name, kind };
}
export async function GET() {
  const users = await prisma.user.findMany({ select: {...select,email:true}, orderBy:{id:'asc'} });
  const workspaces=users.map(({email,...workspace})=>({...workspace,isDemo:email==='demo@finance-tracker.invalid'}));
  return NextResponse.json({ workspaces }, { headers:{'Cache-Control':'no-store'} });
}
export async function POST(request:Request) {
  try { const data=fields(await request.json()); const workspace=await prisma.user.create({data,select}); return NextResponse.json({workspace},{status:201}); }
  catch(error) {return workspaceFailure(error);}
}
export async function PUT(request:Request) {
  try {const body=await request.json(); const workspace=await prisma.user.update({where:{id:accountId(body.id)},data:fields(body),select});return NextResponse.json({workspace});}
  catch(error) {return workspaceFailure(error);}
}
