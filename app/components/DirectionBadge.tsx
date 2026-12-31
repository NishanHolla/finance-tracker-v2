export default function DirectionBadge({direction,card=false}:{direction:string;card?:boolean}){
 const debit=direction==='DEBIT',credit=direction==='CREDIT';
 const label=debit?(card?'Debit · Card charge':'Debit · Money out'):credit?(card?'Credit · Card credit':'Credit · Money in'):'Both debit and credit';
 return <span className={'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold '+(debit?'border-red-200 bg-red-50 text-red-700':credit?'border-emerald-200 bg-emerald-50 text-emerald-700':'border-gray-300 bg-gray-50 text-gray-700')}><span aria-hidden>{debit?'↗':credit?'↙':'↔'}</span>{label}</span>;
}
