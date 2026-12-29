export const SPENDING_CHANNELS={UPI:'UPI',DEBIT_CARD:'Debit cards',CREDIT_CARD_BILL:'Credit-card bills',BANK_TRANSFER:'Bank transfers',CASH:'Cash',UNMARKED:'Unmarked'} as const;
export type SpendingChannel=keyof typeof SPENDING_CHANNELS;
export function resolveSpendingChannel(row:any){
 const result=(channel:SpendingChannel,channelSource:string,channelReason:string)=>({channel,channelSource,channelReason});
 if(Object.hasOwn(SPENDING_CHANNELS,row.paymentChannelOverride))return result(row.paymentChannelOverride,'MANUAL','Your transaction-specific correction.');
 const category=row.effectiveTag?.category||row.category||row.auditLabel?.category;
 if(category==='CARD_PAYMENT')return result('CREDIT_CARD_BILL','CLASSIFICATION','Classified as a credit-card bill payment; counted once, regardless of the payment rail.');
 const narration=String(row.notes||row.description||'').normalize('NFKC').toLowerCase();
 if(/\bcredit[-\s]*card\s*(?:bill|payment|repayment)\b|\bcc\s*(?:bill|payment)\b|\bcard\s*bill\b/.test(narration))return result('CREDIT_CARD_BILL','NARRATION','Explicit card-bill payment marker. Category and channel are separate; review this interpretation.');
 if(/\bupi\b|\bvpa\b|\bupi[a-z]*\//.test(narration))return result('UPI','NARRATION','UPI or VPA marker in the bank narration.');
 if(/\batm\b|\bnfs\b|\batw\b|\bnwd\b|\bcwdr\b|\bcash\s*(?:withdrawal|withdrawn|wdl|withdraw|payment)\b|\bcash[- /]wd\b/.test(narration))return result('CASH','NARRATION','Cash or ATM withdrawal marker. This does not identify how withdrawn cash was later spent.');
 if(row.paymentInstrument?.kind==='DEBIT_CARD')return result('DEBIT_CARD','INSTRUMENT','Linked to a debit-card instrument.');
 if(/\bpos\b|\bvps\b|\becom\b|\be-commerce\b|\bdebit\s*card\b|\bcard\s*purchase\b/.test(narration))return result('DEBIT_CARD','NARRATION','POS, e-commerce or debit-card purchase marker; review ambiguous narrations.');
 if(/\bneft\b|\bimps\b|\brtgs\b|\bnach\b|\becs\b|\bach\b|\bnet\s*banking\b|\binb\b|\bcheque\b|\bchq\b/.test(narration))return result('BANK_TRANSFER','NARRATION','Bank transfer, direct debit or cheque marker.');
 return result('UNMARKED','UNMARKED','No reliable payment-channel evidence. Merchant names alone do not identify the channel.');
}
