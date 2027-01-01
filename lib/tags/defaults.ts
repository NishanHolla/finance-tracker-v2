export const AUTOMATION_VERSION = 'india-2027-01-01.2';
export type AutomaticTag = {kind:string;name:string;reason:string;eventType?:string;version?:string};
const result=(kind:string,name:string,reason:string,eventType?:string):AutomaticTag=>({kind,name,reason,eventType,version:AUTOMATION_VERSION});
const compact=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');

/** Interpret accounting events before merchant brands; routing providers are not merchants. */
export function automaticTag(description:string,direction:string,source='BANK'):AutomaticTag|null {
 const text=description.normalize('NFKC').toLowerCase(),c=compact(text);
 if(source==='CARD'&&/principalamountamortization|emiconversioncreditadjustment/.test(c))return result('TRANSFER','Other transfers','EMI principal/conversion adjustment, not a new purchase','EMI_ADJUSTMENT');
 if(/cashbackreversal|cbreversal|cashback.*clawback|adj\d+swiggy/.test(c))return direction==='CREDIT'?result('INCOME','Cashback and rewards','Reward credit adjustment, not a merchant refund','REWARD_ADJUSTMENT'):result('SPENDING','Other spending','Reward adjustment, not a merchant purchase','REWARD_ADJUSTMENT');
 if(direction==='CREDIT'){
  if(/cashback|rewardspayout|rewardscredit|swiggyorngecb/.test(c)&&!c.includes('reversal'))return result('INCOME','Cashback and rewards','Explicit cashback or rewards','REWARD');
  if(source==='BANK'&&(/monthlysavingsinterestcredit|interestcredited|creditinterest|interestpaidtill|int\.pd:/.test(text.replace(/\s+/g,''))||/\bsb\s*int\b|\bint\s+paid\b/.test(text)))return result('INCOME','Interest','Explicit savings interest');
  if(/annualfeewaiver|igstrefund|igstreversal|redemptionfeereversal|surchargewaiver|feerefund|feereversal/.test(c))return result('SPENDING','Bank fees','Reversal of a bank/card fee','REFUND');
  if(/fdprematprincipal|fixeddepositmaturityprincipal/.test(c))return result('SAVINGS','Fixed deposits','Returned deposit principal, not earnings','PRINCIPAL_RETURN');
  if(source==='BANK'&&/\b(?:salary|payroll|stipend)\b/.test(text))return result('INCOME',/stipend/.test(text)?'Internship':'Salary','Explicit payroll narration');
 }
 if(direction==='DEBIT'){
  if(/\bmutual fund\b|\bsip purchase\b/.test(text))return result('INVESTMENT','Mutual funds','Explicit mutual-fund purchase');
  if(/\bincome tax\b|\badvance tax\b|\bself assessment tax\b|\bcbdt\b/.test(text))return result('SPENDING','Tax','Explicit tax payment');
  if(/fdbooking|fixeddepositbooking|fdthrough/.test(c))return result('SAVINGS','Fixed deposits','Explicit fixed-deposit booking');
  if(/bankcharges|servicecharges|smscharges|programfee|annualfee|joiningfee|forexmarkup|forgncurrmarkup|manwlltfees|emiprocessingfee|fuelsurcharge|interestamountamortization/.test(c)||source==='CARD'&&/^(igst|cgst|sgst)\b/.test(text))return result('SPENDING','Bank fees','Explicit bank/card charge');
 }
 // Credit brands alone do not prove refunds. Explicit refund markers may use the merchant category.
 if(direction!=='DEBIT'&&!/\brefund\b|\bmerchant reversal\b|visa[- ]?\s*refund/.test(text))return null;
 const catalog:[RegExp,string][]=[
  [/instamart|swiggystores|blinkit|blinkcommerce|zepto|bigbasket|dmart|simplinamdhari|royalmart/,'Groceries'],
  [/dineout|swiggydiner|districtdinn?ing|mcdonald|dominos|jubilantfoodwork|rameshwaramcafe|annakuteera|anandsweet|chaipoint|chaigur|hotbread|cafecoffeeday|coffeebeantealeave|californiaburrito|kushifoods|thecoffeebrewery|nandhanapalace/,'Dining'],
  [/districtmovieticket|bookmyshow|bigtreeentertain|cinepolis|cinemas|ushakironmovies|googleplay/,'Entertainment'],
  [/swiggy|zomato/,'Food delivery'],
  [/netflix|spotify|hotstar|jiocinema|youtubepremium/,'Subscriptions'],
  [/uberindia|olacabs|rapido|nammayatri|bmrcl|bmrc|bmtc|nammametro/,'Transport'],
  [/petrol|fuelstation|fillingstation|hppay|indianoil|hindustanpetroleum|bharatpetroleum/,'Fuel'],
  [/irctc|indigo|airindia|makemytrip|cleartrip|redbus|goibibo|oyorooms/,'Travel'],
  [/bescom|bwssb|reliancejio|electricitybill|broadbandbill/,'Utilities'],
  [/apollopharmacy|pharmeasy|tata1mg|medplus/,'Health'],
  [/policybazaar|insurancepremium/,'Insurance'],
  [/myntra|flipkart|ajio|lifestyleintern|landmarkonline|wwwclovia|lenskart|amazonseller|amazondebitcard/,'Shopping'],
  [/greensunisex|unisexsalon/,'Personal care'],
 ];
 let category=catalog.find(([pattern])=>pattern.test(c))?.[1];
 if(!category&&/\b(?:pvr|inox)\b/.test(text))category='Entertainment';
 // Strip VPAs before testing telco names: @mairtel does not mean an Airtel bill.
 if(!category&&/\b(?:airtel|jio)\b/.test(text.replace(/[\w.-]+@[\w.-]+/g,'')))category='Utilities';
 if(!category)return null;
 return result('SPENDING',category,`Recognised Indian merchant → ${category}`,direction==='CREDIT'?'REFUND':'PURCHASE');
}
