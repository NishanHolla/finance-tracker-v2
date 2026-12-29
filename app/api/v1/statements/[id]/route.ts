import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {displayStatementName,statementPeriod,publicStatement} from '@/lib/services/statement-library';
import {InputError} from '@/lib/services/ledger-movements';
export const GET=withWorkspace(async(_request,{params},{prisma})=>{
 const {id}=await params;const row=await prisma.uploadedStatement.findUnique({where:{id},include:{account:{include:{product:true}}}});
 if(!row)throw new InputError('Statement not found.',404);return NextResponse.json({statement:publicStatement(row)},{headers:{'Cache-Control':'no-store'}});
});
export const PATCH=withWorkspace(async(request,{params},{prisma})=>{
 const {id}=await params;const body=await request.json();if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError('Provide a statement name or period.');const current=await prisma.uploadedStatement.findUnique({where:{id}});if(!current)throw new InputError('Statement not found.',404);
 const period=statementPeriod(body.periodStart===undefined?current.periodStart?.toISOString().slice(0,10):body.periodStart,body.periodEnd===undefined?current.periodEnd?.toISOString().slice(0,10):body.periodEnd);
 const row=await prisma.uploadedStatement.update({where:{id},data:{name:displayStatementName(body.name,current.name),...period},include:{account:{include:{product:true}}}});
 return NextResponse.json({statement:publicStatement(row)});
});
