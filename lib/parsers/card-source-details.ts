import {InputError} from '../services/ledger-movements';
import type {CardSourceDetails} from './credit-card';

export function cardSourceDetails(value:unknown):CardSourceDetails {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new InputError('Invalid card source details.');
 const input=value as Record<string,unknown>,output:Record<string,unknown>={};
 for(const field of ['page','row']){
  if(!Number.isSafeInteger(input[field])||Number(input[field])<1||Number(input[field])>5000)throw new InputError('Invalid card source position.');
  output[field]=input[field];
 }
 for(const field of ['cardLastFour','time','mode','extra'])if(input[field]!=null){
  const text=input[field];
  if(typeof text!=='string'||text.length>(field==='extra'?4000:100)||field==='cardLastFour'&&!/^\d{4}$/.test(text))throw new InputError('Invalid card source text.');
  output[field]=text;
 }
 for(const field of ['narrationMissing','purchaseSummaryExcluded','dateInherited','textRepaired','sourceDateMissing','dateEstimated'])if(input[field]!=null){
  if(typeof input[field]!=='boolean')throw new InputError('Invalid card source flag.');
  output[field]=input[field];
 }
 if(input.dateBasis!=null){
  if(!['RELATED_FEE','STATEMENT_END','USER_REVIEWED'].includes(String(input.dateBasis)))throw new InputError('Invalid card date basis.');
  output.dateBasis=input.dateBasis;
 }
 if(input.relatedFeeRow!=null){
  if(!Number.isSafeInteger(input.relatedFeeRow)||Number(input.relatedFeeRow)<1||Number(input.relatedFeeRow)>5000)throw new InputError('Invalid related fee row.');
  output.relatedFeeRow=input.relatedFeeRow;
 }
 return output as CardSourceDetails;
}
