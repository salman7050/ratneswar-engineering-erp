import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { indianTime } from "@/lib/field";
import Field from "./panel";
export const dynamic = "force-dynamic";
async function loadField({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  await requirePermission("sites", "view");
  const input = (await searchParams).month;
  const month =
    input && /^20\d\d-(0[1-9]|1[0-2])$/.test(input)
      ? input
      : indianTime().day.slice(0, 7);
  const start = new Date(month + "-01"),
    end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const sites = await prisma.$queryRaw<
    {
      id: string;
      name: string;
      lat: number | null;
      lng: number | null;
      radius: number | null;
    }[]
  >`SELECT s.id,s.name,z.lat,z.lng,z.radius FROM sites s LEFT JOIN field_ops.zones z ON s.id=z.site WHERE s.status='ACTIVE' ORDER BY s.name`;
  const staff = await prisma.$queryRaw<
    {
      id: string;
      name: string;
      code: string;
      site: string | null;
      linked: boolean;
    }[]
  >`SELECT e.id,e.name,e."employeeCode" AS code,COALESCE(p.site,e."siteId") AS site,p.employee IS NOT NULL AS linked FROM employees e LEFT JOIN field_ops.passes p ON p.employee=e.id WHERE e."isActive" ORDER BY e.name`;
  const records = await prisma.$queryRaw<
    {
      id: string;
      name: string;
      code: string;
      site: string;
      day: string;
      shift: string;
      endDay: string | null;
      outDistance: number | null;
      outAccuracy: number | null;
      arrival: string;
      departure: string | null;
      photo: string;
      exit: string | null;
      distance: number;
      accuracy: number;
      lat: number;
      lng: number;
      hours: number | null;
    }[]
  >`SELECT i.shift,to_char(o.stamp AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS "endDay",o.distance AS "outDistance",o.accuracy AS "outAccuracy",a.id,e.name,e."employeeCode" AS code,s.name AS site,to_char(a.date,'YYYY-MM-DD') AS day,to_char(i.stamp AT TIME ZONE 'Asia/Kolkata','HH24:MI') AS arrival,to_char(o.stamp AT TIME ZONE 'Asia/Kolkata','HH24:MI') AS departure,i.id AS photo,o.id AS exit,i.distance,i.accuracy,i.lat,i.lng,(extract(epoch FROM o.stamp-i.stamp)/3600)::float8 AS hours FROM field_ops.events i JOIN attendance a ON i.record=a.id JOIN sites s ON a."siteId"=s.id JOIN employees e ON i.employee=e.id LEFT JOIN field_ops.events o ON o.record=i.record AND o.kind='OUT' WHERE i.kind='IN' AND a.date>=${start} AND a.date<${end} ORDER BY i.stamp DESC`;
  const logs = await prisma.$queryRaw<
    {
      id: string;
      site: string;
      author: string;
      category: string;
      detail: string;
      due: string | null;
      day: string;
      done: boolean;
      bin: boolean;
    }[]
  >`SELECT j.id,s.name AS site,u.name AS author,j.category,j.detail,to_char(j.due,'YYYY-MM-DD') AS due,to_char(j.stamp AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day,j.closed IS NOT NULL AS done,j.archived IS NOT NULL AS bin FROM field_ops.journal j JOIN sites s ON j.site=s.id JOIN users u ON j.author=u.id ORDER BY j.stamp DESC LIMIT 500`;
  return { sites, staff, records, logs, month };
}
export type FieldData = Awaited<ReturnType<typeof loadField>>;
export default async function Page(props: {
  searchParams: Promise<{ month?: string }>;
}) {
  return <Field {...await loadField(props)} />;
}
