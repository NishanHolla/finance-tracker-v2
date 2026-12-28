import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { InputError } from '@/lib/services/ledger-movements';
import { NextRequest, NextResponse } from "next/server";



const remainingPrincipal = (principal: number, totalMonths: number, paymentsMade: number) => {
  if (totalMonths <= 0) return principal;
  const paidFraction = Math.min(paymentsMade, totalMonths) / totalMonths;
  return Math.max(0, Math.round((principal * (1 - paidFraction)) * 100) / 100);
};

const mapEmi = (emi: any) => {
  const principal = Number(emi.principal);
  const totalMonths = emi.totalMonths;
  const paymentsMade = emi.paymentsMade;
  const monthsRemaining = Math.max(0, totalMonths - paymentsMade);
  const paymentsRemaining = monthsRemaining;
  const remPrincipal = remainingPrincipal(principal, totalMonths, paymentsMade);
  const nextDue = new Date(emi.startDate);
  nextDue.setMonth(nextDue.getMonth() + paymentsMade);

  const accountType =
    emi.account?.product?.type === "CREDIT_CARD"
      ? "CREDIT"
      : emi.account?.product?.type === "LOAN"
      ? "LOAN"
      : "BANK";

  return {
    id: emi.id,
    userId: emi.userId,
    accountId: emi.accountId,
    name: emi.name,
    principal,
    emiAmount: Number(emi.emiAmount),
    totalMonths,
    startDate: emi.startDate.toISOString(),
    paymentsMade,
    isActive: emi.isActive,
    remainingPrincipal: remPrincipal,
    monthsRemaining,
    paymentsRemaining,
    nextDueDate: nextDue.toISOString(),
    createdAt: emi.createdAt.toISOString(),
    updatedAt: emi.updatedAt.toISOString(),
    account: emi.account
      ? {
          account_id: emi.account.id,
          bank: emi.account.product?.bank?.name ?? "",
          product_name: emi.account.product?.name ?? "",
          account_type: accountType,
          credit_limit: emi.account.creditLimit != null ? Number(emi.account.creditLimit) : undefined,
          nickname: emi.account.nickname,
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

  const emis = await prisma.emi.findMany({
    where,
    include: includeAccount,
    orderBy: { id: "desc" },
  });

  return NextResponse.json({ emis: emis.map(mapEmi) });
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const body = await request.json();
    const { name, accountId, principal, emiAmount, totalMonths, startDate, paymentsMade } = body;

    if (!name || !accountId || principal == null || emiAmount == null || !totalMonths || !startDate) {
      return NextResponse.json(
        { error: "name, accountId, principal, emiAmount, totalMonths, and startDate are required" },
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
    if (productType !== "CREDIT_CARD" && productType !== "LOAN") {
      return NextResponse.json(
        { error: "EMI can only be attached to a credit card or loan account" },
        { status: 400 }
      );
    }

    const user = { id: workspaceId };

    if (!user) {
      return NextResponse.json({ error: "Unable to resolve user" }, { status: 400 });
    }

    const emi = await prisma.emi.create({
      data: {
        userId: user.id,
        accountId: Number(accountId),
        name: String(name),
        principal: Number(principal).toString(),
        emiAmount: Number(emiAmount).toString(),
        totalMonths: Number(totalMonths),
        startDate: new Date(startDate),
        paymentsMade: paymentsMade != null ? Number(paymentsMade) : 0,
        isActive: true,
      },
      include: includeAccount,
    });

    // An EMI schedule does not reset an existing loan's ledger baseline.
    if (productType === "LOAN" && account.openingBalance.isZero()) {
      const posted = await prisma.transaction.count({ where: { accountId: account.id, status: "POSTED" } });
      if (posted === 0) await prisma.financialAccount.update({ where: { id: account.id }, data: { openingBalance: Number(principal).toString() } });
    }

    return NextResponse.json({ emi: mapEmi(emi) }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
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

    const existing = await prisma.emi.findUnique({
      where: { id: Number(id) },
      include: includeAccount,
    });

    if (!existing) {
      return NextResponse.json({ error: "EMI not found" }, { status: 404 });
    }

    // Schedule tracking does not create ledger entries; payments come from bank statements.
    if (action === "pay") {
      const emi = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM public.emis WHERE id = ${Number(id)} FOR UPDATE`;
        const current = await tx.emi.findUniqueOrThrow({ where: { id: Number(id) }, include: includeAccount });
        if (current.paymentsMade >= current.totalMonths) throw new InputError("EMI is already fully paid");
        const paymentsMade = current.paymentsMade + 1;
        return tx.emi.update({ where: { id: current.id }, data: { paymentsMade, isActive: paymentsMade < current.totalMonths }, include: includeAccount });
      });
      return NextResponse.json({ emi: mapEmi(emi) });
    }

    const body = await request.json().catch(() => ({}));
    const data: any = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.emiAmount !== undefined) data.emiAmount = Number(body.emiAmount).toString();
    if (body.isActive !== undefined) data.isActive = body.isActive;
    if (body.paymentsMade !== undefined) data.paymentsMade = Number(body.paymentsMade);

    const emi = await prisma.emi.update({
      where: { id: Number(id) },
      data,
      include: includeAccount,
    });

    return NextResponse.json({ emi: mapEmi(emi) });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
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

    await prisma.emi.delete({ where: { id: Number(id) } });
    return NextResponse.json({ success: true, id: Number(id) });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});
