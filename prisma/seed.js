import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is not set");
}

const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 });
const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({ adapter, log: ["info", "warn", "error"] });

async function main() {
  // Banks
  const banks = [
    { name: "HDFC", shortName: "HDFC" },
    { name: "ICICI", shortName: "ICICI" },
    { name: "SBI", shortName: "SBI" },
    { name: "Axis", shortName: "AXIS" },
  ];

  await prisma.bank.createMany({ data: banks, skipDuplicates: true });

  // Account products
  const hdfc = await prisma.bank.findUnique({ where: { name: "HDFC" } });
  const icici = await prisma.bank.findUnique({ where: { name: "ICICI" } });

  const products = [];
  if (hdfc) {
    products.push({ bankId: hdfc.id, name: "HDFC Millennia", type: "CREDIT_CARD", network: "VISA", annualFee: "0" });
    products.push({ bankId: hdfc.id, name: "HDFC Savings", type: "SAVINGS", annualFee: null });
  }
  if (icici) {
    products.push({ bankId: icici.id, name: "ICICI Amazon Pay", type: "CREDIT_CARD", network: "MASTERCARD", annualFee: "500" });
  }

  if (products.length > 0) await prisma.accountProduct.createMany({ data: products, skipDuplicates: true });

  // Users
  const alice = await prisma.user.upsert({ where: { email: "alice@example.com" }, update: {}, create: { name: "Alice", email: "alice@example.com" } });
  const bob = await prisma.user.upsert({ where: { email: "bob@example.com" }, update: {}, create: { name: "Bob", email: "bob@example.com" } });

  // Create financial accounts for users using existing products
  const prod = await prisma.accountProduct.findFirst();
  if (prod) {
    await prisma.financialAccount.createMany({
      data: [
        { userId: alice.id, productId: prod.id, nickname: "Primary", maskedNumber: "****1234", openedOn: new Date(), isActive: true, currentBalance: "10000.00" },
        { userId: bob.id, productId: prod.id, nickname: "Travel", maskedNumber: "****4321", openedOn: new Date(), isActive: true, currentBalance: "2500.00" },
      ],
      skipDuplicates: true,
    });
  }

  // Merchant categories and merchants
  await prisma.merchantCategory.createMany({ data: [{ name: "Groceries" }, { name: "Fuel" }, { name: "Utilities" }], skipDuplicates: true });
  const groceries = await prisma.merchantCategory.findUnique({ where: { name: "Groceries" } });
  if (groceries) {
    await prisma.merchant.createMany({ data: [{ name: "BigMart", categoryId: groceries.id }, { name: "LocalVeg", categoryId: groceries.id }], skipDuplicates: true });
  }

  // Transactions (sample)
  const accounts = await prisma.financialAccount.findMany({ take: 2 });
  const merchant = await prisma.merchant.findFirst();

  if (accounts.length && merchant) {
    await prisma.transaction.createMany({
      data: [
        { accountId: accounts[0].id, merchantId: merchant.id, timestamp: new Date(), amount: "95.00", currency: "INR", direction: "DEBIT", status: "POSTED", notes: "Lunch", referenceId: null },
        { accountId: accounts[0].id, merchantId: merchant.id, timestamp: new Date(), amount: "150.00", currency: "INR", direction: "DEBIT", status: "POSTED", notes: "Groceries", referenceId: null },
      ],
      skipDuplicates: true,
    });
  }

  // Balance snapshots
  if (accounts.length) {
    await prisma.balanceSnapshot.createMany({ data: [{ accountId: accounts[0].id, snapshotTime: new Date(), balance: "9905.00" }], skipDuplicates: true });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });