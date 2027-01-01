import {InputError} from './input-error';

export function trailingPeriodStart(to:string,months:number){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(to)||Number.isNaN(Date.parse(to))||new Date(to).toISOString().slice(0,10)!==to||!Number.isSafeInteger(months)||months<1||months>120)throw new InputError('Choose a valid date and month range.');
 const end=new Date(to+'T00:00:00Z'),start=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-months,1));
 const last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
 start.setUTCDate(Math.min(end.getUTCDate(),last));
 return start.toISOString().slice(0,10);
}
