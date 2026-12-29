'use client';

import { workspaceFetch, downloadWorkspaceDocument } from '@/lib/workspaces/client';

import FlowClassification from './FlowClassification';
import StatementSourceLink from './StatementSourceLink';
import { useEffect, useRef, useState } from 'react';

const money = (value: any) => value == null ? 'Not entered' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value));
const date = (value: any) => value ? String(value).slice(0, 10) : '';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const inputClass = 'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900';
const buttonClass = 'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const primaryClass = 'rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50';
const eventNames: Record<string,string> = { INCOME: 'Additional income', TAX: 'Additional tax paid', SPENDING: 'Manually documented spending', VALUATION_GAIN: 'Investment gain / loss', OTHER_INFLOW: 'Other external inflow (gift, inheritance…)', OTHER_OUTFLOW: 'Other external outflow', PF_WITHDRAWAL: 'PF withdrawal / transfer to cash', PF_INTEREST: 'PF interest credited' };
const categories: Record<string,string> = { UNCLASSIFIED: 'Needs review', INCOME: 'Income received', EXPENSE: 'Spending', TAX: 'Tax paid', REFUND: 'Expense refund', CARD_PAYMENT: 'Credit card bill payment', TRANSFER: 'Matched own-account transfer', SAVINGS: 'Savings allocation', INVESTMENT: 'Investment purchase / sale', LOAN_PRINCIPAL: 'Loan principal', IGNORE: 'Exclude from flow comparison' };
type Field = { name: string; label: string; type?: string; required?: boolean; value?: any; options?: { value: string; label: string }[]; hint?: string };
type Editor = { title: string; action: string; id?: number; fields: Field[]; help?: string };

function EditorDialog({ editor, onClose, onSave }: { editor: Editor; onClose: () => void; onSave: (body: any) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onCancel={onClose} aria-labelledby="audit-editor-title" className="m-auto max-h-[90vh] w-[min(94vw,720px)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl backdrop:bg-black/40">
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); setError(''); const body = Object.fromEntries(new FormData(e.currentTarget)); try { await onSave({ ...body, action: editor.action, ...(editor.id ? { id: editor.id } : {}) }); onClose(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not save'); } finally { setBusy(false); } }}>
      <h2 id="audit-editor-title" className="text-xl font-semibold text-gray-900">{editor.title}</h2>
      {editor.help && <p className="mt-2 text-sm text-gray-600">{editor.help}</p>}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{editor.fields.map(f => <label key={f.name} className={`block text-sm font-medium text-gray-700 ${f.type === 'textarea' ? 'sm:col-span-2' : ''}`}>{f.label}{f.required ? ' *' : ''}
        {f.options ? <select name={f.name} defaultValue={f.value ?? ''} required={f.required} className={inputClass + ' mt-1'}>{!f.required && <option value="">None</option>}{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : f.type === 'textarea' ? <textarea name={f.name} defaultValue={f.value ?? ''} rows={3} maxLength={4000} className={inputClass + ' mt-1'} /> : <input name={f.name} type={f.type ?? 'text'} defaultValue={f.value ?? ''} required={f.required} step={f.type === 'number' ? '.01' : undefined} maxLength={f.type === 'text' || !f.type ? 200 : undefined} className={inputClass + ' mt-1'} />}
        {f.hint && <span className="mt-1 block text-sm font-normal text-gray-500">{f.hint}</span>}
      </label>)}</div>
      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className={buttonClass}>Cancel</button><button disabled={busy} className={primaryClass}>{busy ? 'Saving…' : 'Save details'}</button></div>
    </form>
  </dialog>;
}

export default function AuditTab() {
  const [asOf, setAsOf] = useState(today()), [data, setData] = useState<any>(null), [section, setSection] = useState('Overview');
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null), [answers, setAnswers] = useState<Record<string,string>>({});
  const [ledgerFilter, setLedgerFilter] = useState('UNCLASSIFIED'), [search, setSearch] = useState(''), [visible, setVisible] = useState(50), [uploading, setUploading] = useState(false);
  async function load() {
    setLoading(true); setError('');
    try { const r = await workspaceFetch('/api/v1/audit?asOf=' + asOf, { cache: 'no-store' }); const json = await r.json(); if (!r.ok) throw new Error(json.error); setData(json); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load audit'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [asOf]);
  async function save(body: any) { const r = await workspaceFetch('/api/v1/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const json = await r.json(); if (!r.ok) throw new Error(json.error || 'Could not save'); await load(); setNotice('Saved. Audit estimates and questions refreshed.'); }
  const action = (body: any) => save(body).catch(err => setError(err.message));
  function profileEditor() {
    const p = data?.profile ?? {};
    setEditor({ title: 'Opening and reported balances', action: 'profile', help: 'Opening amounts are from before the earnings being audited. Reported amounts are independently checked balances at your cutoff date. Blanks mean unknown; enter 0 explicitly if you had none. Include assets outside the main tracker.', fields: [
      { name: 'openingDate', label: 'Opening date', type: 'date', required: true, value: date(p.openingDate) },
      ...[['openingCash','Opening cash / bank savings'],['openingInvestments','Opening investments (excluding PF)'],['openingPF','Opening provident fund'],['openingLiabilities','Opening debts / card outstanding']].map(([name,label]) => ({ name,label,type:'number',value:p[name] })),
      { name: 'reportedOn', label: 'Reported balances as of', type: 'date', value: date(p.reportedOn) || asOf },
      ...[['reportedCash','Reported cash / bank savings'],['reportedInvestments','Reported investments (excluding PF)'],['reportedPF','Reported provident fund'],['reportedLiabilities','Reported debts / card outstanding']].map(([name,label]) => ({ name,label,type:'number',value:p[name] })),
      { name: 'notes', label: 'Sources / notes', type: 'textarea', value: p.notes },
    ] });
  }
  function jobEditor(job: any = {}) {
    setEditor({ title: job.id ? 'Edit job and pay schedule' : 'Add a job and monthly pay', action: 'job', id: job.id, help: 'Enter gross salary before tax and employee PF. Employer PF is additional to gross. Partial months are estimated by active calendar days; actual month entries override the estimate. For salary changes, end the old schedule and create a new one.', fields: [
      {name:'employer',label:'Employer',required:true,value:job.employer}, {name:'title',label:'Role / schedule label',value:job.title},
      {name:'startDate',label:'First working date',type:'date',required:true,value:date(job.startDate)}, {name:'endDate',label:'Last working date (blank if current)',type:'date',value:date(job.endDate)},
      ...[['monthlyGross','Gross salary / month'],['monthlyTax','Tax deducted / month'],['monthlyEmployeePF','Employee PF / month'],['monthlyEmployerPF','Employer PF / month'],['monthlyOtherDeductions','Other payroll deductions / month']].map(([name,label])=>({name,label,type:'number',required:true,value:job[name]??'0'})),
      {name:'notes',label:'Notes',type:'textarea',value:job.notes},
    ] });
  }
  function monthEditor(row: any = {}) {
    setEditor({ title: 'Actual figures for one salary month', action: 'month', help: 'These figures replace the schedule estimate for this job/month. Enter actual gross and deductions, including bonuses if applicable. For a partial month, enter the actual total for that month, not a full-month salary.', fields: [
      {name:'jobId',label:'Job',required:true,value:String(row.jobId??data.jobs[0]?.id??''),options:data.jobs.map((j:any)=>({value:String(j.id),label:j.employer+(j.title?' · '+j.title:'')}))},
      {name:'month',label:'Salary month',type:'month',required:true,value:row.month??asOf.slice(0,7)},
      ...[['gross','Actual gross earned'],['tax','Actual tax deducted'],['employeePF','Employee PF'],['employerPF','Employer PF'],['otherDeductions','Other payroll deductions']].map(([name,label])=>({name,label,type:'number',required:true,value:row[name]??'0'})),
      {name:'notes',label:'Payslip / adjustment notes',type:'textarea',value:row.notes},
    ] });
  }
  function eventEditor(event: any = {}) {
    setEditor({title:'Additional income, costs or adjustments',action:'event',id:event.id,help:'Enter only amounts not already included in your salary schedules or actual months. Supporting tax forms do not create extra income by themselves. Spending is an independent reference and is compared rather than added to implied spending.',fields:[
      {name:'kind',label:'Type',required:true,value:event.kind??'INCOME',options:Object.entries(eventNames).map(([value,label])=>({value,label}))},
      {name:'date',label:'Date',type:'date',required:true,value:date(event.date)||asOf}, {name:'amount',label:'Amount (INR)',type:'number',required:true,value:event.amount??'',hint:'Use a negative value only for a valuation loss.'},
      {name:'label',label:'Description / source',required:true,value:event.label}, {name:'notes',label:'Notes',type:'textarea',value:event.notes},
    ]});
  }
  async function remove(entity: string, id: number) { if (window.confirm(entity === 'job' ? 'Remove this job and its actual salary months? Attached documents will be kept.' : 'Remove this audit entry?')) await action({ action:'delete', entity, id }); }
  const s = data?.summary;
  const ledgerRows = data?.ledgerRows.filter((r:any)=>(ledgerFilter==='ALL'||r.category===ledgerFilter)&&`${r.account} ${r.description} ${r.date} ${r.amount}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  return <div className="p-5 sm:p-6 text-gray-900">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><span className="text-sm font-semibold uppercase tracking-wider text-blue-700">Personal reconciliation</span><h2 className="mt-1 text-2xl font-semibold">Audit tracker</h2><p className="mt-2 max-w-2xl text-sm text-gray-600">Build a picture of earnings, taxes, provident fund and savings. Compare your manually entered history with the main tracker and investigate missing data.</p></div><label className="text-sm text-gray-700">Audit cutoff<input aria-label="Audit cutoff" type="date" max={today()} value={asOf} onChange={e=>e.target.value&&setAsOf(e.target.value)} className={inputClass+' mt-1'}/></label></div>
    <div className="my-5 flex flex-wrap gap-2">{['Overview','Jobs & salary','Adjustments','Statement review','Documents'].map(name=><button key={name} onClick={()=>setSection(name)} className={section===name?primaryClass:buttonClass}>{name}</button>)}<button className={buttonClass} onClick={load}>Refresh</button></div>
    {error&&<p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-red-700">{error}</p>}{notice&&<p role="status" className="mb-4 text-sm text-green-800">{notice}</p>}
    {loading&&<p className="mb-4 text-gray-600">Refreshing audit…</p>}
    {data&&<>
      <p className="mb-5 text-sm text-gray-500">All time: {data.start} to {data.asOf} · INR · {s.actualMonths} actual salary months / {s.estimatedMonths} estimated months</p>
      {section==='Overview'&&<>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[['Gross earnings',s.grossEarnings,'Salary plus additional income; before deductions'],['Tax paid / deducted',s.taxesPaidEstimate,'Actual entries plus estimates from monthly schedules'],['Estimated take-home',s.takeHomeEstimate,'Gross less tax, employee PF and other deductions'],['Employee PF contributions',s.employeePF,'Retained savings, not spending'],['Employer PF contributions',s.employerPF,'Additional compensation; not take-home cash'],['Projected PF balance',s.pfEstimate,'Opening PF + contributions + entered interest − withdrawals'],['Reported net worth',s.reportedNetWorth,'Cash + investments + PF − liabilities'],['Wealth growth / savings retained',s.wealthGrowth,'Closing net worth less opening net worth; includes gains'],['Implied non-payroll spending',s.impliedSpending,'Reconciled from earnings and independently reported wealth']].map(([label,value,hint])=><div key={String(label)} className="rounded-lg border border-gray-200 bg-gray-50 p-4"><p className="text-sm text-gray-600">{label}</p><p className="mt-2 text-2xl font-semibold">{money(value)}</p><p className="mt-2 text-sm text-gray-500">{hint}</p></div>)}</div>
        <div className="my-5 flex flex-wrap gap-2"><button className={primaryClass} onClick={profileEditor}>Set opening & current balances</button><button className={buttonClass} onClick={()=>jobEditor()}>Add job</button></div>
        <section className="rounded-lg border border-gray-200 p-4"><h3 className="font-semibold">Reported balances vs main tracker</h3><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Item</th><th className="p-2">Your reported amount</th><th className="p-2">Main tracker</th></tr></thead><tbody>{[['Cash / bank savings',data.profile?.reportedCash,s.trackedCash],['Investments excluding PF',data.profile?.reportedInvestments,s.trackedInvestments],['Debts / credit outstanding',data.profile?.reportedLiabilities,s.trackedLiabilities],['Provident fund',data.profile?.reportedPF,null]].map(([label,a,b])=><tr key={String(label)} className="border-b border-gray-100"><td className="p-2">{label}</td><td className="p-2">{money(a)}</td><td className="p-2">{money(b)}</td></tr>)}</tbody></table></div><p className="mt-3 text-sm text-gray-500">Reported balances dated {date(data.profile?.reportedOn)||'not entered'}. Main investment values are latest saved valuations; historical audit dates need dated figures.</p></section>
        <section className="my-5 rounded-lg border border-blue-100 bg-blue-50 p-4"><h3 className="font-semibold">Where did the money go?</h3><p className="mt-2 text-sm">Opening net worth + gross earnings + employer PF + other inflows + entered PF interest + valuation gains − tax − other payroll deductions − closing net worth = implied non-payroll spending.</p><p className="mt-2 text-sm">Implied: <b>{money(s.impliedSpending)}</b> · Confirmed statement spending after refunds: <b>{money(s.confirmedStatementSpending)}</b> · Manually documented spending: <b>{money(s.declaredSpending)}</b></p><p className="mt-2 text-sm text-gray-600">These are separate comparisons. Documents and explanations never silently change balances. Tax is entered manually; no tax liability or PF interest is calculated.</p></section>
        <h3 className="mb-3 text-lg font-semibold">Questions to reconcile the gaps</h3>{data.questions.length===0?<p className="text-gray-600">No current discrepancies were flagged. This does not certify completeness.</p>:data.questions.map((q:any)=><details key={q.key+q.context} open={!q.answer} className="mb-3 rounded-lg border border-gray-200 p-4"><summary className="cursor-pointer font-medium">{q.title}{q.answer&&<span className="ml-2 text-sm text-green-700">Explanation saved</span>}</summary><p className="my-3 text-sm text-gray-600">{q.detail}</p>{q.previousAnswer&&<p className="mb-2 text-sm text-amber-800">Figures changed since your previous explanation. Review it again.</p>}<textarea aria-label={'Answer: '+q.title} rows={2} maxLength={4000} value={answers[q.key]??(q.answer||q.previousAnswer||'')} onChange={e=>setAnswers({...answers,[q.key]:e.target.value})} className={inputClass} placeholder="Explain the gap, name a missing statement, or note what needs checking…"/><button className={buttonClass+' mt-2'} onClick={()=>action({action:'answer',key:q.key,context:q.context,answer:answers[q.key]??(q.answer||q.previousAnswer||'')})}>Save explanation</button></details>)}
      </>}
      {section==='Jobs & salary'&&<>
        <div className="mb-4 flex flex-wrap gap-2"><button onClick={()=>jobEditor()} className={primaryClass}>Add job / salary schedule</button><button disabled={!data.jobs.length} onClick={()=>monthEditor()} className={buttonClass}>Enter actual month</button></div>
        <p className="mb-4 text-sm text-gray-600">Enter each distinct salary schedule separately. End an old schedule before adding a pay rise. Overlapping jobs are counted separately. Actual entries replace that job/month’s estimates.</p>
        <div className="grid gap-3">{data.jobs.map((j:any)=><article key={j.id} className="rounded-lg border border-gray-200 p-4"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold">{j.employer}{j.title?' · '+j.title:''}</h3><p className="text-sm text-gray-500">{date(j.startDate)} to {date(j.endDate)||'present'} · Gross {money(j.monthlyGross)} / month</p></div><div className="flex gap-2"><button onClick={()=>jobEditor(j)} className={buttonClass}>Edit</button><button onClick={()=>remove('job',j.id)} className={buttonClass}>Remove</button></div></div><p className="mt-2 text-sm">Tax {money(j.monthlyTax)} · Employee PF {money(j.monthlyEmployeePF)} · Employer PF {money(j.monthlyEmployerPF)} · Other deductions {money(j.monthlyOtherDeductions)}</p></article>)}</div>
        {!data.jobs.length&&<p className="rounded-lg border border-dashed p-8 text-center text-gray-500">Add your first job to estimate lifetime earnings.</p>}
        <div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Month / employer','Gross','Tax','Employee PF','Employer PF','Take-home','Basis','Actions'].map(x=><th key={x} className="border-b p-2">{x}</th>)}</tr></thead><tbody>{data.payrollRows.map((r:any)=><tr key={r.jobId+'-'+r.month} className="border-b border-gray-100"><td className="p-2">{r.month}<br/><span className="text-gray-500">{r.employer}</span></td>{['gross','tax','employeePF','employerPF','takeHome'].map(k=><td key={k} className="whitespace-nowrap p-2">{money(r[k])}</td>)}<td className="p-2">{r.actual?'Actual entered':`Estimate (${r.activeDays}/${r.calendarDays} days)`}</td><td className="p-2"><button className="text-blue-700" onClick={()=>monthEditor(r)}>{r.actual?'Edit actual':'Enter actual'}</button>{r.actual&&<button className="mt-1 block text-gray-500" onClick={()=>{const m=data.jobs.find((j:any)=>j.id===r.jobId)?.months.find((m:any)=>m.month===r.month);if(m)remove('month',m.id);}}>Use estimate</button>}</td></tr>)}</tbody></table></div>
      </>}
      {section==='Adjustments'&&<><button className={primaryClass} onClick={()=>eventEditor()}>Add income / tax / adjustment</button><p className="my-4 text-sm text-gray-600">Add side income, taxes outside payroll, investment gains/losses, PF withdrawals and independently documented spending. Do not re-enter amounts already included in job/month figures.</p>{data.events.map((e:any)=><div key={e.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 py-4"><div><b>{e.label}</b><p className="text-sm text-gray-500">{date(e.date)} · {eventNames[e.kind]} · {money(e.amount)}</p></div><div className="flex gap-2"><button className={buttonClass} onClick={()=>eventEditor(e)}>Edit</button><button className={buttonClass} onClick={()=>remove('event',e.id)}>Remove</button></div></div>)}</>}
      {section==='Statement review'&&<>
        <p className="mb-4 text-sm text-gray-600">Tag a single entry or save a narration rule for historical and future matches. Matched own-account transfers are automatically excluded. Card bill payments are classified separately. An unclassified deposit is not assumed to be income. The same tags power Transactions, Insights and Audit.</p>
        <p className="mb-3 text-sm text-gray-600">Bank cash spending: {money(s.bankCashSpending)} · Unmarked spending included: {money(s.unmarkedSpending)}. Savings, investments and own-account transfers are excluded. Confirmed card bill payments: {money(data.summary.confirmedCardPayments)}. These are separate from itemized spending; bank statements do not reveal individual card purchases. Match own-account transfers in Transactions.</p><div className="mb-4 grid gap-3 sm:grid-cols-2"><input aria-label="Search audit transactions" placeholder="Search account, description or date…" value={search} onChange={e=>{setSearch(e.target.value);setVisible(50);}} className={inputClass}/><select aria-label="Filter audit classifications" value={ledgerFilter} onChange={e=>{setLedgerFilter(e.target.value);setVisible(50);}} className={inputClass}><option value="ALL">All classifications</option>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
        <p className="mb-2 text-sm text-gray-500">{ledgerRows.length} matching posted transactions · Confirmed income {money(s.confirmedStatementIncome)} · Confirmed spending {money(s.confirmedStatementSpending)}</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Date / account','Description','Amount','Tag / rule'].map(h=><th key={h} className="border-b p-2">{h}</th>)}</tr></thead><tbody>{ledgerRows.slice(0,visible).map((r:any)=><tr key={r.id} className="border-b border-gray-100"><td className="p-2">{r.date}<br/>{r.account}</td><td className="max-w-xs p-2">{r.description}<StatementSourceLink id={r.sourceStatementId}/></td><td className="whitespace-nowrap p-2">{r.direction==='DEBIT'?'−':'+'}{r.currency==='INR'?money(r.amount):Number(r.amount).toLocaleString()}<br/><span className="text-gray-500">{r.currency}</span></td><td className="p-2"><FlowClassification row={r} onSaved={load}/></td></tr>)}</tbody></table></div>{ledgerRows.length>visible&&<button className={buttonClass+' mt-3'} onClick={()=>setVisible(visible+50)}>Show more</button>}
      </>}
      {section==='Documents'&&<>
        <h3 className="text-lg font-semibold">Supporting documents</h3><p className="my-3 text-sm text-gray-600">Attach salary slips, tax records, bank slips and PF statements. Enter figures manually in the other tabs. Uploading a document does not add its amounts again. Files stay in private local storage on this computer; back them up separately from the database.</p>
        <form className="grid gap-3 rounded-lg border border-gray-200 p-4 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;setUploading(true);setError('');try{const r=await workspaceFetch('/api/v1/audit/documents',{method:'POST',body:new FormData(form)});const result=await r.json();if(!r.ok)throw new Error(result.error);form.reset();await load();setNotice('Document attached.');}catch(err){setError(err instanceof Error?err.message:'Upload failed');}finally{setUploading(false);}}}>
          <label className="text-sm">Document (PDF, PNG, JPEG · max 10 MB)<input type="file" name="file" accept="application/pdf,image/png,image/jpeg" required className={inputClass+' mt-1'}/></label>
          <label className="text-sm">Type<select name="kind" className={inputClass+' mt-1'}>{[['SALARY','Salary slip'],['TAX','Tax record'],['BANK','Bank slip / statement'],['PF','Provident fund'],['INVESTMENT','Investment record'],['OTHER','Other']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          <label className="text-sm">Link to job (optional)<select name="jobId" className={inputClass+' mt-1'}><option value="">No job link</option>{data.jobs.map((j:any)=><option key={j.id} value={j.id}>{j.employer}</option>)}</select></label>
          <label className="text-sm">Salary month (optional)<input type="month" name="month" className={inputClass+' mt-1'}/></label>
          <label className="text-sm sm:col-span-2">Note / figures to check<input name="note" maxLength={4000} className={inputClass+' mt-1'}/></label><button disabled={uploading} className={primaryClass+' justify-self-start'}>{uploading?'Uploading…':'Attach document'}</button>
        </form>
        {data.documents.map((d:any)=><div key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 py-4"><div><button className="font-medium text-blue-700 underline" onClick={async()=>{try{await downloadWorkspaceDocument(d.id,d.filename);}catch(e){setError(e instanceof Error?e.message:'Download failed');}}}>{d.filename}</button><p className="text-sm text-gray-500">{d.kind} · {Math.ceil(d.size/1024)} KB{d.month?' · '+d.month:''}</p>{d.note&&<p className="text-sm">{d.note}</p>}</div><button className={buttonClass} onClick={async()=>{if(!confirm('Remove this attachment from the audit?'))return;try{const r=await workspaceFetch('/api/v1/audit/documents/'+d.id,{method:'DELETE'});if(!r.ok)throw new Error('Could not remove document');await load();}catch(err){setError(err instanceof Error?err.message:'Could not remove document');}}}>Remove</button></div>)}
      </>}
    </>}
    {editor&&<EditorDialog editor={editor} onClose={()=>setEditor(null)} onSave={save}/>}
  </div>;
}
