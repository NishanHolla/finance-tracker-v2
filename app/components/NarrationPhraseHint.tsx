'use client';
import {phraseHasChangingReference,suggestedPhrase} from '@/lib/tags/suggestions';
import {normalizeNarration} from '@/lib/tags/constants';
export default function NarrationPhraseHint({phrase,matches,onUse}:{phrase:string;matches?:number;onUse:(phrase:string)=>void}){
 const reference=phraseHasChangingReference(phrase),suggestion=suggestedPhrase(phrase);
 if(!reference&&matches!==1)return null;
 return <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="status"><p>{reference?'This phrase includes numbers or dates that may change with each payment. Only narrations containing the whole phrase will match.':'This phrase currently matches only one entry. For recurring payments, use the stable employer or merchant name.'}</p>{suggestion&&suggestion!==normalizeNarration(phrase)&&<button type="button" onClick={()=>onUse(suggestion)} className="rounded border border-amber-400 px-3 py-2 font-semibold">Use “{suggestion}”</button>}</div>;
}
