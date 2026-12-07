import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Client = Prisma.TransactionClient;

async function historyFloor(fy: string, tx: Client) {
  const pattern = "^RE/INV/" + fy + "/([0-9]+)$";
  const [row] = await tx.$queryRaw<{ floor: string }[]>`
    SELECT (COALESCE(MAX(substring("invoiceNo" from ${pattern})::numeric), 0) + 1)::text AS floor
    FROM invoices WHERE "invoiceNo" LIKE ${"RE/INV/" + fy + "/%"}`;
  return Number(row!.floor);
}

export async function nextInvoiceSerial(fy: string, tx: Client = prisma) {
  const [floor, sequence] = await Promise.all([
    historyFloor(fy, tx),
    tx.documentSequence.findUnique({ where: { kind_financialYear: { kind: "INVOICE", financialYear: fy } } }),
  ]);
  return Math.max(floor, sequence?.nextValue ?? 1);
}

export async function reserveInvoiceSerial(fy: string, tx: Client) {
  const floor = await historyFloor(fy, tx);
  const [row] = await tx.$queryRaw<{ serial: number }[]>`
    INSERT INTO document_sequences (id, kind, "financialYear", "nextValue", "updatedAt")
    VALUES (${crypto.randomUUID()}, 'INVOICE', ${fy}, ${floor + 1}::int, now())
    ON CONFLICT (kind, "financialYear") DO UPDATE
    SET "nextValue" = GREATEST(document_sequences."nextValue", EXCLUDED."nextValue" - 1) + 1, "updatedAt" = now()
    RETURNING "nextValue" - 1 AS serial`;
  return row!.serial;
}

export async function advanceInvoiceSerial(fy: string, serial: number, tx: Client) {
  if (serial < await historyFloor(fy, tx)) return false;
  const count = await tx.$executeRaw`
    INSERT INTO document_sequences (id, kind, "financialYear", "nextValue", "updatedAt")
    VALUES (${crypto.randomUUID()}, 'INVOICE', ${fy}, ${serial}::int, now())
    ON CONFLICT (kind, "financialYear") DO UPDATE
    SET "nextValue" = EXCLUDED."nextValue", "updatedAt" = now()
    WHERE document_sequences."nextValue" <= EXCLUDED."nextValue"`;
  return count === 1;
}
