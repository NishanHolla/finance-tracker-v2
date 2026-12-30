export const TAG_KINDS = {
 INCOME:'Income / salary', SAVINGS:'Savings', INVESTMENT:'Investment (stocks, gold, funds…)',
 SPENDING:'Spending / expense refund', TRANSFER:'Transfers (outside income and spending)', TAX:'Tax payment', CARD_PAYMENT:'Credit-card bill payment',
 LOAN_PRINCIPAL:'Loan repayment', IGNORE:'Explicitly excluded',
} as const;
export const MAIN_CATEGORIES={INCOME:'Income',SPENDING:'Spending',SAVINGS:'Savings',INVESTMENT:'Investments',TRANSFER:'Transfers'} as const;
export const SUBCATEGORIES={
 INCOME:['Salary','Internship','Bonus and benefits','Cashback and rewards','Freelance and consulting','Business income','Interest','Dividends','Rental income','Pension','Royalties','Gifts and inheritance','Government benefits','Stocks sale proceeds','Gold sale proceeds','Real estate sale proceeds','Other asset sale proceeds','Other income'],
 SPENDING:['Housing','Groceries','Dining','Food delivery','Transport','Fuel','Entertainment','Shopping','Utilities','Subscriptions','Health','Insurance','Travel','Education','Gifts','Family support','Childcare','Pets','Personal care','Business expenses','Charity','Bank fees','Tax','Card bills','Loan repayments','Other spending'],
 SAVINGS:['Savings','Emergency fund','Fixed deposits','Recurring deposits','Provident fund','Pension contributions','Other savings'],
 INVESTMENT:['Stocks','Gold','Mutual funds','ETFs','Bonds','Real estate','International investments','Crypto assets','Business investment','Other investments'],
 TRANSFER:['Own-account transfer','Cash withdrawal','Cash deposit','Money lent','Loan received','Loan principal recovered','Reimbursement','Other transfers'],
} as const;
const COLORS:Record<string,string>={INCOME:'#10b981',SPENDING:'#ef4444',SAVINGS:'#3b82f6',INVESTMENT:'#a855f7',TRANSFER:'#64748b'};
export const DEFAULT_TAGS=Object.entries(SUBCATEGORIES).flatMap(([kind,names])=>names.map(name=>({name,kind,color:COLORS[kind]})));
export function isStandardTag(tag:{name:string;kind:string}){return DEFAULT_TAGS.some(t=>t.kind===tag.kind&&t.name===tag.name);}
export const normalizeNarration = (value:string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function tagAcceptsDirection(kind:string,direction:string) {
 if(kind==='INCOME')return direction==='CREDIT';
 if(['TAX','CARD_PAYMENT','LOAN_PRINCIPAL'].includes(kind))return direction==='DEBIT';
 return true;
}
export function kindCategory(kind:string,direction:string) {
 return kind==='SPENDING'?(direction==='CREDIT'?'REFUND':'EXPENSE'):kind;
}
