import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

const getDefaultUser = async () => {
  let user = await prisma.user.findFirst();
  if (!user) {
    user = await prisma.user.create({
      data: { name: "Default User", email: "default@example.com" },
    });
  }
  return user;
};

const mapEntry = (e: any) => ({
  id: e.id,
  userId: e.userId,
  personName: e.personName,
  direction: e.direction,
  amount: Number(e.amount),
  notes: e.notes,
  entryDate: e.entryDate.toISOString(),
  createdAt: e.createdAt.toISOString(),
  updatedAt: e.updatedAt.toISOString(),
});

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const direction = searchParams.get("direction");

  const where: any = {};
  if (direction === "I_OWE" || direction === "THEY_OWE") {
    where.direction = direction;
  }

  const entries = await prisma.splitwiseEntry.findMany({
    where,
    orderBy: { entryDate: "desc" },
  });

  const iOwe = entries
    .filter((e) => e.direction === "I_OWE")
    .reduce((s, e) => s + Number(e.amount), 0);
  const theyOwe = entries
    .filter((e) => e.direction === "THEY_OWE")
    .reduce((s, e) => s + Number(e.amount), 0);

  return NextResponse.json({
    entries: entries.map(mapEntry),
    summary: {
      iOwe,
      theyOwe,
      net: theyOwe - iOwe,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { personName, direction, amount, notes, entryDate } = body;

    if (!personName?.trim() || !direction || amount == null) {
      return NextResponse.json(
        { error: "personName, direction, and amount are required" },
        { status: 400 }
      );
    }

    if (direction !== "I_OWE" && direction !== "THEY_OWE") {
      return NextResponse.json(
        { error: "direction must be I_OWE or THEY_OWE" },
        { status: 400 }
      );
    }

    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) {
      return NextResponse.json({ error: "amount must be positive" }, { status: 400 });
    }

    const user = await getDefaultUser();

    const entry = await prisma.splitwiseEntry.create({
      data: {
        userId: user.id,
        personName: String(personName).trim(),
        direction,
        amount: amt.toString(),
        notes: notes?.trim() || null,
        entryDate: entryDate ? new Date(entryDate) : new Date(),
      },
    });

    return NextResponse.json({ entry: mapEntry(entry) }, { status: 201 });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err.message || "internal" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const body = await request.json();
    const data: any = {};
    if (body.personName !== undefined) data.personName = String(body.personName).trim();
    if (body.direction !== undefined) {
      if (body.direction !== "I_OWE" && body.direction !== "THEY_OWE") {
        return NextResponse.json({ error: "invalid direction" }, { status: 400 });
      }
      data.direction = body.direction;
    }
    if (body.amount !== undefined) {
      const amt = Number(body.amount);
      if (isNaN(amt) || amt <= 0) {
        return NextResponse.json({ error: "amount must be positive" }, { status: 400 });
      }
      data.amount = amt.toString();
    }
    if (body.notes !== undefined) data.notes = body.notes?.trim() || null;
    if (body.entryDate !== undefined) data.entryDate = new Date(body.entryDate);

    const entry = await prisma.splitwiseEntry.update({
      where: { id: Number(id) },
      data,
    });

    return NextResponse.json({ entry: mapEntry(entry) });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err.message || "internal" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await prisma.splitwiseEntry.delete({ where: { id: Number(id) } });
    return NextResponse.json({ success: true, id: Number(id) });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err.message || "internal" }, { status: 500 });
  }
}
