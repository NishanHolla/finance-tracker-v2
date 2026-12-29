export const TAG_KINDS = {
 INCOME:'Income / salary', SAVINGS:'Savings', INVESTMENT:'Investment (stocks, gold, funds…)',
 SPENDING:'Spending / expense refund', TAX:'Tax payment', CARD_PAYMENT:'Credit-card bill payment',
 LOAN_PRINCIPAL:'Loan repayment', IGNORE:'Explicitly excluded',
} as const;
export const DEFAULT_TAGS = [
 {name:'Salary',kind:'INCOME',color:'#10b981'}, {name:'Other income',kind:'INCOME',color:'#14b8a6'},
 {name:'Savings',kind:'SAVINGS',color:'#06b6d4'}, {name:'Stocks',kind:'INVESTMENT',color:'#8b5cf6'},
 {name:'Gold',kind:'INVESTMENT',color:'#d97706'}, {name:'Mutual funds',kind:'INVESTMENT',color:'#a855f7'},
 {name:'Housing',kind:'SPENDING',color:'#6366f1'}, {name:'Groceries',kind:'SPENDING',color:'#84cc16'},
 {name:'Dining',kind:'SPENDING',color:'#f97316'}, {name:'Transport',kind:'SPENDING',color:'#0ea5e9'},
 {name:'Shopping',kind:'SPENDING',color:'#ec4899'}, {name:'Utilities',kind:'SPENDING',color:'#f59e0b'},
 {name:'Subscriptions',kind:'SPENDING',color:'#a78bfa'}, {name:'Health',kind:'SPENDING',color:'#ef4444'},
 {name:'Travel',kind:'SPENDING',color:'#22c55e'}, {name:'Education',kind:'SPENDING',color:'#0891b2'},
 {name:'Gifts',kind:'SPENDING',color:'#e879f9'}, {name:'Other spending',kind:'SPENDING',color:'#64748b'},
 {name:'Tax',kind:'TAX',color:'#f59e0b'}, {name:'Card bills',kind:'CARD_PAYMENT',color:'#ec4899'},
 {name:'Loan repayments',kind:'LOAN_PRINCIPAL',color:'#78716c'},
];
export const normalizeNarration = (value:string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function tagAcceptsDirection(kind:string,direction:string) {
 if(kind==='INCOME')return direction==='CREDIT';
 if(['TAX','CARD_PAYMENT','LOAN_PRINCIPAL'].includes(kind))return direction==='DEBIT';
 return true;
}
export function kindCategory(kind:string,direction:string) {
 return kind==='SPENDING'?(direction==='CREDIT'?'REFUND':'EXPENSE'):kind;
}
