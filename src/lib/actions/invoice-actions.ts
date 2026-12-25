"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorize, ok, fail, zodError } from "@/lib/actions/action-utils";
import { generateDocumentNumber } from "@/lib/document-number";

const itemSchema = z.object({
  workCategory: z.enum(["O_AND_M", "MAINTENANCE", "TESTING", "INSTALLATION", "MATERIAL", "OTHER"]).default("OTHER"),
  description: z.string().min(1),
  testingDescription: z.string().max(1200).optional().nullable(),
  hsnCode: z.string().min(1),
  unit: z.string().min(1).default("Nos"),
  quantity: z.coerce.number().positive(),
  rate: z.coerce.number().nonnegative(),
  gstPercent: z.coerce.number().min(0).max(100).default(18),
});

const invoiceSchema = z.object({
  date: z.coerce.date(),
  dueDate: z.coerce.date().optional().nullable(),
  invoiceType: z.enum(["STANDARD", "MONTHLY_SITE", "SUBCONTRACT"]).default("STANDARD"),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/).optional().nullable().or(z.literal("")),
  periodFrom: z.coerce.date().optional().nullable(),
  periodTo: z.coerce.date().optional().nullable(),
  buyerName: z.string().min(1),
  buyerAddress: z.string().optional().nullable(),
  buyerGstin: z.string().optional().nullable(),
  buyerPan: z.string().optional().nullable(),
  placeOfSupply: z.string().optional().nullable(),
  referenceNo: z.string().optional().nullable(),
  referenceDate: z.coerce.date().optional().nullable(),
  poRefNo: z.string().optional().nullable(),
  buyerOrderDate: z.coerce.date().optional().nullable(),
  destination: z.string().optional().nullable(),
  tenderNo: z.string().optional().nullable(),
  dispatchThrough: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  termsOfDelivery: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  gstType: z.enum(["SGST_CGST", "IGST"]),
  siteId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  subcontractorId: z.string().optional().nullable(),
  billingContractId: z.string().optional().nullable(),
  tenderId: z.string().optional().nullable(),
  bankAccountId: z.string().optional().nullable(),
  includeSignature: z.boolean().default(false),
  signatureAssetId: z.string().optional().nullable(),
  items: z.array(itemSchema).min(1, "Add at least one line item"),
});

function cleanEmpty<T extends Record<string, unknown>>(data: T): T {
  const out = { ...data };
  for (const key of Object.keys(out)) if (out[key] === "") (out as Record<string, unknown>)[key] = null;
  return out;
}

function computeItems(items: z.infer<typeof itemSchema>[]) {
  const computed = items.map((item, sortOrder) => {
    const amount = Math.round(item.quantity * item.rate * 100) / 100;
    const taxAmount = Math.round(amount * item.gstPercent) / 100;
    return { ...item, sortOrder, amount, taxAmount };
  });
  const taxableValue = Math.round(computed.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
  const taxAmount = Math.round(computed.reduce((sum, item) => sum + item.taxAmount, 0) * 100) / 100;
  const grandTotal = Math.round((taxableValue + taxAmount) * 100) / 100;
  return { computed, taxableValue, taxAmount, grandTotal };
}

export async function createInvoice(input: z.infer<typeof invoiceSchema>) {
  const { user, error } = await authorize("invoices", "create");
  if (!user) return error;
  const parsed = invoiceSchema.safeParse(input);
  if (!parsed.success) return zodError(parsed.error);

  const { items, ...rest } = parsed.data;
  const totals = computeItems(items);
  const invoice = await (async () => {
    try {
      return await prisma.$transaction(async (tx) => {
        const invoiceNo = await generateDocumentNumber("INVOICE", rest.date, tx);
        return tx.invoice.create({
          data: {
            ...cleanEmpty(rest),
            invoiceNo,
            taxableValue: totals.taxableValue,
            taxAmount: totals.taxAmount,
            grandTotal: totals.grandTotal,
            createdById: user.id,
            items: { create: totals.computed },
          },
        });
      });
    } catch (error) {
      if (rest.billingContractId && rest.billingMonth &&
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" &&
          await prisma.invoice.findUnique({
            where: { billingContractId_billingMonth: { billingContractId: rest.billingContractId, billingMonth: rest.billingMonth } },
            select: { id: true },
          })) return null;
      throw error;
    }
  })();
  if (!invoice) return fail("An invoice already exists for this billing template and month.");

  await prisma.auditLog.create({ data: { action: "INVOICE_GENERATED", entityType: "Invoice", entityId: invoice.id, userId: user.id, metadata: { invoiceNo: invoice.invoiceNo, invoiceType: invoice.invoiceType } } });
  revalidatePath("/invoices");
  revalidatePath("/billing");
  return ok(invoice);
}

export async function updateInvoice(id: string, input: z.infer<typeof invoiceSchema>) {
  const { user, error } = await authorize("invoices", "edit");
  if (!user) return error;
  const parsed = invoiceSchema.safeParse(input);
  if (!parsed.success) return zodError(parsed.error);

  const { items, ...rest } = parsed.data;
  const totals = computeItems(items);
  const invoice = await prisma.$transaction(async (tx) => {
    await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
    return tx.invoice.update({
      where: { id },
      data: {
        ...cleanEmpty(rest),
        taxableValue: totals.taxableValue,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
        items: { create: totals.computed },
      },
    });
  });

  await prisma.auditLog.create({ data: { action: "INVOICE_UPDATED", entityType: "Invoice", entityId: id, userId: user.id } });
  revalidatePath("/invoices");
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/billing");
  return ok(invoice);
}

export async function deleteInvoice(id: string) {
  const { user, error } = await authorize("invoices", "delete");
  if (!user) return error;
  const deleted = await prisma.$transaction(async tx => {
    const { count } = await tx.invoice.deleteMany({
      where: { id, status: "DRAFT", payments: { none: {} } },
    });
    if (!count) return false;
    await tx.auditLog.create({ data: { action: "INVOICE_DELETED", entityType: "Invoice", entityId: id, userId: user.id } });
    return true;
  }, { isolationLevel: "Serializable" });
  if (!deleted) return fail("Only an unpaid draft can be deleted.");
  revalidatePath("/invoices");
  revalidatePath("/billing");
  return ok(undefined);
}

export async function finalizeInvoice(id: string) {
  const { user, error } = await authorize("invoices", "edit");
  if (!user) return error;
  const finalized = await prisma.$transaction(async tx => {
    const { count } = await tx.invoice.updateMany({ where: { id, status: "DRAFT" }, data: { status: "GENERATED" } });
    if (!count) return false;
    await tx.auditLog.create({ data: { action: "INVOICE_FINALIZED", entityType: "Invoice", entityId: id, userId: user.id } });
    return true;
  });
  if (!finalized) return fail("This invoice is no longer a draft.");
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/invoices");
  revalidatePath("/billing");
  return ok(undefined);
}

export async function updateInvoiceStatus(id: string, status: "DRAFT" | "GENERATED" | "PAID" | "OVERDUE") {
  const { user, error } = await authorize("invoices", "edit");
  if (!user) return error;
  const invoice = await prisma.invoice.update({ where: { id }, data: { status } });
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/invoices");
  return ok(invoice);
}

const paymentSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive(),
  date: z.coerce.date(),
  mode: z.string().min(1),
  reference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function recordPayment(input: z.infer<typeof paymentSchema>) {
  const { user, error } = await authorize("invoices", "edit");
  if (!user) return error;
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return zodError(parsed.error);
  const invoice = await prisma.invoice.findUnique({ where: { id: parsed.data.invoiceId }, include: { payments: true } });
  if (!invoice) return fail("Invoice not found.");

  const record = await prisma.$transaction(async (tx) => {
    const payment = await tx.paymentRecord.create({ data: parsed.data });
    const totalPaid = invoice.payments.reduce((sum, entry) => sum + Number(entry.amount), 0) + parsed.data.amount;
    if (totalPaid >= Number(invoice.grandTotal)) await tx.invoice.update({ where: { id: invoice.id }, data: { status: "PAID" } });
    return payment;
  });
  revalidatePath(`/invoices/${parsed.data.invoiceId}`);
  revalidatePath("/invoices");
  return ok(record);
}

export async function deletePayment(id: string, invoiceId: string) {
  const { user, error } = await authorize("invoices", "edit");
  if (!user) return error;
  await prisma.$transaction(async (tx) => {
    await tx.paymentRecord.delete({ where: { id } });
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } });
    if (invoice) {
      const paid = invoice.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
      const nextStatus = paid >= Number(invoice.grandTotal) ? "PAID" : invoice.dueDate && invoice.dueDate < new Date() ? "OVERDUE" : "GENERATED";
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: nextStatus } });
    }
  });
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
  return ok(undefined);
}

export async function repeatInvoice(sourceId: string, invoiceDate: string, requestId: string) {
  const { user, error } = await authorize("invoices", "create");
  if (!user) return error;

  const input = z.object({
    sourceId: z.string().min(1),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    requestId: z.string().uuid(),
  }).safeParse({ sourceId, invoiceDate, requestId });
  if (!input.success) return fail("Enter a valid invoice date.");

  const date = new Date(invoiceDate + "T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== invoiceDate) return fail("Enter a valid invoice date.");
  const auditId = "invoice-repeat-" + requestId;
  const result = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${auditId}, 0))`;
    const prior = await tx.auditLog.findUnique({ where: { id: auditId } });
    if (prior) {
      if (prior.userId !== user.id || prior.action !== "INVOICE_REPEATED") return null;
      return tx.invoice.findUnique({ where: { id: prior.entityId }, select: { id: true } });
    }

    const source = await tx.invoice.findUnique({
      where: { id: sourceId },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    if (!source || source.billingContractId || !source.items.length) return null;

    const monthShift = (date.getUTCFullYear() - source.date.getUTCFullYear()) * 12
      + date.getUTCMonth() - source.date.getUTCMonth();
    const shiftPeriod = (value: Date | null) => {
      if (!value) return null;
      const indiaTime = new Date(value.getTime() + 330 * 60_000);
      const year = indiaTime.getUTCFullYear();
      const month = indiaTime.getUTCMonth();
      const oldLast = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const newLast = new Date(Date.UTC(year, month + monthShift + 1, 0)).getUTCDate();
      const day = indiaTime.getUTCDate();
      indiaTime.setUTCDate(1);
      indiaTime.setUTCMonth(month + monthShift, day === oldLast ? newLast : Math.min(day, newLast));
      return new Date(indiaTime.getTime() - 330 * 60_000);
    };

    const invoiceNo = await generateDocumentNumber("INVOICE", date, tx);
    const invoice = await tx.invoice.create({
      data: {
        invoiceNo, date, status: "DRAFT", createdById: user.id,
        invoiceType: source.invoiceType,
        billingMonth: source.billingMonth ? shiftPeriod(new Date(source.billingMonth + "-01T00:00:00Z"))?.toISOString().slice(0, 7) : null,
        dueDate: source.dueDate ? new Date(date.getTime() + source.dueDate.getTime() - source.date.getTime()) : null,
        periodFrom: shiftPeriod(source.periodFrom), periodTo: shiftPeriod(source.periodTo),
        buyerName: source.buyerName, buyerAddress: source.buyerAddress, buyerGstin: source.buyerGstin,
        buyerPan: source.buyerPan, placeOfSupply: source.placeOfSupply, referenceNo: source.referenceNo,
        referenceDate: source.referenceDate, poRefNo: source.poRefNo, buyerOrderDate: source.buyerOrderDate,
        destination: source.destination, tenderNo: source.tenderNo, dispatchThrough: source.dispatchThrough,
        paymentTerms: source.paymentTerms, termsOfDelivery: source.termsOfDelivery, remarks: source.remarks,
        gstType: source.gstType, taxableValue: source.taxableValue, taxAmount: source.taxAmount,
        grandTotal: source.grandTotal, siteId: source.siteId, clientId: source.clientId,
        subcontractorId: source.subcontractorId, tenderId: source.tenderId, bankAccountId: source.bankAccountId,
        includeSignature: source.includeSignature, signatureAssetId: source.signatureAssetId,
        items: { create: source.items.map(({ id, invoiceId, ...item }) => item) },
      },
      select: { id: true },
    });
    await tx.auditLog.create({ data: { id: auditId, action: "INVOICE_REPEATED", entityType: "Invoice",
      entityId: invoice.id, userId: user.id, metadata: { sourceId, invoiceNo } } });
    return invoice;
  });
  if (!result) return fail("Could not repeat this invoice. For linked monthly invoices, use the billing template.");
  revalidatePath("/invoices");
  revalidatePath("/billing");
  return ok(result);
}

export async function changeInvoiceSerial(input: { id: string; previous: string; serial: number }) {
  const { user, error } = await authorize("invoices", "edit");
  if (!user) return error;
  const parsed = z.object({
    id: z.string().min(1), previous: z.string().regex(/^RE\/INV\/\d{2}-\d{2}\/\d+$/),
    serial: z.number().int().min(1).max(9999999),
  }).safeParse(input);
  if (!parsed.success) return fail("Enter a valid invoice serial.");
  const { id, previous, serial } = parsed.data;
  const financialYear = previous.split("/")[2]!;
  const invoiceNo = `RE/INV/${financialYear}/${String(serial).padStart(3, "0")}`;
  try {
    await prisma.$transaction(async tx => {
      await tx.documentSequence.upsert({
        where: { kind_financialYear: { kind: "INVOICE", financialYear } },
        create: { kind: "INVOICE", financialYear, nextValue: serial + 1 },
        update: { updatedAt: new Date() },
      });
      await tx.documentSequence.updateMany({
        where: { kind: "INVOICE", financialYear, nextValue: { lte: serial } },
        data: { nextValue: serial + 1 },
      });
      await tx.invoice.update({ where: { id, invoiceNo: previous }, data: { invoiceNo } });
      await tx.auditLog.create({ data: { userId: user.id, action: "INVOICE_RENUMBERED",
        entityType: "Invoice", entityId: id, metadata: { previous, invoiceNo } } });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return fail("That invoice number is already used.");
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") return fail("Refresh to see the latest invoice number.");
    throw err;
  }
  revalidatePath("/invoices");
  revalidatePath(`/invoices/${id}`);
  return ok({ invoiceNo });
}
