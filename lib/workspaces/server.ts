import { prisma as database } from '../prisma';
import { InputError } from '../services/ledger-movements';
import { NextResponse } from 'next/server';

const direct = new Set(['reconciliationDecision','cardReceiptMatch','activityMemory','reconciliationRun','paymentInstrument', 'financialAccount', 'emi', 'goal', 'splitwiseEntry', 'auditJob', 'auditEvent', 'auditDocument', 'auditAnswer', 'statementTransaction', 'merchant', 'tag', 'narrationTagRule', 'narrationChannelRule', 'uploadedStatement', 'cardStatement','cardStatementPayment']);
const cashChildren = new Set(['transaction', 'holding', 'balanceSnapshot']);
const readsAndWrites = new Set(['findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy', 'update', 'updateMany', 'updateManyAndReturn', 'delete', 'deleteMany', 'upsert']);

/** Scope every financial query, including queries issued inside a transaction. */
export function workspaceDatabase(userId: number, client: any = database): typeof database {
  if(client.$workspaceId!==undefined){if(client.$workspaceId!==userId)throw new InputError('The database belongs to another workspace.',404);return client;}
  const ownership = (model: string) => {
    if (direct.has(model)) return { userId };
    if (cashChildren.has(model)) return { account: { userId } };
    if (model === 'cardStatementLine') return { statement: { userId } };
    if (model === 'auditSalaryMonth') return { job: { userId } };
    if (model === 'auditTransactionLabel' || model === 'transactionTagSelection') return { transaction: { account: { userId } } };
    if (model === 'auditProfile' || model === 'goldRate' || model === 'user') return { id: userId };
    return null;
  };
  const checkedParents = new Map<string, Promise<void>>();
  async function parent(model: string, id: unknown, where: any) {
    const key = model + ':' + String(id);
    if (!checkedParents.has(key)) checkedParents.set(key, (async () => {
      if (!(model==='cardStatement'?typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id):Number.isSafeInteger(Number(id))) || !await client[model].findFirst({ where: { id: model==='cardStatement'?id:Number(id), ...where }, select: { id: true } })) throw new InputError('The linked record does not belong to this workspace.', 404);
    })());
    await checkedParents.get(key);
  }
  const checkedSources = new Map<string, Promise<void>>();
  async function scopedData(model: string, input: any, creating: boolean) {
    const data = { ...input };
    if (direct.has(model)) data.userId = userId;
    if (model === 'auditProfile' || model === 'goldRate') data.id = userId;
    if ((cashChildren.has(model) || ['activityMemory','paymentInstrument','emi','goal','statementTransaction','uploadedStatement','cardStatement'].includes(model)) && data.accountId != null) await parent('financialAccount', data.accountId, { userId });
    if(model==='cardReceiptMatch'){
      if(data.bankTransactionId!=null)await parent('transaction',data.bankTransactionId,{account:{userId}});
      if(data.cardLineId!=null)await parent('cardStatementLine',data.cardLineId,{statement:{userId}});
    }
    if ((model === 'auditSalaryMonth' && (creating || data.jobId != null)) || (model === 'auditDocument' && data.jobId != null)) await parent('auditJob', data.jobId, { userId });
    if (['auditTransactionLabel','transactionTagSelection'].includes(model) && (creating || data.transactionId != null)) await parent('transaction', data.transactionId, { account: { userId } });
    if (['cardStatementLine','cardStatementPayment'].includes(model) && (creating || data.statementId != null)) await parent('cardStatement',data.statementId,{userId});
    if (['cardStatement','cardStatementPayment'].includes(model) && data.billTransactionId != null) await parent('transaction',data.billTransactionId,{account:{userId}});
    if (['transactionTagSelection','narrationTagRule','cardStatementLine'].includes(model) && data.tagId != null) await parent('tag', data.tagId, { userId });
    if (data.sourceStatementId != null) {
      const key=String(data.sourceStatementId)+':'+String(data.accountId||'');
      if(!checkedSources.has(key))checkedSources.set(key,(async()=>{
        const source = await client.uploadedStatement.findFirst({where:{id:data.sourceStatementId,userId},select:{id:true,status:true,accountId:true}});
        if(!source||source.status!=='READY'||(data.accountId&&source.accountId&&data.accountId!==source.accountId))throw new InputError('The source statement does not belong to this account/workspace.',404);
      })());
      await checkedSources.get(key);
    }
    if(data.paymentInstrumentId!=null)await parent('paymentInstrument',data.paymentInstrumentId,{userId});
    if (data.merchantId != null) await parent('merchant', data.merchantId, { userId });
    // Nested writes are not used by these endpoints and must not bypass ownership checks.
    for (const value of Object.values(data)) if (value && typeof value === 'object' && ['connect','connectOrCreate','create','createMany','disconnect','set','delete','deleteMany','update','updateMany','upsert'].some(key => key in value)) throw new InputError('Nested financial writes are not supported.');
    if (creating && cashChildren.has(model) && data.accountId == null) throw new InputError('An account in this workspace is required.');
    return data;
  }
  return new Proxy(client, {
    get(target, property) {
      if(property==='$workspaceId')return userId;
      if (property === '$transaction') return async (callback: any, options: any) => {
        if (typeof callback !== 'function') throw new InputError('Use a workspace transaction callback.');
        return target.$transaction((tx: any) => callback(workspaceDatabase(userId, tx)), options);
      };
      const delegate = target[property];
      if (typeof property !== 'string' || !ownership(property)) return typeof delegate === 'function' ? delegate.bind(target) : delegate;
      return new Proxy(delegate, { get(modelTarget, operation) {
        const method = modelTarget[operation];
        if (typeof method !== 'function') return method;
        return async (input: any = {}) => {
          const args = { ...input }, scope = ownership(property)!;
          if (readsAndWrites.has(String(operation))) {
            args.where = { ...args.where, AND: [args.where?.AND ?? {}, scope] };
            if (property === 'auditProfile' || property === 'goldRate') args.where.id = userId;
          }
          if (['create','createMany','createManyAndReturn','update','updateMany','updateManyAndReturn'].includes(String(operation))) args.data = Array.isArray(args.data) ? await Promise.all(args.data.map((d:any) => scopedData(property,d,true))) : await scopedData(property,args.data,String(operation).startsWith('create'));
          if (operation === 'upsert') { args.create = await scopedData(property,args.create,true); args.update = await scopedData(property,args.update,false); }
          return method.call(modelTarget, args);
        };
      } });
    },
  });
}

export async function requestWorkspace(request: Request) {
  const raw = request.headers.get('x-finance-workspace');
  if (!raw || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1) throw new InputError('Select a workspace before using financial data.', 400);
  const id = Number(raw);
  if (!await database.user.findUnique({ where: { id }, select: { id: true } })) throw new InputError('Workspace not found. Choose another workspace.', 404);
  return { id, prisma: workspaceDatabase(id) };
}
export function workspaceFailure(error: any) {
  if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  if (/uploaded_statement_kind_check/.test(String(error?.message||''))) return NextResponse.json({error:'The database document types are outdated. Run npm run db:migrate, then retry saving the original PDF.'},{status:503});
  if (error?.name==='PrismaClientValidationError'&&/Unknown argument [`']sourceDetails/.test(String(error?.message||''))) return NextResponse.json({error:'The server is using an outdated database client. Run npm run db:generate, restart the Finance Tracker server, then retry the import.'},{status:503});
  if (error?.code === 'P2025') return NextResponse.json({ error: 'Record not found in this workspace.' }, { status: 404 });
  if (error?.code === 'P2002') return NextResponse.json({ error: 'This record already exists in the workspace.' }, { status: 409 });
  // Error messages can contain query values or credentials; log only diagnostic identifiers and frames.
  const identifier=(value:unknown)=>typeof value==='string'&&/^[a-zA-Z0-9_]{1,80}$/.test(value)?value:undefined;
  const frames=typeof error?.stack==='string'?error.stack.split('\n').filter((line:string)=>/^\s*at /.test(line)).slice(0,4):[];
  console.error('Workspace request failed '+JSON.stringify({name:identifier(error?.name),code:identifier(error?.code),frames}));
  return NextResponse.json({ error: 'Unable to complete this workspace request.' }, { status: 500 });
}
export type WorkspaceContext = { id: number; prisma: typeof database };
export function withWorkspace(handler: (request: any, context: any, workspace: WorkspaceContext) => Promise<Response>) {
  return async (request: any, context: any) => {
    try { return await handler(request, context, await requestWorkspace(request)); }
    catch (error) { return workspaceFailure(error); }
  };
}
