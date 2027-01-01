import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { InputError } from "@/lib/services/ledger-movements";
import { accountBalanceMap, calculateAccountBalance } from "@/lib/services/account-balances";
import { NextRequest, NextResponse } from "next/server";
import { prisma as catalogDatabase } from "../../../lib/prisma";

const mapAccountType = (productType: string) => {
  if (productType === "CREDIT_CARD") return "CREDIT";
  if (productType === "LOAN") return "LOAN";
  if (productType === "DEMAT") return "DEMAT";
  if (productType === "WALLET") return "WALLET";
  if (productType === "GOLD") return "GOLD";
  if (productType === "FD") return "FD";
  // Legacy DEBIT_CARD / SAVINGS / CURRENT rows display as bank accounts
  return "BANK";
};

const mapInstrumentType = (productType: string) => {
  if (productType === "CREDIT_CARD") return "CREDIT_CARD";
  if (productType === "LOAN") return "LOAN";
  if (productType === "DEMAT") return "DEMAT";
  if (productType === "WALLET") return "WALLET";
  if (productType === "GOLD") return "GOLD";
  if (productType === "FD") return "FD";
  // Legacy DEBIT_CARD maps to bank account
  return "BANK_ACCOUNT";
};

const mapAccount = (account: any, computed: ReturnType<typeof calculateAccountBalance>) => {
  const creditLimit = account.creditLimit != null ? Number(account.creditLimit) : undefined;
  return {
    account_id: account.id,
    userId: account.userId,
    product_name: account.product?.name ?? "",
    bank: account.product?.bank?.name ?? "",
    account_type: mapAccountType(account.product?.type ?? ""),
    nickname: account.nickname,
    ownerName: account.ownerName,
    maskedNumber: account.maskedNumber,
    openedOn: account.openedOn?.toISOString() ?? null,
    closedOn: account.closedOn?.toISOString() ?? null,
    is_active: account.isActive,
    current_balance: computed.balance,
    opening_balance: Number(account.openingBalance),
    last_transaction_at: computed.lastTransaction,
    min_balance: Number(account.openingBalance),
    available_balance: computed.available ?? (account.availableBalance != null ? Number(account.availableBalance) : undefined),
    credit_limit: creditLimit,
    emi_blocked: creditLimit != null ? computed.emiBlocked : undefined,
    interest_rate: account.interestRate ? Number(account.interestRate) : undefined,
    statement_day: account.statementDay,
    due_day: account.dueDay,
    grams: account.grams != null ? Number(account.grams) : undefined,
    maturity_date: account.maturityDate ? account.maturityDate.toISOString() : undefined,
    investment_type:
      account.product?.type === "GOLD"
        ? "GOLD"
        : account.product?.type === "FD"
        ? "FD"
        : undefined,
    created_at: account.createdAt.toISOString(),
    updated_at: account.updatedAt.toISOString(),
    instrument: {
      id: account.product?.id ?? null,
      instrumentType: mapInstrumentType(account.product?.type ?? ""),
      instrumentDisplayName: account.nickname ?? account.product?.name ?? "",
      network: account.product?.network ?? null,
    },
  };
};



const findOrCreateBank = async (name: string) => {
  const normalized = name.trim();
  return catalogDatabase.bank.upsert({
    where: { name: normalized },
    update: {},
    create: { name: normalized, shortName: normalized },
  });
};

type ProductType =
  | "CREDIT_CARD"
  | "DEBIT_CARD"
  | "SAVINGS"
  | "CURRENT"
  | "WALLET"
  | "LOAN"
  | "DEMAT"
  | "GOLD"
  | "FD";
type CardNetwork = "VISA" | "MASTERCARD" | "RUPAY" | "AMEX" | "DINERS";

const resolveProductType = (
  instrumentType?: string,
  accountType?: string,
  fallback?: ProductType
): ProductType => {
  if (instrumentType === "CREDIT_CARD" || accountType === "CREDIT") return "CREDIT_CARD";
  if (instrumentType === "LOAN" || accountType === "LOAN") return "LOAN";
  if (instrumentType === "DEMAT" || accountType === "DEMAT") return "DEMAT";
  if (instrumentType === "WALLET" || accountType === "WALLET") return "WALLET";
  if (instrumentType === "GOLD" || accountType === "GOLD") return "GOLD";
  if (instrumentType === "FD" || accountType === "FD") return "FD";
  if (
    fallback === "CREDIT_CARD" ||
    fallback === "LOAN" ||
    fallback === "DEMAT" ||
    fallback === "WALLET" ||
    fallback === "GOLD" ||
    fallback === "FD"
  ) {
    return fallback;
  }
  return "CURRENT";
};

const findOrCreateProduct = async ({ bankId, name, type, network }: { bankId: number; name: string; type: ProductType; network?: CardNetwork | null; }) => {
  const product = await catalogDatabase.accountProduct.upsert({
    where: { bankId_name: { bankId, name } },
    update: {},
    create: { bankId, name, type, network: network ?? null },
  });
  if (product.type !== type || (network && product.network !== network)) throw new InputError("This product has a different type or network. Use a separate product name to keep existing accounts unchanged.");
  return product;
};

export const GET = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");
  const active = searchParams.get("active");
  const type = searchParams.get("type");

  const where: any = {};

  if (active !== null) where.isActive = active === "true";
  if (type) {
    where.product = {
      type: {
        in:
          type === "CREDIT"
            ? ["CREDIT_CARD"]
            : type === "LOAN"
            ? ["LOAN"]
            : type === "DEMAT"
            ? ["DEMAT"]
            : type === "WALLET"
            ? ["WALLET"]
            : type === "GOLD"
            ? ["GOLD"]
            : type === "FD"
            ? ["FD"]
            : ["DEBIT_CARD", "SAVINGS", "CURRENT"],
      },
    };
  }

  const [accounts,goldRate] = await Promise.all([prisma.financialAccount.findMany({
    where,
    include: {
      product: { include: { bank: true } },
      emis: { where: { isActive: true } },
    },
    orderBy: { id: "asc" },
  }),prisma.goldRate.findUnique({where:{id:1}})]);


  const computed = await accountBalanceMap(prisma, accounts, goldRate?.perGram ?? null);
  return NextResponse.json({ accounts: accounts.map(account => mapAccount(account, computed.get(account.id)!)) });
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const body = await request.json();
    const instrument = body.instrument;
    const accountBody = body.account;

    if (!instrument || !accountBody) {
      return NextResponse.json({ error: "instrument and account payload required" }, { status: 400 });
    }

    const user = { id: workspaceId };

    if (!user) {
      return NextResponse.json({ error: "Unable to resolve user" }, { status: 400 });
    }

    const bank = await findOrCreateBank(instrument.bank ?? "Unknown Bank");
    const productType = resolveProductType(instrument.instrumentType, accountBody.account_type);
    const product = await findOrCreateProduct({ bankId: bank.id, name: instrument.productName, type: productType, network: instrument.network ?? null });

    const principalOrBalance =
      accountBody.account_type === "LOAN" && accountBody.principal != null
        ? accountBody.principal
        : accountBody.opening_balance ?? accountBody.min_balance;

    const account = await prisma.financialAccount.create({
      data: {
        userId: user.id,
        productId: product.id,
        nickname: instrument.instrumentDisplayName ?? instrument.productName,
        maskedNumber: accountBody.maskedNumber ?? null,
        ownerName: typeof accountBody.ownerName==='string' ? accountBody.ownerName.trim().slice(0,100)||null : null,
        openedOn: accountBody.openedOn ? new Date(accountBody.openedOn) : null,
        closedOn: accountBody.closedOn ? new Date(accountBody.closedOn) : null,
        isActive: accountBody.is_active ?? true,
        openingBalance: ["GOLD", "DEMAT", "FD"].includes(productType) ? "0" : (principalOrBalance ?? 0).toString(),
        currentBalance: ["GOLD", "DEMAT", "FD"].includes(productType) && principalOrBalance != null ? principalOrBalance.toString() : null,
        availableBalance: accountBody.available_balance != null ? accountBody.available_balance.toString() : null,
        creditLimit: accountBody.credit_limit != null ? accountBody.credit_limit.toString() : null,
        interestRate: accountBody.interest_rate != null ? accountBody.interest_rate.toString() : null,
        statementDay: accountBody.statement_day ? Number(accountBody.statement_day) : null,
        dueDay: accountBody.due_day ? Number(accountBody.due_day) : null,
        grams: accountBody.grams != null ? accountBody.grams.toString() : null,
        maturityDate: accountBody.maturity_date ? new Date(accountBody.maturity_date) : null,
      },
    });

    const saved = await prisma.financialAccount.findUniqueOrThrow({ where: { id: account.id }, include: { product: { include: { bank: true } }, emis: true } });
    const rate = await prisma.goldRate.findUnique({ where: { id: 1 } });
    const values = await accountBalanceMap(prisma, [saved], rate?.perGram ?? null);
    return NextResponse.json({ account: mapAccount(saved, values.get(saved.id)!) }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});

export const PUT = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("id");
    if (!accountId) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const body = await request.json();
    const instrument = body.instrument;
    const accountBody = body.account ?? body;
    const data: any = {};
    const existingAccount = await prisma.financialAccount.findUnique({ where: { id: Number(accountId) }, include: { product: true } });
    if (!existingAccount) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const nextType = resolveProductType(instrument?.instrumentType, accountBody?.account_type, existingAccount.product.type);
    const baselineField = ["GOLD", "DEMAT", "FD"].includes(nextType) ? "currentBalance" : "openingBalance";

    if (body.nickname !== undefined) data.nickname = body.nickname;
    if(accountBody.ownerName!==undefined){if(accountBody.ownerName!==null&&typeof accountBody.ownerName!=='string')throw new InputError('Enter a valid account holder name.');data.ownerName=accountBody.ownerName?.trim().slice(0,100)||null;}
    if (body.maskedNumber !== undefined) data.maskedNumber = body.maskedNumber;
    if (body.openedOn !== undefined) data.openedOn = body.openedOn ? new Date(body.openedOn) : null;
    if (body.closedOn !== undefined) data.closedOn = body.closedOn ? new Date(body.closedOn) : null;
    if (body.is_active !== undefined) data.isActive = body.is_active;
    if (body.min_balance !== undefined) data[baselineField] = body.min_balance.toString();
    if (body.opening_balance !== undefined) data.openingBalance = body.opening_balance.toString();
    if (body.principal !== undefined) data[baselineField] = body.principal.toString();
    if (body.available_balance !== undefined) data.availableBalance = body.available_balance.toString();
    if (body.credit_limit !== undefined) data.creditLimit = body.credit_limit.toString();
    if (body.interest_rate !== undefined) data.interestRate = body.interest_rate.toString();
    if (body.statement_day !== undefined) data.statementDay = Number(body.statement_day);
    if (body.due_day !== undefined) data.dueDay = Number(body.due_day);
    if (body.grams !== undefined) data.grams = body.grams != null ? body.grams.toString() : null;
    if (body.maturity_date !== undefined) {
      data.maturityDate = body.maturity_date ? new Date(body.maturity_date) : null;
    }

    if (accountBody && typeof accountBody === "object") {
      if (accountBody.min_balance !== undefined) data[baselineField] = accountBody.min_balance.toString();
      if (accountBody.opening_balance !== undefined) data.openingBalance = accountBody.opening_balance.toString();
      if (accountBody.principal !== undefined) data[baselineField] = accountBody.principal.toString();
      if (accountBody.available_balance !== undefined) data.availableBalance = accountBody.available_balance.toString();
      if (accountBody.credit_limit !== undefined) data.creditLimit = accountBody.credit_limit.toString();
      if (accountBody.interest_rate !== undefined) data.interestRate = accountBody.interest_rate.toString();
      if (accountBody.statement_day !== undefined) data.statementDay = Number(accountBody.statement_day);
      if (accountBody.due_day !== undefined) data.dueDay = Number(accountBody.due_day);
      if (accountBody.is_active !== undefined) data.isActive = accountBody.is_active;
      if (accountBody.maskedNumber !== undefined) data.maskedNumber = accountBody.maskedNumber;
      if (accountBody.grams !== undefined) {
        data.grams = accountBody.grams != null ? accountBody.grams.toString() : null;
      }
      if (accountBody.maturity_date !== undefined) {
        data.maturityDate = accountBody.maturity_date ? new Date(accountBody.maturity_date) : null;
      }
    }

    if (instrument?.instrumentDisplayName) {
      data.nickname = instrument.instrumentDisplayName;
    }

    // Update product / bank when instrument fields are provided
    if (instrument?.bank || instrument?.productName || instrument?.instrumentType || accountBody?.account_type) {
      const existing = await prisma.financialAccount.findUnique({
        where: { id: Number(accountId) },
        include: { product: { include: { bank: true } } },
      });
      if (!existing) {
        return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }

      const bankName = instrument?.bank ?? existing.product?.bank?.name ?? "Unknown Bank";
      const bank = await findOrCreateBank(bankName);
      const productName = instrument?.productName ?? existing.product?.name ?? "Account";
      const instrumentType = instrument?.instrumentType;
      const accountType = accountBody?.account_type;

      const productType = resolveProductType(
        instrumentType,
        accountType,
        existing.product?.type as ProductType | undefined
      );

      const product = await findOrCreateProduct({
        bankId: bank.id,
        name: productName,
        type: productType,
        network: instrument?.network ?? existing.product?.network ?? null,
      });
      data.productId = product.id;
    }

    const account = await prisma.financialAccount.update({
      where: { id: Number(accountId) },
      data,
      include: { product: { include: { bank: true } }, emis: { where: { isActive: true } } },
    });

    const rate = await prisma.goldRate.findUnique({ where: { id: 1 } });
    const values = await accountBalanceMap(prisma, [account], rate?.perGram ?? null);
    return NextResponse.json({ account: mapAccount(account, values.get(account.id)!) });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});

export const DELETE = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("id");
    if (!accountId) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await prisma.financialAccount.delete({ where: { id: Number(accountId) } });
    return NextResponse.json({ success: true, accountId: Number(accountId) });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});
