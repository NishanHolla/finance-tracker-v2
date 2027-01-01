import {Prisma,type PrismaClient} from '@prisma/client';

type TagInfo={id:number;name:string;kind:string;color:string};
export type NarrationRow={
 id:number;accountId:number;timestamp:Date;amount:Prisma.Decimal;direction:string;
 notes:string|null;description:string|null;referenceId:string|null;transferGroup:string|null;
 reviewSource:'BANK'|'CREDIT_CARD';accountName:string;
 account:{nickname:string|null;product:{name:string}};
 tagSelection:{tag:TagInfo|null}|null;tag:TagInfo|null;hasTagOverride:boolean;
 auditLabel:{category:string;spendingCategory:string|null}|null;
 paymentChannelOverride:string|null;paymentInstrument:{kind:string}|null;
};
export type NarrationScope={source:string;accountId:number|null};

// Explicit workspace predicates are required here: raw SQL bypasses the scoped delegate proxy.
// A joined projection avoids many remote round trips for nested relation includes.
export async function narrationRows(db:Pick<PrismaClient,'$queryRaw'>,userId:number,scope:NarrationScope):Promise<NarrationRow[]>{
 const queries:Prisma.Sql[]=[];
 if(scope.source!=='CREDIT_CARD')queries.push(Prisma.sql`
  SELECT t.id,t."accountId",t.timestamp,t.amount,t.direction,t.notes,NULL::text AS description,
   t."referenceId",t."transferGroup",t.automation,'BANK'::text AS "reviewSource",COALESCE(NULLIF(a.nickname,''),p.name) AS "accountName",
   json_build_object('nickname',a.nickname,'product',json_build_object('name',p.name)) AS account,
   CASE WHEN s."transactionId" IS NOT NULL THEN json_build_object('tag',CASE WHEN tag.id IS NOT NULL THEN json_build_object('id',tag.id,'name',tag.name,'kind',tag.kind,'color',tag.color) END) END AS "tagSelection",
   NULL::json AS tag,false AS "hasTagOverride",
   CASE WHEN label."transactionId" IS NOT NULL THEN json_build_object('category',label.category,'spendingCategory',label."spendingCategory") END AS "auditLabel",
   t."paymentChannelOverride",CASE WHEN pi.id IS NOT NULL THEN json_build_object('kind',pi.kind) END AS "paymentInstrument"
  FROM public.transactions t
  JOIN public.financial_accounts a ON a.id=t."accountId" AND a."userId"=${userId}
  JOIN public.account_products p ON p.id=a."productId"
  LEFT JOIN public.transaction_tag_selections s ON s."transactionId"=t.id
  LEFT JOIN public.tags tag ON tag.id=s."tagId" AND tag."userId"=${userId}
  LEFT JOIN public.audit_transaction_labels label ON label."transactionId"=t.id
  LEFT JOIN public.payment_instruments pi ON pi.id=t."paymentInstrumentId" AND pi."userId"=${userId}
  WHERE t.source='BANK_STATEMENT' AND t.status='POSTED'
   ${scope.accountId?Prisma.sql`AND a.id=${scope.accountId}`:Prisma.empty}
 `);
 if(scope.source!=='BANK')queries.push(Prisma.sql`
  SELECT l.id,cs."accountId",l.timestamp,l.amount,l.direction,NULL::text AS notes,l.description,
   NULL::text AS "referenceId",NULL::text AS "transferGroup",l.automation,'CREDIT_CARD'::text AS "reviewSource",COALESCE(NULLIF(a.nickname,''),p.name) AS "accountName",
   json_build_object('nickname',a.nickname,'product',json_build_object('name',p.name)) AS account,
   NULL::json AS "tagSelection",
   CASE WHEN tag.id IS NOT NULL THEN json_build_object('id',tag.id,'name',tag.name,'kind',tag.kind,'color',tag.color) END AS tag,
   l."hasTagOverride",NULL::json AS "auditLabel",NULL::text AS "paymentChannelOverride",NULL::json AS "paymentInstrument"
  FROM public.card_statement_lines l
  JOIN public.card_statements cs ON cs.id=l."statementId" AND cs."userId"=${userId}
  JOIN public.financial_accounts a ON a.id=cs."accountId" AND a."userId"=${userId}
  JOIN public.account_products p ON p.id=a."productId"
  LEFT JOIN public.tags tag ON tag.id=l."tagId" AND tag."userId"=${userId}
  WHERE true ${scope.accountId?Prisma.sql`AND a.id=${scope.accountId}`:Prisma.empty}
 `);
 return db.$queryRaw<NarrationRow[]>(Prisma.sql`${Prisma.join(queries,' UNION ALL ')} ORDER BY timestamp ASC,"reviewSource" ASC,id ASC`);
}
