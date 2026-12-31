export const MAX_BATCH_FILES=50,MAX_PDF_BYTES=10*1024*1024;
export function statementRowsReady(rows:{debit:string;credit:string}[],options:{allowZero?:boolean}={}){return rows.length>0&&rows.length<=5000&&rows.every(row=>{
 const debit=String(row.debit||'').replace(/,/g,''),credit=String(row.credit||'').replace(/,/g,'');
 return [debit,credit].every(value=>!value||/^\d{1,12}(\.\d{1,2})?$/.test(value))&&(Boolean(debit)!==Boolean(credit))&&(options.allowZero?Number(debit||credit)>=0:Number(debit||credit)>0);
});}
export async function runStatementBatch<T>({items,eligible,process,onStart,onSuccess,onError,shouldContinue=()=>true}:{items:T[];eligible:(item:T)=>boolean;process:(item:T)=>Promise<any>;onStart:(item:T,index:number,total:number)=>void;onSuccess:(item:T,result:any)=>void;onError:(item:T,error:unknown)=>void;shouldContinue?:()=>boolean}){
 const pending=items.filter(eligible);let succeeded=0,failed=0,processed=0;
 for(const item of pending){
  if(!shouldContinue())break;
  onStart(item,processed+1,pending.length);
  try{const result=await process(item);onSuccess(item,result);succeeded++;}catch(error){onError(item,error);failed++;}
  processed++;
 }
 return {succeeded,failed,remaining:pending.length-processed};
}
