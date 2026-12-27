import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
export async function GET() {
  const accounts = await prisma.financialAccount.findMany({ where: { isActive: true, product: { type: { in: ['SAVINGS','CURRENT','DEBIT_CARD'] } } }, include: { product: true }, orderBy: { id:'asc' } });
  return NextResponse.json(accounts.map(a => a.nickname || a.product.name), { headers: { 'Cache-Control': 'no-store' } });
}
