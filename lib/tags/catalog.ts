import {type PrismaClient} from '@prisma/client';

type Tag={id:number;userId:number;name:string;kind:string;color:string;createdAt:string;updatedAt:string};
type Rule={id:number;userId:number;tagId:number;phrase:string;normalizedPhrase:string;direction:string;enabled:boolean;createdAt:string;updatedAt:string;tag:Tag};

// Both catalogues are read from one database snapshot without caching financial data.
export async function tagCatalogRows(db:Pick<PrismaClient,'$queryRaw'>,userId:number){
 const [catalog]=await db.$queryRaw<{tags:Tag[];rules:Rule[]}[]>`
  SELECT
   COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.name) FROM public.tags t WHERE t."userId"=${userId}),'[]'::jsonb) AS tags,
   COALESCE((SELECT jsonb_agg(to_jsonb(r)||jsonb_build_object('tag',to_jsonb(t)) ORDER BY r."updatedAt" DESC)
    FROM public.narration_tag_rules r JOIN public.tags t ON t.id=r."tagId" AND t."userId"=${userId}
    WHERE r."userId"=${userId}),'[]'::jsonb) AS rules
 `;
 const timestamp=(value:string)=>new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(value)?value:value+'Z').toISOString();
 const tag=(value:Tag)=>({...value,createdAt:timestamp(value.createdAt),updatedAt:timestamp(value.updatedAt)});
 return {tags:catalog.tags.map(tag),rules:catalog.rules.map(rule=>({...rule,createdAt:timestamp(rule.createdAt),updatedAt:timestamp(rule.updatedAt),tag:tag(rule.tag)}))};
}
