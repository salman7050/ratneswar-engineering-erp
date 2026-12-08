import Link from "next/link";
import { OfficialInvoicePrint } from "@/components/finance/official-invoice-print";
import { PrintButton } from "@/components/finance/share-buttons";
import { previewMonthlyProforma } from "@/lib/actions/billing-actions";
import { getCompanySettings } from "@/lib/queries/finance-settings";

export const dynamic = "force-dynamic";

export default async function ProformaPage({ searchParams }: {
  searchParams: Promise<{ contract?: string; month?: string; date?: string; ra?: string }>;
}) {
  const params = await searchParams;
  const result = await previewMonthlyProforma({
    contractId: params.contract ?? "",
    billingMonth: params.month ?? "",
    date: new Date(params.date ?? ""),
    runningAccount: params.ra,
  });

  if (!result.ok) return <div className="p-6">{result.error} <Link href="/billing">Back to billing</Link></div>;
  const company = await getCompanySettings();
  return <section className="space-y-4 p-4">
    <div className="no-print flex items-center gap-4">
      <Link href="/billing">Back to billing</Link>
      <PrintButton filename={`Proforma_${result.data.billingMonth}.pdf`} />
    </div>
    <div className="overflow-x-auto"><OfficialInvoicePrint invoice={result.data} company={company} proforma /></div>
  </section>;
}
