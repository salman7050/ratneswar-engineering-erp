import "server-only";
import { nextInvoiceSerial } from "@/lib/invoice-sequence";
import { prisma } from "@/lib/prisma";
import { financialYear } from "@/lib/document-number";
import { resolveStoredFileUrl } from "@/lib/supabase/storage-server";

export async function getInvoices() {
  await prisma.invoice.updateMany({
    where: { status: "GENERATED", dueDate: { lt: new Date() } },
    data: { status: "OVERDUE" },
  });
  const invoices = await prisma.invoice.findMany({
    orderBy: { date: "desc" },
    include: {
      site: { select: { name: true, siteCode: true, ownership: true } },
      clientAccount: { select: { name: true } },
      subcontractor: { select: { name: true } },
      payments: { select: { amount: true } },
    },
  });
  return invoices.map((invoice) => ({
    ...invoice,
    taxableValue: Number(invoice.taxableValue),
    taxAmount: Number(invoice.taxAmount),
    grandTotal: Number(invoice.grandTotal),
    amountPaid: invoice.payments.reduce((sum, payment) => sum + Number(payment.amount), 0),
  }));
}

export async function getInvoiceDetail(id: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      payments: { orderBy: { date: "desc" } },
      site: { include: { clientAccount: true, subcontractor: true } },
      clientAccount: true,
      subcontractor: true,
      signatureAsset: true,
      billingContract: true,
      bankAccount: true,
    },
  });
  if (!invoice) return null;
  const signaturePreviewUrl = invoice.signatureAsset?.imageUrl ? await resolveStoredFileUrl(invoice.signatureAsset.imageUrl) : null;

  return {
    ...invoice,
    signaturePreviewUrl,
    taxableValue: Number(invoice.taxableValue),
    taxAmount: Number(invoice.taxAmount),
    grandTotal: Number(invoice.grandTotal),
    items: invoice.items.map((item) => ({
      ...item,
      quantity: Number(item.quantity),
      rate: Number(item.rate),
      gstPercent: Number(item.gstPercent),
      taxAmount: Number(item.taxAmount),
      amount: Number(item.amount),
    })),
    payments: invoice.payments.map((payment) => ({ ...payment, amount: Number(payment.amount) })),
  };
}

export async function suggestNextInvoiceNumber(): Promise<string> {
  const fy = financialYear();
  return `RE/INV/${fy}/${String(await nextInvoiceSerial(fy)).padStart(3, "0")}`;
}

export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof getInvoiceDetail>>>;
export type InvoiceListItem = Awaited<ReturnType<typeof getInvoices>>[number];

export async function getInvoiceMasterOptions() {
  const [clients, subcontractors] = await Promise.all([
    prisma.client.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.subcontractor.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);
  return { clients, subcontractors };
}

export async function getBillingTemplateSource(id: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, select: {
    billingContractId: true, buyerName: true, siteId: true, clientId: true, subcontractorId: true,
    referenceNo: true, referenceDate: true, paymentTerms: true, destination: true, tenderNo: true,
    poRefNo: true, buyerOrderDate: true, gstType: true, remarks: true,
    items: { orderBy: { sortOrder: "asc" }, select: { workCategory: true, description: true,
      testingDescription: true, hsnCode: true, unit: true, quantity: true, rate: true, gstPercent: true } },
  } });
  if (!invoice) return undefined;
  const dateValue = (date: Date | null) => date?.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const referenceNo = invoice.referenceNo?.replace(/(?:^| \/ )RA[ -]*\d+$/i, "").trim() || null;
  return { ...invoice, referenceNo, referenceDate: dateValue(invoice.referenceDate), buyerOrderDate: dateValue(invoice.buyerOrderDate),
    items: invoice.items.map(item => ({ ...item, quantity: Number(item.quantity), rate: Number(item.rate), gstPercent: Number(item.gstPercent) })) };
}

export type BillingTemplateSource = NonNullable<Awaited<ReturnType<typeof getBillingTemplateSource>>>;

const invoiceDefaultsLineFields = {
  description: true, testingDescription: true, hsnCode: true,
  unit: true, quantity: true, rate: true, gstPercent: true,
} as const;

export async function getInvoiceDefaults() {
  const [contracts, invoices] = await Promise.all([
    prisma.billingContract.findMany({
      where: { active: true },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      select: {
        id: true, title: true, contractNo: true, startDate: true, creditDays: true,
        cycleStartDay: true, clientId: true, siteId: true, subcontractorId: true,
        buyerOrderNo: true, buyerOrderDate: true, destination: true, tenderNo: true,
        paymentTerms: true, gstType: true, notes: true,
        site: { select: { clientId: true } },
        lineTemplates: {
          where: { active: true }, orderBy: { sortOrder: "asc" },
          select: { ...invoiceDefaultsLineFields, category: true },
        },
      },
    }),
    prisma.invoice.findMany({
      where: { billingContractId: null, OR: [{ clientId: { not: null } }, { siteId: { not: null } }] },
      distinct: ["clientId", "siteId", "subcontractorId"],
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, invoiceNo: true, date: true, dueDate: true, invoiceType: true,
        billingMonth: true, periodFrom: true, periodTo: true,
        clientId: true, siteId: true, subcontractorId: true, bankAccountId: true,
        buyerName: true, buyerAddress: true, buyerGstin: true, buyerPan: true,
        placeOfSupply: true, referenceNo: true, referenceDate: true, poRefNo: true,
        buyerOrderDate: true, destination: true, tenderNo: true, tenderId: true,
        dispatchThrough: true, paymentTerms: true, termsOfDelivery: true, gstType: true, remarks: true,
        items: { orderBy: { sortOrder: "asc" }, select: { ...invoiceDefaultsLineFields, workCategory: true } },
      },
    }),
  ]);
  return {
    contracts: contracts.map(({ site, clientId, lineTemplates, ...contract }) => ({
      ...contract,
      clientId: clientId ?? site.clientId,
      items: lineTemplates.map(({ category, quantity, rate, gstPercent, ...line }) => ({
        ...line, workCategory: category, quantity: String(quantity), rate: String(rate), gstPercent: String(gstPercent),
      })),
    })).filter((contract) => contract.clientId),
    invoices: invoices.map(({ items, ...invoice }) => ({
      ...invoice,
      items: items.map(({ quantity, rate, gstPercent, ...line }) => ({
        ...line, quantity: String(quantity), rate: String(rate), gstPercent: String(gstPercent),
      })),
    })),
  };
}

export type InvoiceDefaults = Awaited<ReturnType<typeof getInvoiceDefaults>>;
