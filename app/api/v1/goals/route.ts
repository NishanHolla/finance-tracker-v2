import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextRequest, NextResponse } from "next/server";



/** Months left from startDate + tenureMonths relative to now (at least 1 if incomplete). */
const monthsRemainingFromStart = (startDate: Date, tenureMonths: number) => {
  const end = new Date(startDate);
  end.setMonth(end.getMonth() + tenureMonths);
  const now = new Date();
  const months =
    (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth());
  return Math.max(0, months);
};

const requiredMonthly = (target: number, saved: number, monthsLeft: number) => {
  const remaining = Math.max(0, target - saved);
  if (monthsLeft <= 0) return remaining;
  return Math.round((remaining / monthsLeft) * 100) / 100;
};

/** Recalculate tenure so remaining / monthlyExpected fits (ceil months). */
const recalculateTenure = (
  target: number,
  saved: number,
  monthlyExpected: number,
  startDate: Date
) => {
  const remaining = Math.max(0, target - saved);
  if (monthlyExpected <= 0) return { tenureMonths: 0, monthlyExpected };
  const monthsNeeded = Math.ceil(remaining / monthlyExpected);
  const elapsed =
    (new Date().getFullYear() - startDate.getFullYear()) * 12 +
    (new Date().getMonth() - startDate.getMonth());
  const tenureMonths = Math.max(1, elapsed + monthsNeeded);
  return { tenureMonths, monthlyExpected };
};

const mapGoal = (goal: any) => {
  const targetAmount = Number(goal.targetAmount);
  const savedTillNow = Number(goal.savedTillNow);
  const monthlyExpected = Number(goal.monthlyExpected);
  const tenureMonths = goal.tenureMonths;
  const monthsLeft = monthsRemainingFromStart(goal.startDate, tenureMonths);
  const required = requiredMonthly(targetAmount, savedTillNow, monthsLeft || 1);
  const progressPct =
    targetAmount > 0 ? Math.min(100, Math.round((savedTillNow / targetAmount) * 10000) / 100) : 0;
  const endDate = new Date(goal.startDate);
  endDate.setMonth(endDate.getMonth() + tenureMonths);

  return {
    id: goal.id,
    userId: goal.userId,
    accountId: goal.accountId,
    name: goal.name,
    targetAmount,
    savedTillNow,
    tenureMonths,
    monthlyExpected,
    startDate: goal.startDate.toISOString(),
    isActive: goal.isActive,
    monthsRemaining: monthsLeft,
    requiredMonthly: required,
    savingsExpectedNextMonth: monthlyExpected,
    progressPct,
    endDate: endDate.toISOString(),
    needsRecalc: monthlyExpected < required && savedTillNow < targetAmount,
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
    account: goal.account
      ? {
          account_id: goal.account.id,
          bank: goal.account.product?.bank?.name ?? "",
          product_name: goal.account.product?.name ?? "",
          nickname: goal.account.nickname,
        }
      : undefined,
  };
};

const includeAccount = { account: { include: { product: { include: { bank: true } } } } };

export const GET = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get("accountId") ?? searchParams.get("account_id");
  const active = searchParams.get("active");

  const where: any = {};
  if (accountId) where.accountId = parseInt(accountId, 10);
  if (active !== null && active !== undefined) where.isActive = active === "true";

  const goals = await prisma.goal.findMany({
    where,
    include: includeAccount,
    orderBy: { id: "desc" },
  });

  return NextResponse.json({ goals: goals.map(mapGoal) });
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const body = await request.json();
    const { name, accountId, targetAmount, tenureMonths, monthlyExpected, savedTillNow, startDate } = body;

    if (!name || !accountId || targetAmount == null || !tenureMonths) {
      return NextResponse.json(
        { error: "name, accountId, targetAmount, and tenureMonths are required" },
        { status: 400 }
      );
    }

    const account = await prisma.financialAccount.findUnique({
      where: { id: Number(accountId) },
      include: { product: true },
    });

    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const productType = account.product?.type;
    if (productType === "CREDIT_CARD" || productType === "LOAN" || productType === "DEMAT") {
      return NextResponse.json(
        { error: "Goals must be linked to a bank/savings/wallet account" },
        { status: 400 }
      );
    }

    const user = { id: workspaceId };

    if (!user) {
      return NextResponse.json({ error: "Unable to resolve user" }, { status: 400 });
    }

    const target = Number(targetAmount);
    const tenure = Number(tenureMonths);
    const saved = savedTillNow != null ? Number(savedTillNow) : 0;
    let monthly =
      monthlyExpected != null
        ? Number(monthlyExpected)
        : requiredMonthly(target, saved, tenure);

    // If monthly is below what's needed, auto-recalculate tenure
    let finalTenure = tenure;
    const required = requiredMonthly(target, saved, tenure);
    if (monthly < required && monthly > 0) {
      const recalc = recalculateTenure(target, saved, monthly, startDate ? new Date(startDate) : new Date());
      finalTenure = recalc.tenureMonths;
    } else if (monthlyExpected == null) {
      monthly = required;
    }

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        accountId: Number(accountId),
        name: String(name),
        targetAmount: target.toString(),
        savedTillNow: saved.toString(),
        tenureMonths: finalTenure,
        monthlyExpected: monthly.toString(),
        startDate: startDate ? new Date(startDate) : new Date(),
        isActive: true,
      },
      include: includeAccount,
    });

    return NextResponse.json({ goal: mapGoal(goal) }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});

export const PUT = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const action = searchParams.get("action");

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const existing = await prisma.goal.findUnique({ where: { id: Number(id) } });
    if (!existing) {
      return NextResponse.json({ error: "Goal not found" }, { status: 404 });
    }

    // Add contribution
    if (action === "contribute") {
      const body = await request.json();
      const amount = Number(body.amount);
      if (!amount || amount <= 0) {
        return NextResponse.json({ error: "amount must be positive" }, { status: 400 });
      }

      const savedTillNow = Number(existing.savedTillNow) + amount;
      const target = Number(existing.targetAmount);
      let monthlyExpected = Number(existing.monthlyExpected);
      let tenureMonths = existing.tenureMonths;

      // If contribution implies a lower monthly pace, or body provides monthlyExpected lower than required
      if (body.monthlyExpected != null) {
        monthlyExpected = Number(body.monthlyExpected);
      }

      const monthsLeft = monthsRemainingFromStart(existing.startDate, tenureMonths) || 1;
      const required = requiredMonthly(target, savedTillNow, monthsLeft);

      if (monthlyExpected < required && monthlyExpected > 0 && savedTillNow < target) {
        const recalc = recalculateTenure(target, savedTillNow, monthlyExpected, existing.startDate);
        tenureMonths = recalc.tenureMonths;
      }

      const isComplete = savedTillNow >= target;

      const goal = await prisma.goal.update({
        where: { id: Number(id) },
        data: {
          savedTillNow: Math.min(savedTillNow, target).toString(),
          monthlyExpected: monthlyExpected.toString(),
          tenureMonths,
          isActive: !isComplete,
        },
        include: includeAccount,
      });

      return NextResponse.json({ goal: mapGoal(goal) });
    }

    const body = await request.json();
    const target = body.targetAmount != null ? Number(body.targetAmount) : Number(existing.targetAmount);
    const saved = body.savedTillNow != null ? Number(body.savedTillNow) : Number(existing.savedTillNow);
    let monthly =
      body.monthlyExpected != null ? Number(body.monthlyExpected) : Number(existing.monthlyExpected);
    let tenure = body.tenureMonths != null ? Number(body.tenureMonths) : existing.tenureMonths;

    const monthsLeft = monthsRemainingFromStart(existing.startDate, tenure) || 1;
    const required = requiredMonthly(target, saved, monthsLeft);

    if (monthly < required && monthly > 0 && saved < target) {
      const recalc = recalculateTenure(target, saved, monthly, existing.startDate);
      tenure = recalc.tenureMonths;
    }

    const data: any = {
      targetAmount: target.toString(),
      savedTillNow: saved.toString(),
      monthlyExpected: monthly.toString(),
      tenureMonths: tenure,
    };
    if (body.name !== undefined) data.name = body.name;
    if (body.accountId !== undefined) data.accountId = Number(body.accountId);
    if (body.isActive !== undefined) data.isActive = body.isActive;

    const goal = await prisma.goal.update({
      where: { id: Number(id) },
      data,
      include: includeAccount,
    });

    return NextResponse.json({ goal: mapGoal(goal) });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});

export const DELETE = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await prisma.goal.delete({ where: { id: Number(id) } });
    return NextResponse.json({ success: true, id: Number(id) });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});
