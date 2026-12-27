import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validGoldRate } from "@/lib/utils/gold-valuation";

export async function GET() {
  const rate = await prisma.goldRate.findUnique({ where: { id: 1 } });
  return NextResponse.json({ rate: rate ? { perGram: rate.perGram.toString(), updatedAt: rate.updatedAt.toISOString() } : null });
}

export async function PUT(request: NextRequest) {
  let body;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!validGoldRate(body?.perGram)) {
    return NextResponse.json({ error: "Enter a positive INR rate per gram, up to 99,999,999.99, with at most two decimal places." }, { status: 400 });
  }
  const rate = await prisma.goldRate.upsert({
    where: { id: 1 },
    create: { id: 1, perGram: body.perGram },
    update: { perGram: body.perGram },
  });
  return NextResponse.json({ rate: { perGram: rate.perGram.toString(), updatedAt: rate.updatedAt.toISOString() } });
}
