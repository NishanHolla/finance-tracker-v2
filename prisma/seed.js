import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {Pool} from 'pg';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const pool=new Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000});
const prisma=new PrismaClient({adapter:new PrismaPg(pool)});
const today=new Date();today.setUTCHours(0,0,0,0);
const start=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-17,1));
const date=(month,day=1)=>new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+month,day));
const iso=value=>value.toISOString().slice(0,10);
const fingerprint=(timestamp,direction,amount,description)=>'txid_'+createHash('sha256').update(`${iso(timestamp)}|${direction}|${Number(amount).toFixed(2)}|${description.toLowerCase().replace(/[^a-z0-9]/g,'')}`).digest('hex').slice(0,16);

// Original text-only PDFs generated locally for import practice and audit attachments.
function pdf(lines){
 const escaped=s=>s.replace(/([\\()])/g,'\\$1');
 const pages=[];for(let i=0;i<lines.length;i+=43)pages.push(lines.slice(i,i+43));
 const objects=['','','<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];const kids=[];
 for(const page of pages){const id=objects.length+1;kids.push(`${id} 0 R`);const stream=page.map((text,i)=>`BT /F1 10 Tf 1 0 0 1 30 ${770-i*17} Tm (${escaped(text)}) Tj ET`).join('\n')+'\n';objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1200 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id+1} 0 R >>`);objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);}
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';objects[1]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
 let out='%PDF-1.4\n';const offsets=[0];objects.forEach((object,i)=>{offsets.push(Buffer.byteLength(out));out+=`${i+1} 0 obj\n${object}\nendobj\n`;});const xref=Buffer.byteLength(out);out+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('');out+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(out);
}
async function seed(){
 if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL before seeding.');
 const demo=await prisma.user.upsert({where:{email:'demo@finance-tracker.invalid'},update:{name:'Demo — sample finances',kind:'OTHER'},create:{email:'demo@finance-tracker.invalid',name:'Demo — sample finances',kind:'OTHER'}});
 const userId=demo.id;
 const result=await prisma.$transaction(async tx=>{
  const bank=await tx.bank.upsert({where:{name:'Demo Bank (fictional)'},update:{},create:{name:'Demo Bank (fictional)',shortName:'DEMO'}});
  const accounts={};
  async function account(key,name,type,opening,extra={},provider=bank){
   const product=await tx.accountProduct.upsert({where:{bankId_name:{bankId:provider.id,name:'Demo '+type}},update:{},create:{bankId:provider.id,name:'Demo '+type,type,...(type==='CREDIT_CARD'?{network:'RUPAY',annualFee:'500'}:{})}});
   const values={nickname:name,openingBalance:String(opening),openedOn:start,...extra};
   const a=await tx.financialAccount.upsert({where:{userId_productId_maskedNumber:{userId,productId:product.id,maskedNumber:key}},create:{userId,productId:product.id,maskedNumber:key,...values},update:values});accounts[key]=a;return a;
  }
  const main=await account('DEMO-MAIN','Demo Salary & Daily Spending','SAVINGS',145000);
  const savings=await account('DEMO-SAVE','Demo Emergency Savings','CURRENT',55000);
  const practice=await account('DEMO-PRACTICE','Demo Import Practice','SAVINGS',10000);
  const wallet=await account('DEMO-WALLET','Demo Cash Wallet','WALLET',1500);
  const card=await account('DEMO-CARD','Demo Everyday Card','CREDIT_CARD',12000,{creditLimit:'150000',statementDay:8,dueDay:28});
  const secondBank=await tx.bank.upsert({where:{name:'Demo River Bank (fictional)'},update:{},create:{name:'Demo River Bank (fictional)',shortName:'RIVER'}});
  const bills=await account('DEMO-BILLS','Demo Bills & Shopping','SAVINGS',45000,{},secondBank);
  const rewardsAccount=await account('DEMO-REWARDS','Demo Rewards Card','CREDIT_CARD',0,{creditLimit:'250000',statementDay:12,dueDay:2},secondBank);
  const travelAccount=await account('DEMO-TRAVEL-CARD','Demo Travel Card (closed)','CREDIT_CARD',0,{creditLimit:'100000',isActive:false,closedOn:date(13,28)},secondBank);
  const instruments={};
  async function instrument(key,account,kind,name,lastFour,network,benefits,isActive=true){
   const old=await tx.paymentInstrument.findFirst({where:{userId,accountId:account.id,lastFour,kind}});
   const data={name,kind,accountId:account.id,lastFour,network,benefits,notes:'FICTIONAL DEMO CARD. Benefits are invented for interface testing, not an issuer offer.',isActive};
   instruments[key]=old?await tx.paymentInstrument.update({where:{id:old.id},data}):await tx.paymentInstrument.create({data:{userId,...data}});
  }
  await instrument('daily',main,'DEBIT_CARD','Demo Everyday Visa Debit','1001','Visa','Sample: everyday purchases, ATM access; illustrative monthly rewards cap.');
  await instrument('premium',main,'DEBIT_CARD','Demo Premium RuPay Debit','1002','RuPay','Sample: lounge eligibility after a spend threshold; illustrative annual fee waiver.');
  await instrument('savings',savings,'DEBIT_CARD','Demo Savings Mastercard Debit','2001','Mastercard','Sample: emergency access and merchant discounts.');
  await instrument('shopping',bills,'DEBIT_CARD','Demo River Shopping Debit','3001','Visa','Sample: grocery cashback with a monthly cap and excluded merchants.');
  await instrument('everydayCredit',card,'CREDIT_CARD','Demo Everyday RuPay Credit','4001','RuPay','Sample: UPI rewards, category caps and annual-fee waiver threshold.');
  await instrument('rewardsCredit',rewardsAccount,'CREDIT_CARD','Demo River Rewards Credit','5001','Visa','Sample: online-shopping cashback and utility exclusions.');
  await instrument('travelCredit',travelAccount,'CREDIT_CARD','Demo Travel Mastercard Credit','6001','Mastercard','Sample: travel points and lounge access; closed historical card.',false);
  const loan=await account('DEMO-LOAN','Demo Education Loan','LOAN',45000,{interestRate:'8.5'});
  const demat=await account('DEMO-DEMAT','Demo Portfolio','DEMAT',0,{currentBalance:'88500'});
  const gold=await account('DEMO-GOLD','Demo Gold — 12.5g','GOLD',0,{grams:'12.5',currentBalance:'113750'});
  const fd=await account('DEMO-FD','Demo Fixed Deposit','FD',0,{currentBalance:'150000',interestRate:'7.1',maturityDate:new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+6,1))});
  await account('DEMO-CLOSED','Demo Closed Savings','SAVINGS',0,{isActive:false,closedOn:date(8,20)});
  await tx.goldRate.upsert({where:{id:userId},create:{id:userId,perGram:'9100'},update:{perGram:'9100'}});
  const merchantIds=new Map();
  async function merchant(name,category){
   const key=name+'|'+category;if(merchantIds.has(key))return merchantIds.get(key);
   const group=await tx.merchantCategory.upsert({where:{name:category},update:{},create:{name:category}});
   const m=await tx.merchant.upsert({where:{userId_name:{userId,name}},create:{userId,name,categoryId:group.id},update:{categoryId:group.id}});merchantIds.set(key,m.id);return m.id;
  }
  const totals=new Map([[main.id,0],[savings.id,0],[practice.id,0],[bills.id,0]]);let totalEmployeePF=0,totalEmployerPF=0;
  let count=0,investmentContributions=0;const bankRows=[];const flowLabels=new Map();
  async function entry(accountId,timestamp,amount,direction,narration,classification='UNCLASSIFIED',category=null,merchantName=null,transferGroup=null,paymentInstrumentId=null){
   if(timestamp>today)return;
   const notes='DEMO · '+narration,key=fingerprint(timestamp,direction,amount,notes);
   const merchantId=merchantName?await merchant(merchantName,category||classification):null;
   const values={accountId,timestamp,amount:String(amount),direction,currency:'INR',status:'POSTED',notes,source:'BANK_STATEMENT',referenceId:key,transferGroup,merchantId,paymentInstrumentId};
   bankRows.push({...values,importKey:key});flowLabels.set(key,{category:classification,spendingCategory:category});
   if(classification==='INVESTMENT'&&direction==='DEBIT')investmentContributions+=amount;
   totals.set(accountId,(totals.get(accountId)||0)+(direction==='CREDIT'?amount:-amount));count++;
  }
  for(let month=0;month<18;month++){
   const raised=month>=9,gross=raised?125000:112000,tax=raised?18000:15000,pf=raised?6500:6000,other=raised?1000:0;
   if(date(month,1)<=today){totalEmployeePF+=pf;totalEmployerPF+=pf;}
   await entry(main.id,date(month,1),gross-tax-pf-other,'CREDIT','Salary from Demo Studio','INCOME',null,'Demo Studio');
   await entry(main.id,date(month,3),18500,'DEBIT','Monthly rent','EXPENSE','Housing','Demo Home Rent');
   await entry(main.id,date(month,6),899,'DEBIT','Home internet','EXPENSE','Utilities','Demo Fibre Internet');
   await entry(main.id,date(month,10),299,'DEBIT','Streaming membership','EXPENSE','Subscriptions','Demo Stream');
   await entry(main.id,date(month,11),499,'DEBIT','Music membership','EXPENSE','Subscriptions','Demo Music');
   await entry(main.id,date(month,12),month>=12?329:249,'DEBIT','Cloud storage','EXPENSE','Subscriptions','Demo Cloud');
   await entry(main.id,date(month,14),1350+(month%5)*180,'DEBIT','Electricity bill','EXPENSE','Utilities','Demo Electricity');
   await entry(main.id,date(month,15),3600+(month%3)*400,'DEBIT','Card bill paid','CARD_PAYMENT',null,'Demo Card Payment');
   await entry(main.id,date(month,17),15000,'DEBIT','Monthly index fund purchase','INVESTMENT',null,'Demo Investing');
   const group='demo-savings-'+iso(date(month));
   await entry(main.id,date(month,4),10000,'DEBIT','Transfer to own savings UTR '+String(910000000000+month),'TRANSFER',null,null,group);
   await entry(savings.id,date(month,4),10000,'CREDIT','Transfer from own salary UTR '+String(910000000000+month),'TRANSFER',null,null,group);
   await entry(savings.id,date(month,26),450+(month%4)*25,'CREDIT','Savings interest','INCOME',null,'Demo Bank Interest');
   for(const d of [5,13,21,27])await entry(main.id,date(month,d),1250+((month*11+d)%6)*135,'DEBIT','Groceries at neighbourhood market','EXPENSE','Groceries','Demo Fresh Market');
   for(let d=1;d<=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+month+1,0)).getUTCDate();d++)if([0,6].includes(date(month,d).getUTCDay()))await entry(main.id,date(month,d),month<9?650:1100,'DEBIT','Weekend dining','EXPENSE','Dining','Demo Weekend Kitchen');
   for(const d of [2,5,9,12,16,19,23,26])await entry(main.id,date(month,d),180+(month%3)*25,'DEBIT','Coffee stop','EXPENSE','Dining','Demo Coffee Corner');
   for(const d of [3,8,15,22])await entry(main.id,date(month,d),280+(d%3)*60,'DEBIT','Cab ride','EXPENSE','Transport','Demo City Cabs');
   if(month%3===1)await entry(main.id,date(month,19),3500+month*140,'DEBIT','Clothing and home shopping','EXPENSE','Shopping','Demo Home & Style');
   if(month===5||month===14){await entry(main.id,date(month,18),26000+(month===14?18000:0),'DEBIT','Holiday flights and hotel','EXPENSE','Travel','Demo Travel');}
   if(month===8||month===15)await entry(main.id,date(month,20),4200,'DEBIT','Dental visit','EXPENSE','Health','Demo Dental');
   if(month===10)await entry(main.id,date(month,24),1250,'CREDIT','Returned clothing refund','REFUND','Shopping','Demo Home & Style');
   if(month===11){await entry(main.id,date(month,2),10000,'CREDIT','Annual bonus net of tax','INCOME',null,'Demo Studio');}
   const funding='demo-bills-funding-'+iso(date(month));
   await entry(main.id,date(month,2),22000,'DEBIT','Transfer to own River account','TRANSFER',null,null,funding);
   await entry(bills.id,date(month,2),22000,'CREDIT','Transfer from own salary account','TRANSFER',null,null,funding);
   await entry(bills.id,date(month,7),3200+(month%4)*625,'DEBIT','River rewards card bill','CARD_PAYMENT',null,null,null,instruments.rewardsCredit.id);
   if(month%3===0)await entry(main.id,date(month,18),1800+month*95,'DEBIT','River rewards partial card payment','CARD_PAYMENT',null,null,null,instruments.rewardsCredit.id);
   if(month<13)await entry(bills.id,date(month,16),1200+(month%5)*450,'DEBIT','Travel card bill historical','CARD_PAYMENT',null,null,null,instruments.travelCredit.id);
   if(month%4===2)await entry(bills.id,date(month,22),950+month*45,'DEBIT','Unassigned card bill for review','CARD_PAYMENT');
   await entry(bills.id,date(month,9),2100+(month%6)*210,'DEBIT','Groceries with River debit card','EXPENSE','Groceries',null,null,instruments.shopping.id);
   await entry(bills.id,date(month,20),850+(month%4)*175,'DEBIT','Cinema and live entertainment','EXPENSE','Entertainment',null,null,instruments.shopping.id);
   if(month%3===2)await entry(main.id,date(month,24),4500,'DEBIT','Gold purchase from Demo Bullion','INVESTMENT','Gold');
   if(month%2===0)await entry(main.id,date(month,25),3500,'DEBIT','Emergency savings allocation','SAVINGS','Emergency fund');
   if(month%3===1)await entry(savings.id,date(month,19),750,'DEBIT','Health purchase from emergency account','EXPENSE','Health',null,null,instruments.savings.id);
   if(month%4===1)await entry(bills.id,date(month,21),450,'CREDIT','Grocery refund on River debit','REFUND','Groceries');
   if(month%3===0)await entry(main.id,date(month,28),750+month*30,'CREDIT','Dividend from Demo Shares','INCOME','Dividends');
   if(month%6===2)await entry(bills.id,date(month,25),5000,'CREDIT','Freelance project receipt','INCOME','Freelance and consulting');
   if(month>=15)await entry(bills.id,date(month,13),429,'DEBIT','Unmarked new merchant to classify');
   // Explicit channel markers are bank-narration fixtures; corrections remain user-owned metadata.
   await entry(main.id,date(month,5),620+(month%4)*85,'DEBIT','CHANNEL PRACTICE / UPI/P2M/demo-tiffin/meal','EXPENSE','Dining');
   await entry(bills.id,date(month,8),1350+(month%5)*110,'DEBIT','CHANNEL PRACTICE / VPA/demo-fresh/groceries','EXPENSE','Groceries');
   await entry(main.id,date(month,9),2100+(month%3)*250,'DEBIT','CHANNEL PRACTICE / NEFT/demo-learning/course','EXPENSE','Education');
   await entry(bills.id,date(month,12),775+(month%4)*90,'DEBIT','CHANNEL PRACTICE / IMPS/demo-repairs/service','EXPENSE','Housing');
   await entry(main.id,date(month,14),2400+(month%3)*350,'DEBIT','CHANNEL PRACTICE / ATM cash withdrawal for petty expenses','EXPENSE','Other spending');
   await entry(bills.id,date(month,18),680+(month%4)*125,'DEBIT','CHANNEL PRACTICE / POS/demo-pharmacy/purchase','EXPENSE','Health',null,null,instruments.shopping.id);
   if(month%3===0){
    await entry(main.id,date(month,6),180,'CREDIT','CHANNEL PRACTICE / UPI/P2M/demo-tiffin/refund','REFUND','Dining');
    await entry(main.id,date(month,10),450,'CREDIT','CHANNEL PRACTICE / NEFT/demo-learning/refund','REFUND','Education');
    await entry(bills.id,date(month,19),230,'CREDIT','CHANNEL PRACTICE / POS/demo-pharmacy/refund','REFUND','Health',null,null,instruments.shopping.id);
   }
   if(month%4===1)await entry(main.id,date(month,15),600,'CREDIT','CHANNEL PRACTICE / ATM partial withdrawal reversal','REFUND','Other spending');
   if(month>=15){
    // Intentionally conflicting or incomplete narrations. Expected corrections are documented separately
    // so the instruction text itself does not accidentally determine the detected channel.
    await entry(main.id,date(month,20),410,'DEBIT','CHANNEL PRACTICE / REVIEW A / NEFT UPI Stationery merchant','EXPENSE','Shopping');
    await entry(bills.id,date(month,21),1250,'DEBIT','CHANNEL PRACTICE / REVIEW B / POS tuition reference / net banking confirmed','EXPENSE','Education');
    await entry(main.id,date(month,22),560,'DEBIT','CHANNEL PRACTICE / REVIEW C / NEFT ATM Cafe venue booking','EXPENSE','Entertainment');
    await entry(bills.id,date(month,23),890,'DEBIT','CHANNEL PRACTICE / REVIEW D / NEFT Bookshop terminal receipt','EXPENSE','Shopping');
    await entry(main.id,date(month,24),275,'DEBIT','CHANNEL PRACTICE / REVIEW E / Market receipt 77','EXPENSE','Groceries');
    await entry(bills.id,date(month,25),345,'DEBIT','CHANNEL PRACTICE / REVIEW F / Merchant settlement reference K9','EXPENSE','Dining');
   }
   if(month%6===0){
    const channelTransfer='demo-channel-transfer-'+iso(date(month));
    await entry(main.id,date(month,26),1250,'DEBIT','CHANNEL PRACTICE / UPI own account transfer','TRANSFER',null,null,channelTransfer);
    await entry(savings.id,date(month,26),1250,'CREDIT','CHANNEL PRACTICE / UPI own account receipt','TRANSFER',null,null,channelTransfer);
    await entry(main.id,date(month,27),1500,'DEBIT','CHANNEL PRACTICE / NEFT additional equity investment','INVESTMENT','Stocks');
   }
   if(month>=12)await entry(main.id,date(month,23),2500,'DEBIT','Education loan principal','LOAN_PRINCIPAL',null,'Demo Education Loan');
  }
  await entry(main.id,date(16,24),3000,'DEBIT','Advance tax payment','TAX',null,'Demo Tax');
  await entry(main.id,date(16,25),3200,'DEBIT','Transfer narration awaiting review');
  await entry(savings.id,date(16,26),3200,'CREDIT','Incoming narration awaiting review');
  await entry(main.id,date(17,9),2450,'DEBIT','Unrecognised merchant — review this row');
  await entry(main.id,date(17,16),1750,'CREDIT','Unexplained incoming payment — review this row');
  for(const row of bankRows){
   if(row.notes.includes('CHANNEL PRACTICE')||row.paymentInstrumentId||row.direction!=='DEBIT'||row.transferGroup)continue;
   const label=flowLabels.get(row.importKey);
   if(label.category==='CARD_PAYMENT'&&row.notes==='DEMO · Card bill paid'&&row.timestamp.getUTCMonth()%5!==0)row.paymentInstrumentId=instruments.everydayCredit.id;
   else if(['EXPENSE'].includes(label.category)&&row.accountId===main.id)row.paymentInstrumentId=row.timestamp.getUTCDate()%2?instruments.daily.id:instruments.premium.id;
  }
  await tx.transaction.createMany({data:bankRows,skipDuplicates:true});
  for(const instrument of Object.values(instruments)){
   const keys=bankRows.filter(row=>row.paymentInstrumentId===instrument.id).map(row=>row.importKey);
   if(keys.length)await tx.transaction.updateMany({where:{account:{userId},source:'BANK_STATEMENT',importKey:{in:keys}},data:{paymentInstrumentId:instrument.id}});
  }
  const imported=await tx.transaction.findMany({where:{accountId:{in:[main.id,savings.id,practice.id,bills.id]},importKey:{in:[...flowLabels.keys()]}},select:{id:true,importKey:true}});
  await tx.auditTransactionLabel.createMany({data:imported.map(t=>({transactionId:t.id,...flowLabels.get(t.importKey)})),skipDuplicates:true});
  await tx.transaction.upsert({where:{accountId_importKey:{accountId:main.id,importKey:'demo-pending'}},create:{accountId:main.id,importKey:'demo-pending',amount:'999',direction:'DEBIT',timestamp:today,status:'PENDING',source:'BANK_STATEMENT',notes:'DEMO · Pending debit excluded from balances'},update:{}});
  await tx.transaction.upsert({where:{accountId_importKey:{accountId:main.id,importKey:'demo-legacy'}},create:{accountId:main.id,importKey:'demo-legacy',amount:'555',direction:'DEBIT',timestamp:date(3,5),status:'POSTED',source:'LEGACY',notes:'DEMO · Old manual record, excluded from verified bank balances'},update:{}});
  // Narration rules are dynamic; individual selections demonstrate exceptions.
  const demoTags={};
  for(const definition of [{name:'Salary',kind:'INCOME',color:'#10b981'},{name:'Stocks',kind:'INVESTMENT',color:'#8b5cf6'},{name:'Dining',kind:'SPENDING',color:'#f97316'},{name:'Entertainment',kind:'SPENDING',color:'#ec4899'},{name:'Mutual funds',kind:'INVESTMENT',color:'#a855f7'},{name:'Card bills',kind:'SPENDING',color:'#ef4444'},{name:'Savings',kind:'SAVINGS',color:'#06b6d4'},{name:'Gold',kind:'INVESTMENT',color:'#d97706'}])demoTags[definition.name]=await tx.tag.upsert({where:{userId_name:{userId,name:definition.name}},create:{userId,...definition},update:{}});
  for(const [phrase,tagName,direction] of [['Salary from Demo Studio','Salary','CREDIT'],['Monthly index fund purchase','Mutual funds','DEBIT'],['Coffee stop','Dining','DEBIT'],['Transfer to own savings','Savings','DEBIT']]){
   const normalizedPhrase=phrase.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
   await tx.narrationTagRule.upsert({where:{userId_normalizedPhrase_direction:{userId,normalizedPhrase,direction}},create:{userId,tagId:demoTags[tagName].id,phrase,normalizedPhrase,direction,enabled:true},update:{tagId:demoTags[tagName].id}});
  }
  const coffeeKeys=bankRows.filter(r=>r.notes.includes('Coffee stop')).slice(0,2).map(r=>r.importKey);
  for(let index=0;index<coffeeKeys.length;index++){const row=imported.find(r=>r.importKey===coffeeKeys[index]);if(row)await tx.transactionTagSelection.upsert({where:{transactionId:row.id},create:{transactionId:row.id,tagId:index===0?demoTags['Dining'].id:null},update:{tagId:index===0?demoTags['Dining'].id:null}});}
  const seededSubcategories=new Map();
  const names={INCOME:'Other income',SAVINGS:'Savings',INVESTMENT:'Stocks',CARD_PAYMENT:'Card bills',TAX:'Tax',LOAN_PRINCIPAL:'Loan repayments'};
  for(const row of bankRows){
   const label=flowLabels.get(row.importKey);if(!label||label.category==='TRANSFER'||label.category==='UNCLASSIFIED')continue;
   const name=row.notes.includes('Salary from')?'Salary':row.notes.includes('Monthly index fund')?'Mutual funds':label.spendingCategory||names[label.category]||'Other spending';
   const kind=label.category==='INCOME'?'INCOME':label.category==='SAVINGS'?'SAVINGS':label.category==='INVESTMENT'?'INVESTMENT':'SPENDING';
   const key=kind+'|'+name;
   if(!seededSubcategories.has(key)){const tag=await tx.tag.upsert({where:{userId_name:{userId,name}},create:{userId,name,kind,color:kind==='INCOME'?'#10b981':kind==='INVESTMENT'?'#a855f7':'#3b82f6'},update:{kind}});seededSubcategories.set(key,tag.id);}
  }
  // Rules handle recurring narrations; individual choices fill the remaining fixed subcategories.
  const rulePhrases=['Salary from Demo Studio','Monthly index fund purchase','Coffee stop','Transfer to own savings'];
  const idsByTag=new Map();
  for(const row of bankRows){
   if(rulePhrases.some(phrase=>row.notes.includes(phrase)))continue;
   const label=flowLabels.get(row.importKey);if(!label||['TRANSFER','UNCLASSIFIED'].includes(label.category))continue;
   const name=label.spendingCategory||names[label.category]||'Other spending';
   const kind=label.category==='INCOME'?'INCOME':label.category==='SAVINGS'?'SAVINGS':label.category==='INVESTMENT'?'INVESTMENT':'SPENDING';
   const tagId=seededSubcategories.get(kind+'|'+name),rowId=imported.find(t=>t.importKey===row.importKey)?.id;
   if(tagId&&rowId){const ids=idsByTag.get(tagId)||[];ids.push(rowId);idsByTag.set(tagId,ids);}
  }
  for(const [tagId,ids] of idsByTag)await tx.transactionTagSelection.createMany({data:ids.map(transactionId=>({transactionId,tagId})),skipDuplicates:true});
  const positions=[['INE000DEMO01','Demo Broad Market ETF',100+investmentContributions/250,250,25000+investmentContributions],['INE000DEMO02','Demo Blue Chip Shares',15,2100,31500],['INE000DEMO03','Demo Green Energy ETF',100,180,18000],['INE000DEMO04','Demo Global Equity Fund',50,280,14000]];
  for(const [isin,scripName,quantity,rate,valuation]of positions)await tx.holding.upsert({where:{accountId_isin:{accountId:demat.id,isin}},create:{accountId:demat.id,isin,scripName,quantity:String(quantity),freeQty:String(quantity),rate:String(rate),valuation:String(valuation),asOfDate:today},update:{quantity:String(quantity),rate:String(rate),valuation:String(valuation),asOfDate:today}});
  await tx.financialAccount.update({where:{id:demat.id},data:{currentBalance:String(88500+investmentContributions)}});
  async function named(model,name,values){const old=await tx[model].findFirst({where:{userId,name}});return old?tx[model].update({where:{id:old.id},data:values}):tx[model].create({data:{userId,name,...values}});}
  await named('emi','Demo Laptop EMI',{accountId:card.id,principal:'36000',emiAmount:'3200',totalMonths:12,paymentsMade:5,startDate:date(12),isActive:true});
  await named('emi','Demo Education EMI',{accountId:loan.id,principal:'60000',emiAmount:'3000',totalMonths:24,paymentsMade:6,startDate:date(12),isActive:true});
  await named('goal','Demo Emergency Fund',{accountId:savings.id,targetAmount:'350000',savedTillNow:'235000',tenureMonths:24,monthlyExpected:'15000',startDate:start,isActive:true});
  await named('goal','Demo Travel Fund',{accountId:savings.id,targetAmount:'120000',savedTillNow:'42000',tenureMonths:12,monthlyExpected:'10000',startDate:date(12),isActive:true});
  for(const [personName,direction,amount]of [['Demo Friend A','THEY_OWE','3200'],['Demo Friend B','I_OWE','1850']]){const old=await tx.splitwiseEntry.findFirst({where:{userId,personName}});if(!old)await tx.splitwiseEntry.create({data:{userId,personName,direction,amount,notes:'Fictional shared trip expense',entryDate:date(16,10)}});}
  async function job(employer,values){const old=await tx.auditJob.findFirst({where:{userId,employer}});return old?tx.auditJob.update({where:{id:old.id},data:values}):tx.auditJob.create({data:{userId,employer,...values}});}
  const firstJob=await job('Demo Studio — original salary',{title:'Product designer',startDate:start,endDate:new Date(date(9).getTime()-86400000),monthlyGross:'112000',monthlyTax:'15000',monthlyEmployeePF:'6000',monthlyEmployerPF:'6000',monthlyOtherDeductions:'0',notes:'Fictional payroll schedule before a pay rise.'});
  const currentJob=await job('Demo Studio — after pay rise',{title:'Senior product designer',startDate:date(9),endDate:null,monthlyGross:'125000',monthlyTax:'18000',monthlyEmployeePF:'6500',monthlyEmployerPF:'6500',monthlyOtherDeductions:'1000',notes:'A separate salary schedule avoids overlapping estimates.'});
  for(const m of [0,6,11,16]){const raised=m>=9,j=raised?currentJob:firstJob;const values={gross:String((raised?125000:112000)+(m===11?15000:0)),tax:String((raised?18000:15000)+(m===11?5000:0)),employeePF:raised?'6500':'6000',employerPF:raised?'6500':'6000',otherDeductions:raised?'1000':'0',notes:m===11?'Fictional bonus month, replaces the monthly estimate':'Fictional actual payslip entered manually'};await tx.auditSalaryMonth.upsert({where:{jobId_month:{jobId:j.id,month:iso(date(m)).slice(0,7)}},create:{jobId:j.id,month:iso(date(m)).slice(0,7),...values},update:values});}
  for(const [kind,label,amount,when]of [['TAX','Demo advance tax','3000',date(16,24)],['PF_INTEREST','Demo PF interest','5300',date(16,28)],['VALUATION_GAIN','Demo investment valuation gain','33250',date(16,28)],['SPENDING','Demo cash notebook spending','8500',date(16,15)]]){const old=await tx.auditEvent.findFirst({where:{userId,label}});if(old)await tx.auditEvent.update({where:{id:old.id},data:{kind,amount,date:when}});else await tx.auditEvent.create({data:{userId,kind,label,amount,date:when,notes:'Fictional independent audit record; never posts bank transactions.'}});}
  const cash=256500+[...totals.values()].reduce((a,b)=>a+b,0);
  const audit={openingDate:start,openingCash:'256500',openingInvestments:'319000',openingPF:'60000',openingLiabilities:'108000',reportedCash:String(cash+8500),reportedInvestments:String(352250+investmentContributions),reportedPF:String(60000+totalEmployeePF+totalEmployerPF+5300),reportedLiabilities:'78000',reportedOn:today,notes:'Fictional demonstration. Reported cash includes an 8,500 cash envelope outside the bank ledger. Investment valuations are latest-only; card purchases remain unknown.'};
  await tx.auditProfile.upsert({where:{id:userId},create:{id:userId,...audit},update:audit});
  await tx.auditAnswer.upsert({where:{userId_key:{userId,key:'spending-gap'}},create:{userId,key:'spending-gap',context:'demo-original-context',answer:'Demo explanation: cash purchases, card purchase detail and valuation differences need reconciliation. This answer is illustrative and never changes money totals.'},update:{}});
  const staging=await tx.statementTransaction.findFirst({where:{userId,accountId:practice.id,description:'DEMO practice grocery purchase'}});
  if(!staging)await tx.statementTransaction.create({data:{userId,accountId:practice.id,accountName:practice.nickname,txnDate:iso(date(17,3)),description:'DEMO practice grocery purchase',debit:'750',credit:null,balance:'9250'}});
  return {userId,count,instrumentCount:Object.keys(instruments).length,currentJobId:currentJob.id};
 },{timeout:240000,maxWait:15000});
 const directory=path.join(process.cwd(),'local-data','audit');await mkdir(directory,{recursive:true,mode:0o700});
 const format=value=>iso(value).split('-').reverse().join('-');
 const docs=[
  {filename:'DEMO practice bank statement.pdf',kind:'BANK',lines:['DEMO BANK - FICTIONAL PRACTICE STATEMENT','Account: Demo Import Practice','Opening balance: 10000.00','Date          Narration                                   Debit       Credit      Balance',`${iso(date(17,3))} DEMO practice grocery purchase             750.00      0.00        9250.00`,`${iso(date(17,6))} DEMO practice income received              0.00        25000.00    34250.00`,`${iso(date(17,8))} DEMO practice internet payment             850.00      0.00        33400.00`,'All names, amounts and records in this file are fictional.']},
  {filename:'DEMO practice holdings report.pdf',kind:'INVESTMENT',lines:['UPSTOX - DEMO HOLDINGS REPORT','Name: Demo Portfolio','UCC: DEMO ONLY','Report Date Till: '+format(today),'INE000DEMO01 Demo Broad Market ETF 120 120 0 0 0 0 '+format(today)+' 250.00 30000.00','INE000DEMO02 Demo Blue Chip Shares 15 15 0 0 0 0 '+format(today)+' 2100.00 31500.00','INE000DEMO03 Demo Green Energy ETF 100 100 0 0 0 0 '+format(today)+' 180.00 18000.00','All names, identifiers and amounts are fictional.']},
  {filename:'DEMO salary slip.pdf',kind:'SALARY',lines:['FICTIONAL SALARY SLIP - DEMO STUDIO','Gross pay: 125000','Tax deducted: 18000','Employee PF: 6500','Employer PF: 6500','Other deductions: 1000','Net pay: 99500','Enter these figures manually in Audit; attachments do not post transactions.']},
  {filename:'DEMO tax and PF notes.pdf',kind:'TAX',lines:['FICTIONAL TAX AND PF NOTES','Additional advance tax paid: 3000','Opening PF: 60000','PF interest entered manually: 5300','These are illustrative supporting documents, not tax advice.']},
 ];
 for(const document of docs){const storedName=createHash('sha256').update('finance-demo-v1-'+userId+'-'+document.filename).digest('hex')+'.pdf';await writeFile(path.join(directory,storedName),pdf(document.lines),{mode:0o600});const old=await prisma.auditDocument.findFirst({where:{userId,filename:document.filename}});const values={storedName,mimeType:'application/pdf',size:pdf(document.lines).length,kind:document.kind,note:'Fictional sample, generated by the demo seed.',jobId:document.kind==='SALARY'?result.currentJobId:null};if(old)await prisma.auditDocument.update({where:{id:old.id},data:values});else await prisma.auditDocument.create({data:{userId,filename:document.filename,...values}});}
 console.log(`Demo workspace ready with ${result.count} fictional bank entries, 18 months of patterns, channel/refund/correction examples, investments, goals, EMIs, audit records and practice PDFs. Existing personal/business workspaces were preserved.`);
}
seed().catch(error=>{console.error('Demo seed failed:',error.message);process.exitCode=1;}).finally(async()=>{await prisma.$disconnect();await pool.end();});
