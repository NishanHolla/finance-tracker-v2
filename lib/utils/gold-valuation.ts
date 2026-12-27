import { Prisma } from "@prisma/client";

export function goldValue(grams: Prisma.Decimal | null, rate: Prisma.Decimal | null): number | null {
  if (grams == null || rate == null) return null;
  return Number(grams.times(rate).toDecimalPlaces(2));
}

export function validGoldRate(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,8}(\.\d{1,2})?$/.test(value) && Number(value) > 0;
}
