import { amountInWords } from "@/lib/finance/gst";
import type { InvoiceDetail } from "@/lib/queries/invoices";
import type { CompanyInfo } from "@/components/finance/document-print-view";

const money = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatDate(date: Date) {
  return date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
}

function MetaCell({ label, value }: { label: string; value?: string | null }) {
  return <div className="invoice-meta-cell"><div className="invoice-meta-label">{label}</div><div className="invoice-meta-value">{value || "—"}</div></div>;
}

type InvoiceIssuer = {
  legalName: string;
  tradeName: string;
  gstin: string;
  pan?: string | null;
  address: string;
  email?: string | null;
  phone?: string | null;
  bankName?: string | null;
  accountNo?: string | null;
  ifsc?: string | null;
  branch?: string | null;
  isRatneswar: boolean;
};

type PrintableInvoice = Pick<InvoiceDetail,
  "invoiceNo" | "date" | "periodFrom" | "periodTo" | "billingMonth" | "buyerName" | "buyerAddress" |
  "buyerGstin" | "buyerPan" | "placeOfSupply" | "referenceNo" | "referenceDate" | "poRefNo" | "buyerOrderDate" |
  "tenderNo" | "destination" | "dispatchThrough" | "paymentTerms" | "termsOfDelivery" | "taxableValue" |
  "taxAmount" | "grandTotal" | "gstType" | "subcontractor" | "bankAccount" | "includeSignature" |
  "signaturePreviewUrl" | "remarks"
> & {
  site: { name: string } | null;
  items: Pick<InvoiceDetail["items"][number], "id" | "description" | "testingDescription" | "hsnCode" |
    "quantity" | "unit" | "rate" | "amount" | "taxAmount" | "gstPercent">[];
};

export function OfficialInvoicePrint({ invoice, company, proforma = false }: { invoice: PrintableInvoice; company: CompanyInfo; proforma?: boolean }) {
  const thirdParty = invoice.subcontractor;
  const issuer: InvoiceIssuer = thirdParty ? {
    legalName: thirdParty.legalName || thirdParty.name,
    tradeName: thirdParty.legalName || thirdParty.name,
    gstin: thirdParty.gstin || "",
    pan: thirdParty.pan,
    address: thirdParty.address || "",
    email: thirdParty.email,
    phone: thirdParty.phone,
    bankName: thirdParty.bankName,
    accountNo: thirdParty.accountNo,
    ifsc: thirdParty.ifsc,
    branch: thirdParty.branch,
    isRatneswar: false,
  } : {
    legalName: company.legalName,
    tradeName: company.tradeName || company.legalName,
    gstin: company.gstin,
    pan: company.pan,
    address: company.address,
    email: company.email,
    phone: company.phone,
    bankName: invoice.bankAccount?.bankName,
    accountNo: invoice.bankAccount?.accountNo,
    ifsc: invoice.bankAccount?.ifsc,
    branch: invoice.bankAccount?.branch,
    isRatneswar: true,
  };
  const hasTesting = invoice.items.some((item) => Boolean(item.testingDescription));
  const period = invoice.periodFrom && invoice.periodTo ? `${formatDate(invoice.periodFrom)} to ${formatDate(invoice.periodTo)}` : invoice.billingMonth || "—";
  const taxGroups = new Map<string, { hsn: string; rate: number; base: number; tax: number }>();
  for (const item of invoice.items) {
    const key = item.hsnCode + ":" + item.gstPercent;
    const group = taxGroups.get(key) ?? { hsn: item.hsnCode, rate: item.gstPercent, base: 0, tax: 0 };
    group.base += item.amount;
    group.tax += item.taxAmount;
    taxGroups.set(key, group);
  }
  const splitGst = invoice.gstType === "SGST_CGST";
  const summary = Array.from(taxGroups.values(), group => {
    const taxPaise = Math.round(group.tax * 100);
    const centralPaise = splitGst ? Math.floor(taxPaise / 2) : 0;
    return { ...group, central: centralPaise / 100, state: (taxPaise - centralPaise) / 100 };
  });
  const cgst = summary.reduce((total, group) => total + group.central, 0);
  const gstRows = splitGst
    ? [{ label: "CGST", amount: cgst }, { label: "SGST", amount: invoice.taxAmount - cgst }]
    : [{ label: "IGST", amount: invoice.taxAmount }];
  return <div id="print-doc" className="re-invoice-wrap">
    {(proforma ? ["FOR REVIEW"] : ["ORIGINAL FOR RECIPIENT", "OFFICE COPY"]).map(copy => <section className="re-invoice-copy" key={copy}>
      <header><strong>{proforma ? "Pro Forma Invoice" : "Tax Invoice"}</strong><i>({copy})</i></header>
      <div className="invoice-party-meta-grid">
        <div className="invoice-parties">
          <div className="invoice-seller">
            <div className="invoice-company-name">{issuer.tradeName.toUpperCase()}</div>
            <div>{issuer.address || "—"}</div><div>GSTIN/UIN: {issuer.gstin || "—"}</div>{issuer.pan && <div>PAN/IT No.: {issuer.pan}</div>}<div>E-Mail: {issuer.email || "—"}</div><div>Phone: {issuer.phone || "—"}</div>
          </div>
          <div className="invoice-buyer">
            <div className="invoice-small-label">Buyer (Bill to)</div>
            <div className="invoice-company-name">{invoice.buyerName.toUpperCase()}</div>
            <div>{invoice.buyerAddress || "—"}</div><div>GSTIN/UIN: {invoice.buyerGstin || "—"}</div><div>PAN/IT No.: {invoice.buyerPan || "—"}</div><div>Place of Supply: {invoice.placeOfSupply || "Gujarat"}</div>
          </div>
        </div>
        <div className="invoice-meta-grid">
          <MetaCell label={proforma ? "Billing Month" : "Invoice No."} value={proforma ? invoice.billingMonth : invoice.invoiceNo} /><MetaCell label={proforma ? "Prepared On" : "Invoice Date"} value={formatDate(invoice.date)} />
          <MetaCell label="Reference No. & Date" value={`${invoice.referenceNo || "—"}${invoice.referenceDate ? ` · ${formatDate(invoice.referenceDate)}` : ""}`} /><MetaCell label="Mode/Terms of Payment" value={invoice.paymentTerms} />
          <MetaCell label="Buyer's Order No." value={invoice.poRefNo} /><MetaCell label="Order Dated" value={invoice.buyerOrderDate ? formatDate(invoice.buyerOrderDate) : "—"} />
          <MetaCell label="Tender ID / Other Reference" value={invoice.tenderNo} /><MetaCell label="Destination" value={invoice.destination || invoice.site?.name} />
          <MetaCell label="Billing Period" value={period} /><MetaCell label="Dispatched Through" value={invoice.dispatchThrough} />
          <div className="invoice-meta-wide"><div className="invoice-meta-label">Terms of Delivery / Work</div><div className="invoice-meta-value">{invoice.termsOfDelivery || "As per approved scope of work."}</div></div>
        </div>
      </div>

      <table className="invoice-items-table">
        <thead><tr><th className="w-sl">Sl<br />No.</th><th>Particulars</th>{hasTesting && <th className="w-testing">KVI / KV Testing Description</th>}<th className="w-hsn">HSN/SAC</th><th className="w-qty">Quantity</th><th className="w-rate">Rate</th><th>Unit</th><th className="w-amount">Amount</th></tr></thead>
        <tbody>
          {invoice.items.map((item, index) => {
            const [heading, ...description] = item.description.trim().split(/\r?\n/);
            return <tr key={item.id}>
              <td className="center">{index + 1}</td>
              <td>
                <span className="re-item-heading">{heading}</span>
                {description.length > 0 && <div className="re-item-details">{description.join("\n").trim()}</div>}
              </td>
              {hasTesting && <td>{item.testingDescription || "—"}</td>}
              <td className="center">{item.hsnCode}</td>
              <td className="center">{item.quantity.toLocaleString("en-IN")}</td>
              <td className="right">{money(item.rate)}</td>
              <td className="center">{item.unit}</td>
              <td className="right">{money(item.amount)}</td>
            </tr>;
          })}
        </tbody>
        <tbody className="re-invoice-tax-lines">
          <tr>
            <th scope="row" colSpan={hasTesting ? 7 : 6}>Taxable value</th>
            <td>{money(invoice.taxableValue)}</td>
          </tr>
          {gstRows.map(({ label, amount }) => <tr key={label}>
            <th scope="row" colSpan={hasTesting ? 7 : 6}>{label}</th>
            <td>{money(amount)}</td>
          </tr>)}
          <tr className="re-invoice-total">
            <th scope="row" colSpan={hasTesting ? 7 : 6}>Total</th>
            <td>₹ {money(invoice.grandTotal)}</td>
          </tr>
        </tbody>
      </table>
      <div className="re-invoice-settlement">
      <div className="invoice-words"><span>Amount Chargeable (in words)</span><b>INR {amountInWords(invoice.grandTotal)}</b></div>
      <table className="invoice-tax-summary"><thead><tr><th>HSN/SAC</th><th>Taxable Value</th>{invoice.gstType === "SGST_CGST" ? <><th>CGST Rate</th><th>CGST Amount</th><th>SGST Rate</th><th>SGST Amount</th></> : <><th>IGST Rate</th><th>IGST Amount</th></>}<th>Total Tax Amount</th></tr></thead><tbody>{summary.map(group => <tr key={group.hsn + ":" + group.rate}>
        <td>{group.hsn}</td><td>{money(group.base)}</td>{invoice.gstType === "SGST_CGST" ? <>
          <td>{group.rate / 2}%</td><td>{money(group.central)}</td><td>{group.rate / 2}%</td><td>{money(group.state)}</td>
        </> : <><td>{group.rate}%</td><td>{money(group.tax)}</td></>}<td>{money(group.tax)}</td>
      </tr>)}</tbody></table>
      <div className="invoice-tax-words"><b>Tax Amount (in words):</b> INR {amountInWords(invoice.taxAmount)}</div>

      <div className="invoice-bottom-grid">
        <div><div><b>Declaration</b></div><div>{company.declaration || "We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct."}</div><div className="mt-3"><b>Company GSTIN:</b> {issuer.gstin || "—"}</div></div>
        <div><div><b>Company&apos;s Bank Details</b></div>{issuer.bankName || issuer.accountNo || issuer.ifsc ? <><div>Bank Name: <b>{issuer.bankName || "—"}</b></div><div>A/c No.: <b>{issuer.accountNo || "—"}</b></div><div>Branch & IFS Code: <b>{issuer.branch || "—"} {issuer.ifsc ? `& ${issuer.ifsc}` : ""}</b></div></> : <div>Bank details not configured for this legal issuer.</div>}</div>
        <div className="invoice-signatory"><div>for <b>{issuer.legalName.toUpperCase()}</b></div>{issuer.isRatneswar && invoice.includeSignature && invoice.signaturePreviewUrl ? <img src={invoice.signaturePreviewUrl} alt="Digital signature and company stamp" /> : <div className="invoice-signature-space" />}<div>{company.signatoryName || "Authorised Signatory"}</div></div>
      </div>
      </div>
      {invoice.remarks && <div className="invoice-remarks"><b>Remarks:</b> {invoice.remarks}</div>}
      <div className="invoice-page-footer"><b>SUBJECT TO {(company.jurisdiction || "Gujarat").toUpperCase()} JURISDICTION</b><br />{proforma ? "Pro forma only. Not a tax invoice." : "This is a Computer Generated Invoice"}</div>
    </section>)}
  </div>;
}
