export type AccountSuggestion={accountId:number;bank:string;productName:string;kind:string;displayName:string;network?:string|null};
const BANKS=['Axis Bank','Bank of Baroda','Canara Bank','DCB Bank','Federal Bank','HDFC Bank','HSBC','ICICI Bank','IDFC FIRST Bank','IndusInd Bank','Karnataka Bank','Kotak Mahindra Bank','Punjab National Bank','State Bank of India','Union Bank of India','YES Bank'];
const PRODUCTS:Record<string,string[]>={BANK_ACCOUNT:['Savings Account','Salary Account','Current Account','NRE Savings Account','NRO Savings Account'],CREDIT_CARD:['Credit Card'],LOAN:['Home Loan','Personal Loan','Education Loan','Vehicle Loan'],DEMAT:['Demat Account'],WALLET:['Wallet'],GOLD:['Gold coins','Gold bars','Gold jewellery'],FD:['Fixed Deposit','Tax-saving Fixed Deposit']};
const normalize=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
const aliases:Record<string,string>={sbi:'state bank of india',hdfc:'hdfc bank',icici:'icici bank',axis:'axis bank',kotak:'kotak mahindra bank','kotak bank':'kotak mahindra bank',idfc:'idfc first bank','idfc first':'idfc first bank',union:'union bank of india','union bank':'union bank of india',dcb:'dcb bank',hsbc:'hsbc','hsbc bank':'hsbc',federal:'federal bank',karnataka:'karnataka bank'};
export const providerKey=(value:string)=>aliases[normalize(value)]||normalize(value);
function unique(values:string[],keyFor:(value:string)=>string=normalize){const seen=new Set<string>();return values.filter(value=>{const key=keyFor(value);if(!key||seen.has(key))return false;seen.add(key);return true;});}
export function providerSuggestions(kind:string,saved:AccountSuggestion[]){
 const existing=saved.filter(item=>item.kind===kind).map(item=>item.bank);
 const defaults=['BANK_ACCOUNT','CREDIT_CARD','LOAN','FD'].includes(kind)?BANKS:kind==='DEMAT'?['Zerodha','Groww','Upstox']:kind==='WALLET'?['Amazon Pay','Paytm','PhonePe']:kind==='GOLD'?['Self / family','Jeweller']:[];
 return unique([...existing,...defaults],providerKey);
}
export function productSuggestions(kind:string,bank:string,saved:AccountSuggestion[]){
 return unique([...saved.filter(item=>item.kind===kind&&providerKey(item.bank)===providerKey(bank)).map(item=>item.productName),...(PRODUCTS[kind]||[])]);
}
export function matchingProviders(options:string[],query:string){const key=providerKey(query);return options.filter(option=>!normalize(query)||providerKey(option).includes(key)||normalize(option).includes(normalize(query)));}
export function matchingProducts(options:string[],query:string){return options.filter(option=>!normalize(query)||normalize(option).includes(normalize(query)));}
export function matchingAccounts(kind:string,bank:string,product:string,saved:AccountSuggestion[],excludeId?:number){return saved.filter(item=>item.accountId!==excludeId&&item.kind===kind&&providerKey(item.bank)===providerKey(bank)&&normalize(item.productName)===normalize(product));}
export function suggestedAccountName(bank:string,product:string){return bank.trim()&&product.trim()?`${bank.trim()} · ${product.trim()}`:'';}
