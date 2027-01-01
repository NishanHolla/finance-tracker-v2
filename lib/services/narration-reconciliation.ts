/** Keep unresolved financial matches out of the category questionnaire until reconciled. */
export async function excludeReconciliationRows(db:any,userId:number,rows:any[]){
 if(!db.reconciliationRun)return rows;
 const [run,decisions]=await Promise.all([db.reconciliationRun.findUnique({where:{userId}}),db.reconciliationDecision.findMany({where:{status:{in:['REJECTED','UNDONE','CONFIRMED']}}})]);
 const ignored=new Set(decisions.map((d:any)=>d.key)),blocked=new Set<number>();
 for(const candidate of run?.result?.pendingCandidates||[])if(!ignored.has(candidate.key)){blocked.add(candidate.leftId);if(candidate.type==='SELF_TRANSFER')blocked.add(candidate.rightId);}
 return rows.filter(row=>row.reviewSource!=='BANK'||!blocked.has(row.id));
}
