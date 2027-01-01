export type CardPaymentIssuer='sbi'|'au'|'axis'|'hsbc'|'hdfc'|'idfc';

const cardPaymentIssuers:Record<string,CardPaymentIssuer>={
 SBIN00CARDS:'sbi',
 AUBL0CCARDS:'au',
 UTIB0000400:'axis',
 HSBC0400002:'hsbc',
 HDFC0000128:'hdfc',
 IDFB0010225:'idfc',
};

export function cardPaymentIssuerFromNarration(narration:string):CardPaymentIssuer|null {
 let issuer:CardPaymentIssuer|null=null;
 for(const match of narration.normalize('NFKC').toUpperCase().matchAll(/(?:^|[^A-Z0-9])([A-Z]{4}0[A-Z0-9]{6})(?=$|[^A-Z0-9])/g)){
  const found=cardPaymentIssuers[match[1]];
  if(!found)continue;
  if(issuer&&issuer!==found)return null;
  issuer=found;
 }
 return issuer;
}
