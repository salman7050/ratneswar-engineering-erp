import { NextResponse } from "next/server";
import { authorize } from "@/lib/actions/action-utils";
import { prisma } from "@/lib/prisma";
import { resolveStoredFileUrl } from "@/lib/supabase/storage-server";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user } = await authorize("expenses", "view");
  if (!user) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  const item = await prisma.expenseSubmissionItem.findUnique({ where: { id }, select: { receiptUrl: true } });
  if (!item?.receiptUrl?.startsWith("expense-portal/")) return new NextResponse("Not found", { status: 404 });
  const url = await resolveStoredFileUrl(item.receiptUrl);
  if (!url) return new NextResponse("Receipt unavailable", { status: 404 });
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
