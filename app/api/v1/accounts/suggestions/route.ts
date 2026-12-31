import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
export const GET=withWorkspace(async(_request,_context,{prisma})=>{
 // Suggestions use only this workspace's metadata, never the shared product catalogue.
 const accounts=await prisma.financialAccount.findMany({select:{id:true,nickname:true,product:{select:{name:true,type:true,network:true,bank:{select:{name:true}}}}},orderBy:{id:'desc'}});
 return NextResponse.json({accounts:accounts.map(account=>({accountId:account.id,bank:account.product.bank.name,productName:account.product.name,network:account.product.network,kind:['SAVINGS','CURRENT','DEBIT_CARD'].includes(account.product.type)?'BANK_ACCOUNT':account.product.type,displayName:account.nickname||account.product.name}))},{headers:{'Cache-Control':'no-store'}});
});
