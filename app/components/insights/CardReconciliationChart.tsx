'use client';
import Link from 'next/link';
import {Distribution,Panel,money} from './Charts';
type Coverage={receiptMatchedBills?:number;receiptMatchedAmount?:number;total:number;reconciled:number;unreconciled:number;percentage:number|null;billCount:number;fullyReconciledBills:number;partiallyReconciledBills:number;unreconciledBills:number;reviewNeededBills:number};
export default function CardReconciliationChart({data,onSelect}:{data:Coverage;onSelect:(coverage:string)=>void}){
 return <Panel title="Credit-card spending reconciled" detail="Share of recorded bank card-bill spending backed by linked card statement detail. Uses the selected period and bank-account filter; percentages are based on rupees, not bill counts.">
  {data.total>0?<>
   <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-4xl font-bold tracking-tight text-gray-900">{data.percentage?.toFixed(1)}<span className="ml-1 text-xl text-gray-500">%</span></p><p className="mt-1 text-sm text-gray-500">{money(data.reconciled)} of {money(data.total)} backed by statement detail</p></div><Link href="/?tab=statements" className="text-sm font-medium text-blue-700 underline">Upload & link remaining card statements →</Link></div>
   <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">Repayment receipts: {data.receiptMatchedBills||0} of {data.billCount} bank bills matched ({money(data.receiptMatchedAmount||0)}). Receipt matching identifies the card payment; the chart below measures purchase itemisation separately. <Link href="/?tab=tags#reconciliation" className="underline">Review reconciliation →</Link></p>
   <Distribution title="Card reconciliation" initialMode="pie" rows={[{id:'reconciled',name:'Reconciled with statement detail',value:data.reconciled,color:'#10b981'},{id:'unreconciled',name:'Unreconciled card spending',value:data.unreconciled,color:'#f59e0b'}]} onSelect={row=>onSelect(row.id)}/>
   <p className="text-xs text-gray-500">{data.billCount} bank bills · {data.fullyReconciledBills} fully covered · {data.partiallyReconciledBills} partially covered · {data.unreconciledBills} without coverage. Partial bills can appear in both chart selections; Explore shows their original bank payment total.</p>
   {data.reviewNeededBills>0&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{data.reviewNeededBills} linked bill(s) have proportional allocations or unreviewed credits. Check their card detail before treating this as complete reconciliation.</p>}
  </>:<p className="py-6 text-sm text-gray-500">No bank debits classified as Card bills in this selection. A reconciliation percentage will appear when bill payments are recorded.</p>}
  <p className="text-xs leading-relaxed text-gray-500">Reconciled here means allocated to linked statement entries, including purchases still awaiting category tags. It does not certify statement completeness or verify balances. Missing or unlinked statements remain spending and count as unreconciled.</p>
 </Panel>;
}
