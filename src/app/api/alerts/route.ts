import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
export async function GET() {
  if (!(await getCurrentUser())) return new Response(null, { status: 403 });
  const list = await prisma.$queryRaw<
    { label: string; href: string; stamp: Date }[]
  >`
 SELECT * FROM (
 SELECT j.category||' · '||s.name||' · Due '||to_char(j.due,'DD Mon YYYY') AS label,'/attendance' AS href,j.due::timestamp AS stamp FROM field_ops.journal j JOIN sites s ON s.id=j.site WHERE j.closed IS NULL AND j.archived IS NULL AND j.due<=(now() AT TIME ZONE 'Asia/Kolkata')::date+7
 UNION ALL SELECT 'Document expiry · '||name||' · '||to_char("expiryDate",'DD Mon YYYY'),'/documents',"expiryDate" FROM documents WHERE "expiryDate"<now()+interval '30 days'
 UNION ALL SELECT 'Maintenance · '||s.name||' · '||to_char(m."nextDueDate",'DD Mon YYYY'),'/sites/'||s.id,m."nextDueDate" FROM maintenance_logs m JOIN sites s ON m."siteId"=s.id WHERE m."nextDueDate"<now()+interval '7 days'
 UNION ALL SELECT 'Open breakdown · '||title,'/sites/'||"siteId","reportedAt" FROM breakdown_logs WHERE "resolvedAt" IS NULL
 UNION ALL SELECT 'Tender EMD · '||"tenderNo"||' · '||to_char("emdDeadline",'DD Mon YYYY'),'/tenders',"emdDeadline" FROM tenders WHERE "emdStatus"='PENDING' AND status='PREPARING' AND "emdDeadline"<now()+interval '7 days'
 UNION ALL SELECT 'Review expense · '||m.name,'/expenses',s."submittedAt" FROM expense_submissions s JOIN expense_members m ON m.id=s."memberId" WHERE s.status='PENDING'
 UNION ALL SELECT 'Check-out overdue · '||e.name,'/attendance?month='||to_char(a.date,'YYYY-MM'),i.stamp AT TIME ZONE 'UTC' FROM field_ops.events i JOIN employees e ON e.id=i.employee JOIN attendance a ON a.id=i.record WHERE i.kind='IN' AND i.stamp<now()-interval '14 hours' AND NOT EXISTS(SELECT 1 FROM field_ops.events o WHERE o.kind='OUT' AND o.record=i.record)
 ) alerts ORDER BY stamp LIMIT 100`;
  return Response.json(list, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
