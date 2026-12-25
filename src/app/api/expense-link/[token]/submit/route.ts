import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const MAX_RECEIPT = 10 * 1024 * 1024;
const MAX_BATCH = 25 * 1024 * 1024;
const extensions: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const itemSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(v); return !isNaN(+d) && d.toISOString().slice(0,10) === v; }, "Invalid expense date"),
  category: z.enum(["MATERIAL","LABOUR","FOOD","FUEL","TRANSPORT","SITE_TRANSPORT","EQUIPMENT","OFFICE","MARKETING","MISC"]),
  siteId: z.string().max(100).nullable(),
  siteName: z.string().trim().max(160).nullable(),
  description: z.string().trim().min(2).max(500),
  amount: z.number().positive().max(100000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001, "Use at most two decimal places"),
  paymentMode: z.enum(["Cash", "UPI", "Internet Banking", "NEFT / RTGS", "Card", "Cheque", "Other"]),
  reference: z.string().trim().max(120).nullable(),
  reimbursementRequested: z.boolean().default(false),
}).refine(item => Boolean(item.siteId || item.siteName), "Select a site or specify general office");
const payloadSchema = z.object({ note: z.string().trim().max(1000).nullable(), items: z.array(itemSchema).min(1).max(30) });
const respond = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const uploaded: string[] = [];
  let storage: ReturnType<typeof createAdminClient> | undefined;
  try {
    const { token } = await context.params;
    if (!/^[a-f0-9]{64}$/.test(token)) return respond("Expense link unavailable.", 404);
    const member = await prisma.expenseMember.findFirst({ where: { token, isActive: true }, select: { id: true, allSites: true, siteIds: true } });
    if (!member) return respond("This expense link is invalid or revoked.", 404);
    if (Number(request.headers.get("content-length") || 0) > MAX_BATCH + 1024 * 1024) return respond("Total receipts must be 25 MB or smaller.", 413);
    const form = await request.formData();
    const raw = form.get("payload");
    if (typeof raw !== "string") return respond("Expense details are missing.", 400);
    let decoded: unknown;
    try { decoded = JSON.parse(raw); } catch { return respond("Invalid expense details.", 400); }
    const parsed = payloadSchema.safeParse(decoded);
    if (!parsed.success) return respond(parsed.error.issues[0]?.message || "Check expense details.", 400);
    const ids = [...new Set(parsed.data.items.flatMap(i => i.siteId ? [i.siteId] : []))];
    if (parsed.data.items.some(item => !item.siteId || (!member.allSites && !member.siteIds.includes(item.siteId)))) {
      return respond("Select an assigned site.", 403);
    }
    const sites = await prisma.site.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true, name: true } });
    if (sites.length !== ids.length) return respond("Selected site is no longer active. Reload and select again.", 400);
    const siteMap = new Map(sites.map(s => [s.id, s.name]));
    const files = parsed.data.items.map((_, i) => form.get(`receipt_${i}`));
    let totalBytes = 0;
    for (const file of files) {
      if (!file) continue;
      if (!(file instanceof File) || !file.size || !extensions[file.type]) return respond("Use PDF, JPG, PNG or WEBP receipts.", 400);
      if (file.size > MAX_RECEIPT) return respond("Each receipt must be 10 MB or smaller.", 400);
      totalBytes += file.size;
    }
    if (totalBytes > MAX_BATCH) return respond("Total receipts must be 25 MB or smaller.", 400);
    if (totalBytes > 0) storage = createAdminClient();
    const items: Array<Omit<z.infer<typeof itemSchema>, "date"> & { date: Date; receiptUrl: string | null }> = [];
    for (const [i, item] of parsed.data.items.entries()) {
      const file = files[i];
      let receiptUrl: string | null = null;
      if (file instanceof File && storage) {
        const path = `expense-portal/${member.id}/${new Date().toISOString().slice(0,7)}/${crypto.randomUUID()}.${extensions[file.type]}`;
        const { error } = await storage.storage.from("documents").upload(path, new Uint8Array(await file.arrayBuffer()), { contentType: file.type, upsert: false });
        if (error) throw new Error("Receipt upload failed");
        uploaded.push(path);
        receiptUrl = path;
      }
      items.push({ ...item, date: new Date(`${item.date}T12:00:00Z`), siteName: item.siteId ? siteMap.get(item.siteId)! : item.siteName, receiptUrl });
    }
    // Atomic nested create: no empty/partially saved submission. Recheck revocation.
    const submission = await prisma.$transaction(async tx => {
      const active = await tx.expenseMember.findFirst({ where: { id: member.id, token, isActive: true, OR: [{ allSites: true }, { siteIds: { hasEvery: ids } }] }, select: { id: true } });
      if (!active) return null;
      return tx.expenseSubmission.create({ data: { memberId: member.id, note: parsed.data.note, items: { create: items } }, select: { id: true } });
    });
    if (!submission) {
      if (storage && uploaded.length) await storage.storage.from("documents").remove(uploaded);
      return respond("Expense link revoked.", 404);
    }
    return NextResponse.json({ ok: true, submissionId: submission.id, message: "Expense submitted. Pending admin verification." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (storage && uploaded.length) await storage.storage.from("documents").remove(uploaded).catch(() => undefined);
    console.error("[expense-link:submit]", error instanceof Error ? error.name : "Error");
    return respond("Could not submit expenses. Please try again or contact the office.", 500);
  }
}
