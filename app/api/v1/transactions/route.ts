import {enrichCardBills,cardPaymentInclude} from '@/lib/services/card-breakdown';
import {enabledChannelRules} from '@/lib/channels/service';
import { applyResolvedTags } from '@/lib/tags/resolve';
import { enabledRules } from '@/lib/tags/service';
import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { InputError, positiveMoney, validDate } from '@/lib/services/ledger-movements';
import { NextRequest, NextResponse } from "next/server";

const mapTransaction = (transaction: any) => ({
  txn_id: transaction.id,
  cardBreakdown:transaction.cardBreakdown,
  spendingParts:transaction.spendingParts,
  paymentInstrumentId:transaction.paymentInstrumentId,
  paymentInstrument:transaction.paymentInstrument,
  ...transaction.effectiveTag,
  ...transaction.effectiveChannel,
  paymentChannelOverride:transaction.paymentChannelOverride,
  source: transaction.source,
  source_statement_id:transaction.sourceStatementId,
  status: transaction.status,
  currency: transaction.currency,
  transfer_group: transaction.transferGroup,
  movement_reference: transaction.referenceId && /^(transfer|repayment)_/.test(transaction.referenceId) ? transaction.referenceId : undefined,
  account_id: transaction.accountId,
  txn_ts: transaction.timestamp.toISOString(),
  amount: Number(transaction.amount),
  direction: transaction.direction,
  merchant: transaction.merchant?.name ?? transaction.notes ?? "Unknown",
  notes: transaction.notes,
  userNote: transaction.userNote,
  created_at: transaction.createdAt.toISOString(),
  account: transaction.account
    ? {
        account_id: transaction.account.id,
        bank: transaction.account.product?.bank?.name ?? "",
        product_name: transaction.account.product?.name ?? "",
        account_type:
          transaction.account.product?.type === "CREDIT_CARD"
            ? "CREDIT"
            : transaction.account.product?.type === "LOAN"
            ? "LOAN"
            : transaction.account.product?.type === "DEMAT"
            ? "DEMAT"
            : transaction.account.product?.type === "WALLET"
            ? "WALLET"
            : "BANK",
      }
    : undefined,
});

export const GET = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get("accountId") ?? searchParams.get("account_id");
  const merchantId = searchParams.get("merchantId") ?? searchParams.get("merchant_id");
  const fromDate = searchParams.get("from_date") ?? searchParams.get("fromDate");
  const toDate = searchParams.get("to_date") ?? searchParams.get("toDate");
  const direction = searchParams.get("direction");
  const limit = Math.min(parseInt(searchParams.get("limit") || "50"), 100);
  const offset = parseInt(searchParams.get("offset") || "0");

  const legacy = searchParams.get('source') === 'LEGACY';
  const where: any = { source: legacy ? 'LEGACY' : 'BANK_STATEMENT' };
  if (accountId) where.accountId = parseInt(accountId, 10);
  if (merchantId) where.merchantId = parseInt(merchantId, 10);
  if (direction) where.direction = direction;
  if (fromDate) where.timestamp = { gte: new Date(fromDate) };
  if (toDate) where.timestamp = { ...(where.timestamp ?? {}), lte: new Date(toDate) };

  const [total,transactions,rules,channelRules]=await Promise.all([
   prisma.transaction.count({where}),
   prisma.transaction.findMany({
    where,
    orderBy: { timestamp: "desc" },
    take: limit,
    skip: offset,
    include: { paymentInstrument:true, account: { include: { product: { include: { bank: true } } } }, merchant: {include:{category:true}}, auditLabel:true, tagSelection:{include:{tag:true}} },
  }),enabledRules(prisma),enabledChannelRules(prisma)]);

  const statements=await prisma.cardStatement.findMany({where:{OR:[{billTransactionId:{in:transactions.map(t=>t.id)}},{payments:{some:{billTransactionId:{in:transactions.map(t=>t.id)}}}}]},include:{lines:{include:{tag:true}},payments:{include:cardPaymentInclude}}});
  return NextResponse.json({
    transactions: enrichCardBills(applyResolvedTags(transactions,rules,channelRules),statements,rules).map(mapTransaction),
    pagination: { total, limit, offset },
  });
});

const readOnly = () => NextResponse.json({ error: 'Transactions come from reviewed bank statements. Upload or review a bank statement to add entries; use Audit to classify them.' }, { status: 405 });
export const POST = readOnly;
export const PUT = readOnly;
export const DELETE = readOnly;
