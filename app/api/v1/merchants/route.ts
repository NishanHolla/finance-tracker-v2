import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

export async function GET() {
  const merchants = await prisma.merchant.findMany({ orderBy: { id: "asc" } });
  return NextResponse.json({ merchants });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, categoryId } = body;
    if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });

    const merchant = await prisma.merchant.create({ data: { name, categoryId: categoryId || null } });
    return NextResponse.json({ merchant }, { status: 201 });
  } catch (err: any) {
    if (err.code === "P2002") return NextResponse.json({ error: "merchant exists" }, { status: 409 });
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
