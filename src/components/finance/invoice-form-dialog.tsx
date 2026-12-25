"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, ShieldCheck, Stamp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { changeInvoiceSerial, createInvoice, updateInvoice } from "@/lib/actions/invoice-actions";
import { useAction } from "@/hooks/use-action";
import type { InvoiceDefaults, InvoiceDetail } from "@/lib/queries/invoices";

const CATEGORIES = [["O_AND_M", "O&M"], ["MAINTENANCE", "Maintenance"], ["TESTING", "KVI / KV Testing"], ["INSTALLATION", "Installation"], ["MATERIAL", "Material"], ["OTHER", "Other"]] as const;

type InvoiceLine = {
  workCategory: string;
  description: string;
  testingDescription: string;
  hsnCode: string;
  unit: string;
  quantity: string;
  rate: string;
  gstPercent: string;
};

const blankLine = (): InvoiceLine => ({ workCategory: "OTHER", description: "", testingDescription: "", hsnCode: "998717", unit: "Nos", quantity: "1", rate: "0", gstPercent: "18" });
const dateInput = (value: Date | string | null | undefined) => value ? new Date(value).toISOString().slice(0, 10) : "";

const indiaDate = (value: Date | string | null | undefined) => value
  ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value))
  : "";

function shiftDate(value: string, months: number) {
  if (!value) return "";
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const sourceEnd = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const targetEnd = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return dateInput(new Date(Date.UTC(year, month - 1 + months, day === sourceEnd ? targetEnd : Math.min(day, targetEnd))));
}

function InvoiceLines({ lines, onChange }: { lines: InvoiceLine[]; onChange: (lines: InvoiceLine[]) => void }) {
  function patch(index: number, key: keyof InvoiceLine, value: string) { onChange(lines.map((line, i) => i === index ? { ...line, [key]: value } : line)); }
  return <div className="flex flex-col gap-3">
    {lines.map((line, index) => <div key={index} className="rounded-xl border border-border bg-muted/25 p-3">
      <div className="mb-2 flex items-center justify-between"><span className="text-xs font-bold text-muted-foreground">ITEM {index + 1}</span>{lines.length > 1 && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(lines.filter((_, i) => i !== index))}>Remove</Button>}</div>
      <div className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2"><Label>Work Type</Label><Select value={line.workCategory} onValueChange={(v) => patch(index, "workCategory", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
        <div className="sm:col-span-4"><Label>Particulars / Description</Label><Textarea required value={line.description} onChange={(e) => patch(index, "description", e.target.value)} /></div>
        <div className="sm:col-span-6"><Label>KVI / KV Testing Description (optional extra column)</Label><Input value={line.testingDescription} onChange={(e) => patch(index, "testingDescription", e.target.value)} placeholder="Testing details and report reference" /></div>
        <div><Label>HSN/SAC</Label><Input value={line.hsnCode} onChange={(e) => patch(index, "hsnCode", e.target.value)} /></div>
        <div><Label>Unit</Label><Input value={line.unit} onChange={(e) => patch(index, "unit", e.target.value)} /></div>
        <div><Label>Quantity</Label><Input type="number" step="0.01" value={line.quantity} onChange={(e) => patch(index, "quantity", e.target.value)} /></div>
        <div><Label>Rate</Label><Input type="number" step="0.01" value={line.rate} onChange={(e) => patch(index, "rate", e.target.value)} /></div>
        <div><Label>GST %</Label><Input type="number" step="0.01" value={line.gstPercent} onChange={(e) => patch(index, "gstPercent", e.target.value)} /></div>
        <div className="flex items-end justify-end pb-2 text-sm font-bold">₹{(Number(line.quantity || 0) * Number(line.rate || 0)).toLocaleString("en-IN")}</div>
      </div>
    </div>)}
    <Button type="button" variant="outline" onClick={() => onChange([...lines, blankLine()])}><Plus /> Add Item</Button>
  </div>;
}

export function InvoiceFormDialog({
  invoice,
  suggestedNo,
  sites,
  bankAccounts,
  clients = [],
  subcontractors = [],
  signatures = [],
  defaults,
}: {
  invoice?: InvoiceDetail;
  defaults?: InvoiceDefaults;
  suggestedNo: string;
  sites: { id: string; name: string; siteCode?: string | null; ownership?: string; clientId?: string | null; subcontractorId?: string | null; defaultDestination?: string | null; defaultPaymentTerms?: string | null; defaultTenderNo?: string | null; defaultBuyerOrderNo?: string | null; defaultBuyerOrderDate?: Date | string | null }[];
  bankAccounts: { id: string; bankName: string; accountNo: string }[];
  clients?: { id: string; name: string; legalName?: string | null; address?: string | null; gstin?: string | null; pan?: string | null }[];
  subcontractors?: { id: string; name: string; legalName?: string | null; address?: string | null; gstin?: string | null; pan?: string | null; bankName?: string | null; accountNo?: string | null; ifsc?: string | null; branch?: string | null }[];
  signatures?: { id: string; name: string; isDefault: boolean; previewUrl: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const isEdit = Boolean(invoice);
  const defaultSignature = signatures.find((entry) => entry.isDefault)?.id || signatures[0]?.id || "";
  const [partyChoice, setPartyChoice] = React.useState(invoice?.clientId ? `client:${invoice.clientId}` : "manual");
  const [form, setForm] = React.useState({
    date: indiaDate(invoice?.date) || indiaDate(new Date()),
    dueDate: indiaDate(invoice?.dueDate),
    invoiceType: invoice?.invoiceType ?? "STANDARD",
    billingMonth: invoice?.billingMonth ?? "",
    periodFrom: indiaDate(invoice?.periodFrom),
    periodTo: indiaDate(invoice?.periodTo),
    buyerName: invoice?.buyerName ?? "",
    buyerAddress: invoice?.buyerAddress ?? "",
    buyerGstin: invoice?.buyerGstin ?? "",
    buyerPan: invoice?.buyerPan ?? "",
    placeOfSupply: invoice?.placeOfSupply ?? "Gujarat",
    referenceNo: invoice?.referenceNo ?? "",
    referenceDate: indiaDate(invoice?.referenceDate),
    poRefNo: invoice?.poRefNo ?? "",
    buyerOrderDate: indiaDate(invoice?.buyerOrderDate),
    destination: invoice?.destination ?? "",
    tenderNo: invoice?.tenderNo ?? "",
    tenderId: invoice?.tenderId ?? null,
    dispatchThrough: invoice?.dispatchThrough ?? "Service / Site Execution",
    paymentTerms: invoice?.paymentTerms ?? "Within 30 Days",
    termsOfDelivery: invoice?.termsOfDelivery ?? "As per approved scope of work and contract conditions.",
    remarks: invoice?.remarks ?? "",
    gstType: invoice?.gstType ?? "SGST_CGST",
    siteId: invoice?.siteId ?? "",
    clientId: invoice?.clientId ?? "",
    subcontractorId: invoice?.subcontractorId ?? "",
    billingContractId: invoice?.billingContractId ?? "",
    bankAccountId: invoice?.bankAccountId ?? bankAccounts[0]?.id ?? "",
    includeSignature: invoice?.includeSignature ?? false,
    signatureAssetId: invoice?.signatureAssetId || defaultSignature,
  });
  const [lines, setLines] = React.useState<InvoiceLine[]>(invoice?.items.map((item) => ({
    workCategory: item.workCategory,
    description: item.description,
    testingDescription: item.testingDescription ?? "",
    hsnCode: item.hsnCode,
    unit: item.unit,
    quantity: String(item.quantity),
    rate: String(item.rate),
    gstPercent: String(item.gstPercent),
  })) ?? [blankLine()]);

  const { run, loading } = useAction(
    isEdit ? (input: Parameters<typeof createInvoice>[0]) => updateInvoice(invoice!.id, input) : createInvoice,
    { successMessage: isEdit ? "Invoice updated" : "Invoice generated", onSuccess: (data) => { setOpen(false); router.push(`/invoices/${data?.id ?? invoice?.id}`); router.refresh(); } }
  );

  const [sourceId, setSourceId] = React.useState("");
  const [showReferences, setShowReferences] = React.useState(isEdit);

  function getSources(clientId: string, siteId: string) {
    if (!clientId && !siteId) return [];
    const matches = (entry: { clientId: string | null; siteId: string | null }) =>
      (!clientId || entry.clientId === clientId) && (!siteId || entry.siteId === siteId);
    const contracts = defaults?.contracts.filter(matches) ?? [];
    const invoices = defaults?.invoices.filter(matches).filter((entry) => !contracts.some((contract) =>
      contract.clientId === entry.clientId && contract.siteId === entry.siteId && contract.subcontractorId === entry.subcontractorId
    )) ?? [];
    return [
      ...contracts.map((contract) => ({ id: contract.id, label: [contract.title, contract.contractNo].filter(Boolean).join(" · "), siteId: contract.siteId, contract, previous: null })),
      ...invoices.map((previous) => ({ id: previous.id, label: `Previous invoice · ${previous.invoiceNo}`, siteId: previous.siteId, contract: null, previous })),
    ];
  }

  function documentDates(date: string, selectedSourceId: string, billingMonth?: string) {
    const contract = defaults?.contracts.find((entry) => entry.id === selectedSourceId);
    const previous = defaults?.invoices.find((entry) => entry.id === selectedSourceId);
    if (!date || (!contract && !previous)) return {};
    if (contract) {
      const invoiceDate = new Date(date + "T00:00:00Z");
      const month = billingMonth ?? shiftDate(date.slice(0, 7) + "-01", -1).slice(0, 7);
      const day = String(contract.cycleStartDay).padStart(2, "0");
      const periodFrom = month ? `${month}-${day}` : "";
      const end = month ? new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), contract.cycleStartDay - 1)) : null;
      invoiceDate.setUTCDate(invoiceDate.getUTCDate() + contract.creditDays);
      return { dueDate: dateInput(invoiceDate), billingMonth: month, periodFrom, periodTo: dateInput(end) };
    }
    if (!previous) return {};
    const oldDate = indiaDate(previous.date);
    const months = (Number(date.slice(0, 4)) - Number(oldDate.slice(0, 4))) * 12
      + Number(date.slice(5, 7)) - Number(oldDate.slice(5, 7));
    const dueDate = previous.dueDate
      ? dateInput(new Date(new Date(date).getTime() + new Date(indiaDate(previous.dueDate)).getTime() - new Date(oldDate).getTime()))
      : "";
    return {
      dueDate,
      billingMonth: previous.billingMonth ? shiftDate(previous.billingMonth + "-01", months).slice(0, 7) : "",
      periodFrom: shiftDate(indiaDate(previous.periodFrom), months),
      periodTo: shiftDate(indiaDate(previous.periodTo), months),
    };
  }

  function fillSelection(clientId: string, siteId: string, selectedSourceId?: string) {
    const matching = getSources(clientId, siteId);
    const source = selectedSourceId
      ? matching.find((entry) => entry.id === selectedSourceId)
      : matching.length === 1 ? matching[0] : undefined;
    const possibleSites = new Set(matching.length
      ? matching.map((entry) => entry.siteId)
      : sites.filter((site) => clientId && site.clientId === clientId).map((site) => site.id));
    const onlySite = possibleSites.size === 1 ? [...possibleSites][0] : undefined;
    const resolvedSiteId = source ? (source.siteId ?? "") : (siteId || onlySite || "");
    const site = sites.find((entry) => entry.id === resolvedSiteId);
    const contract = source?.contract;
    const previous = source?.previous;
    const resolvedClientId = contract?.clientId || previous?.clientId || clientId || site?.clientId || "";
    const buyer = clients.find((entry) => entry.id === resolvedClientId);
    const issuer = contract ? contract.subcontractorId : previous ? previous.subcontractorId : site?.subcontractorId;
    setPartyChoice(resolvedClientId ? `client:${resolvedClientId}` : "manual");
    setSourceId(source?.id ?? "");
    setForm((current) => ({
      ...current,
      dueDate: "", billingMonth: "", periodFrom: "", periodTo: "",
      ...documentDates(current.date, source?.id ?? ""),
      siteId: resolvedSiteId, clientId: resolvedClientId, subcontractorId: issuer ?? "",
      invoiceType: contract ? issuer ? "SUBCONTRACT" : "MONTHLY_SITE"
        : previous?.invoiceType ?? (issuer ? "SUBCONTRACT" : "STANDARD"),
      billingContractId: contract?.id ?? "",
      buyerName: buyer?.legalName || buyer?.name || previous?.buyerName || "",
      buyerAddress: buyer?.address || previous?.buyerAddress || "",
      buyerGstin: buyer?.gstin || previous?.buyerGstin || "",
      buyerPan: buyer?.pan || previous?.buyerPan || "",
      placeOfSupply: previous?.placeOfSupply || "Gujarat",
      referenceNo: contract?.contractNo || previous?.referenceNo || "",
      referenceDate: indiaDate(contract?.startDate ?? previous?.referenceDate),
      poRefNo: contract?.buyerOrderNo || previous?.poRefNo || site?.defaultBuyerOrderNo || "",
      buyerOrderDate: contract?.buyerOrderNo
        ? indiaDate(contract.buyerOrderDate)
        : previous?.poRefNo ? indiaDate(previous.buyerOrderDate) : indiaDate(site?.defaultBuyerOrderDate),
      destination: contract?.destination || previous?.destination || site?.defaultDestination || site?.name || "",
      tenderNo: contract?.tenderNo || previous?.tenderNo || site?.defaultTenderNo || "",
      tenderId: previous?.tenderId ?? null,
      dispatchThrough: previous?.dispatchThrough || "Service / Site Execution",
      paymentTerms: contract?.paymentTerms || previous?.paymentTerms || site?.defaultPaymentTerms || `Within ${contract?.creditDays ?? 30} Days`,
      termsOfDelivery: previous?.termsOfDelivery || (contract && site
        ? `Monthly services for ${site.name} as per approved scope and contract.`
        : "As per approved scope of work and contract conditions."),
      gstType: contract?.gstType ?? previous?.gstType ?? "SGST_CGST",
      remarks: contract?.notes || previous?.remarks || "",
      bankAccountId: issuer ? "" : previous?.bankAccountId || bankAccounts[0]?.id || "",
      includeSignature: false, signatureAssetId: issuer ? "" : defaultSignature,
    }));
    const savedLines = contract?.items ?? previous?.items;
    setLines(savedLines?.length ? savedLines.map((line) => ({
      ...line, testingDescription: line.testingDescription ?? "",
    })) : [blankLine()]);
  }

  function changeInvoiceDate(date: string) {
    setForm((current) => {
      const oldDates = documentDates(current.date, sourceId);
      const newDates = documentDates(date, sourceId);
      const dates = { ...current, date };
      for (const key of ["dueDate", "billingMonth", "periodFrom", "periodTo"] as const) {
        if (current[key] === oldDates[key] && newDates[key] !== undefined) dates[key] = newDates[key];
      }
      return dates;
    });
  }

  function changeBillingMonth(month: string) {
    setForm((current) => ({ ...current, ...documentDates(current.date, current.billingContractId ? sourceId : "", month),
      billingMonth: month, dueDate: current.dueDate }));
  }

  function chooseParty(value: string) {
    if (!isEdit) {
      fillSelection(value.startsWith("client:") ? value.slice(7) : "", "");
      return;
    }
    setPartyChoice(value);
    if (value.startsWith("client:")) {
      const id = value.slice(7);
      const party = clients.find((entry) => entry.id === id);
      setForm((current) => ({ ...current, clientId: id, buyerName: party?.legalName || party?.name || "", buyerAddress: party?.address || "", buyerGstin: party?.gstin || "", buyerPan: party?.pan || "" }));
    } else {
      setForm((current) => ({ ...current, clientId: "" }));
    }
  }
  function chooseIssuer(value: string) {
    if (value === "ratneswar") {
      setForm((current) => ({ ...current, subcontractorId: "", invoiceType: current.invoiceType === "SUBCONTRACT" ? "STANDARD" : current.invoiceType, bankAccountId: current.bankAccountId || bankAccounts[0]?.id || "" }));
    } else {
      setForm((current) => ({ ...current, subcontractorId: value, invoiceType: "SUBCONTRACT", bankAccountId: "", includeSignature: false, signatureAssetId: "" }));
    }
  }
  function chooseSite(id: string) {
    if (!isEdit) {
      const site = sites.find((entry) => entry.id === id);
      fillSelection(form.clientId || site?.clientId || "", id);
      return;
    }
    const site = sites.find((entry) => entry.id === id);
    const buyer = site?.clientId ? clients.find((entry) => entry.id === site.clientId) : null;
    setPartyChoice(site?.clientId ? `client:${site.clientId}` : partyChoice);
    setForm((current) => ({
      ...current,
      siteId: id,
      clientId: site?.clientId || current.clientId,
      buyerName: buyer ? (buyer.legalName || buyer.name) : current.buyerName,
      buyerAddress: buyer?.address || current.buyerAddress,
      buyerGstin: buyer?.gstin || current.buyerGstin,
      buyerPan: buyer?.pan || current.buyerPan,
      subcontractorId: site?.ownership === "SUBCONTRACT" ? (site.subcontractorId || current.subcontractorId) : "",
      invoiceType: site?.ownership === "SUBCONTRACT" ? "SUBCONTRACT" : (current.invoiceType === "SUBCONTRACT" ? "STANDARD" : current.invoiceType),
      bankAccountId: site?.ownership === "SUBCONTRACT" ? "" : (current.bankAccountId || bankAccounts[0]?.id || ""),
      includeSignature: site?.ownership === "SUBCONTRACT" ? false : current.includeSignature,
      signatureAssetId: site?.ownership === "SUBCONTRACT" ? "" : current.signatureAssetId,
      destination: current.destination || site?.defaultDestination || site?.name || "",
      paymentTerms: current.paymentTerms || site?.defaultPaymentTerms || "Within 30 Days",
      tenderNo: current.tenderNo || site?.defaultTenderNo || "",
      poRefNo: current.poRefNo || site?.defaultBuyerOrderNo || "",
      buyerOrderDate: current.buyerOrderDate || dateInput(site?.defaultBuyerOrderDate),
    }));
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    run({
      ...form,
      date: new Date(form.date),
      dueDate: form.dueDate ? new Date(form.dueDate) : null,
      invoiceType: form.invoiceType as any,
      billingMonth: form.billingMonth || null,
      periodFrom: form.periodFrom ? new Date(form.periodFrom) : null,
      periodTo: form.periodTo ? new Date(form.periodTo) : null,
      referenceDate: form.referenceDate ? new Date(form.referenceDate) : null,
      buyerOrderDate: form.buyerOrderDate ? new Date(form.buyerOrderDate) : null,
      gstType: form.gstType as any,
      siteId: form.siteId || null,
      clientId: form.clientId || null,
      subcontractorId: form.subcontractorId || null,
      billingContractId: form.billingContractId || null,
      bankAccountId: form.bankAccountId || null,
      includeSignature: form.includeSignature,
      signatureAssetId: form.includeSignature && form.signatureAssetId ? form.signatureAssetId : null,
      items: lines.map((line) => ({ workCategory: line.workCategory as any, description: line.description, testingDescription: line.testingDescription || null, hsnCode: line.hsnCode, unit: line.unit, quantity: Number(line.quantity), rate: Number(line.rate), gstPercent: Number(line.gstPercent) })),
    });
  }

  const sources = isEdit ? [] : getSources(form.clientId, form.siteId);
  const selectedSource = sources.find((entry) => entry.id === sourceId);
  const siteOptions = !isEdit && form.clientId
    ? sites.filter((site) => !site.clientId || site.clientId === form.clientId || getSources(form.clientId, site.id).length)
    : sites;
  const selectedDate = new Date(form.date + "T12:00:00");
  const year = selectedDate.getFullYear() - (selectedDate.getMonth() < 3 ? 1 : 0);
  const series = `RE/INV/${String(year).slice(-2)}-${String(year + 1).slice(-2)}/`;
  const previewNumber = suggestedNo.startsWith(series) ? suggestedNo : form.date ? series + "###" : "Assigned on save";
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>{isEdit ? <Button variant="glass" size="sm"><Pencil /> Edit</Button> : <Button variant="gold"><Plus /> New Invoice</Button>}</DialogTrigger>
    <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto" onInteractOutside={(event) => event.preventDefault()}>
      <DialogHeader><DialogTitle>{isEdit ? "Edit Invoice" : "New Invoice"}</DialogTitle><DialogDescription>Select the buyer or site to load saved billing details.</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2"><Label>Buyer / Bill To</Label><Select value={partyChoice} onValueChange={chooseParty}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="manual">Manual Buyer</SelectItem>{clients.map((party) => <SelectItem key={party.id} value={`client:${party.id}`}>Client — {party.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="sm:col-span-2"><Label>Site</Label><Select value={form.siteId} onValueChange={chooseSite}><SelectTrigger><SelectValue placeholder="Select site" /></SelectTrigger><SelectContent>{siteOptions.map((site) => <SelectItem key={site.id} value={site.id}>{site.siteCode ? `${site.siteCode} — ` : ""}{site.name}</SelectItem>)}</SelectContent></Select></div>
          {sources.length > 0 && <div className="sm:col-span-4">
            <Label>Saved billing details</Label>
            <Select value={sourceId} onValueChange={(id) => fillSelection(form.clientId, form.siteId, id)}>
              <SelectTrigger aria-label="Saved billing details"><SelectValue placeholder="Choose a billing template or previous invoice" /></SelectTrigger>
              <SelectContent>{sources.map((entry) => <SelectItem key={entry.id} value={entry.id}>{entry.label}</SelectItem>)}</SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">{selectedSource ? "Saved details applied. Review the dates and line items before saving." : "Select a template to fill its references and rates."}</p>
          </div>}
          <div className="sm:col-span-2"><Label>Invoice Number</Label><div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 font-mono text-sm"><ShieldCheck className="h-4 w-4 text-success" />{invoice?.invoiceNo ?? previewNumber}</div></div>
          <div><Label>Invoice Date</Label><Input type="date" value={form.date} required onChange={(e) => changeInvoiceDate(e.target.value)} /></div>
          <div><Label>Due Date</Label><Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></div>
          <div><Label>Invoice Type</Label><Select value={form.invoiceType} onValueChange={(v) => setForm({ ...form, invoiceType: v as any })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="STANDARD">Standard</SelectItem><SelectItem value="MONTHLY_SITE">Monthly Site</SelectItem><SelectItem value="SUBCONTRACT">Subcontract</SelectItem></SelectContent></Select></div>
          <div><Label>Billing Month</Label><Input type="month" value={form.billingMonth} required={Boolean(form.billingContractId)} onChange={(e) => changeBillingMonth(e.target.value)} /></div>
          <div><Label>Period From</Label><Input type="date" value={form.periodFrom} onChange={(e) => setForm({ ...form, periodFrom: e.target.value })} /></div>
          <div><Label>Period To</Label><Input type="date" value={form.periodTo} onChange={(e) => setForm({ ...form, periodTo: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>Legal Invoice Issuer</Label><Select value={form.subcontractorId || "ratneswar"} onValueChange={chooseIssuer} disabled={!isEdit && Boolean(form.billingContractId)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ratneswar">Ratneswar Engineering</SelectItem>{subcontractors.map((party) => <SelectItem key={party.id} value={party.id}>{party.legalName || party.name}</SelectItem>)}</SelectContent></Select><p className="mt-1 text-[11px] text-slate-500">For SSNNL subcontract sites select Vikas / Ascent. Ratneswar branding will not appear on that invoice.</p></div>
          <div className="sm:col-span-2"><Label>Buyer Name</Label><Input required value={form.buyerName} onChange={(e) => setForm({ ...form, buyerName: e.target.value })} /></div>
          <div><Label>Buyer GSTIN</Label><Input value={form.buyerGstin} onChange={(e) => setForm({ ...form, buyerGstin: e.target.value.toUpperCase() })} /></div>
          <div><Label>Buyer PAN</Label><Input value={form.buyerPan} onChange={(e) => setForm({ ...form, buyerPan: e.target.value.toUpperCase() })} /></div>
          <div className="sm:col-span-4"><Label>Buyer Address</Label><Textarea value={form.buyerAddress} onChange={(e) => setForm({ ...form, buyerAddress: e.target.value })} /></div>
        </div>

        <details open={showReferences} onToggle={(event) => setShowReferences(event.currentTarget.open)} className="rounded-xl border border-border bg-muted/25 p-4">
          <summary className="cursor-pointer font-semibold">References and payment details{form.referenceNo ? ` · ${form.referenceNo}` : ""}</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <div><Label>Reference No.</Label><Input value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} /></div>
          <div><Label>Reference Date</Label><Input type="date" value={form.referenceDate} onChange={(e) => setForm({ ...form, referenceDate: e.target.value })} /></div>
          <div><Label>Buyer Order / PO No.</Label><Input value={form.poRefNo} onChange={(e) => setForm({ ...form, poRefNo: e.target.value })} /></div>
          <div><Label>Order Date</Label><Input type="date" value={form.buyerOrderDate} onChange={(e) => setForm({ ...form, buyerOrderDate: e.target.value })} /></div>
          <div><Label>Tender ID / No.</Label><Input value={form.tenderNo} onChange={(e) => setForm({ ...form, tenderNo: e.target.value })} /></div>
          <div><Label>Destination</Label><Input value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} /></div>
          <div><Label>Place of Supply</Label><Input value={form.placeOfSupply} onChange={(e) => setForm({ ...form, placeOfSupply: e.target.value })} /></div>
          <div><Label>Dispatch Through</Label><Input value={form.dispatchThrough} onChange={(e) => setForm({ ...form, dispatchThrough: e.target.value })} /></div>
          <div><Label>Payment Terms</Label><Input value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} /></div>
          <div><Label>GST Type</Label><Select value={form.gstType} onValueChange={(v) => setForm({ ...form, gstType: v as any })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="SGST_CGST">CGST + SGST</SelectItem><SelectItem value="IGST">IGST</SelectItem></SelectContent></Select></div>
          <div><Label>Bank Account</Label><Select value={form.bankAccountId} onValueChange={(v) => setForm({ ...form, bankAccountId: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{bankAccounts.map((bank) => <SelectItem key={bank.id} value={bank.id}>{bank.bankName} — {bank.accountNo}</SelectItem>)}</SelectContent></Select></div><div><Label>Digital signature + stamp</Label><Select disabled={Boolean(form.subcontractorId)} value={form.includeSignature ? form.signatureAssetId || defaultSignature : "none"} onValueChange={(v) => setForm({ ...form, includeSignature: v !== "none", signatureAssetId: v === "none" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No digital signature / stamp</SelectItem>{signatures.map((sig) => <SelectItem key={sig.id} value={sig.id}>{sig.name}{sig.isDefault ? " — Default" : ""}</SelectItem>)}</SelectContent></Select>{form.subcontractorId ? <p className="mt-1 text-[11px] text-amber-700">Third-party issuer: Ratneswar signature assets are disabled.</p> : form.includeSignature ? <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700"><Stamp className="h-3.5 w-3.5" /> Combined signature + stamp will be printed.</p> : null}</div>
          <div className="sm:col-span-4"><Label>Terms of Delivery / Work</Label><Textarea value={form.termsOfDelivery} onChange={(e) => setForm({ ...form, termsOfDelivery: e.target.value })} /></div>
          </div>
        </details>

        <InvoiceLines lines={lines} onChange={setLines} />
        <div><Label>Remarks</Label><Textarea value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></div>
        <DialogFooter><DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose><Button type="submit" variant="gold" loading={loading}>{isEdit ? "Save Changes" : "Generate Invoice"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function InvoiceNumberEditor({ id, previous }: { id: string; previous: string }) {
  const [editing, setEditing] = React.useState(false);
  const [serial, setSerial] = React.useState("");
  const router = useRouter();
  const save = useAction(changeInvoiceSerial, { successMessage: "Invoice number updated", onSuccess: () => {
    setEditing(false);
    router.refresh();
  } });
  if (!editing) return <Button variant="outline" size="sm" onClick={() => {
    setSerial(previous.split("/").pop() || "");
    setEditing(true);
  }}>Edit number</Button>;
  return <form className="flex items-center gap-2" onSubmit={e => {
    e.preventDefault();
    save.run({ id, previous, serial: Number(serial) });
  }}>
    <Input type="number" aria-label="Invoice serial" required min={1} max={9999999} className="w-28" value={serial} onChange={e => setSerial(e.target.value)} />
    <Button size="sm" type="submit" loading={save.loading}>Save number</Button>
    <Button size="sm" type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
  </form>;
}
