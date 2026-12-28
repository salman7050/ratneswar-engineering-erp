import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { randomBytes, createHash } from "node:crypto";
import { categories } from "@/lib/field";
import { z } from "zod";
const id = z.string().min(1).max(100);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("zone"),
    site: id,
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radius: z.number().int().min(30).max(2000),
  }),
  z.object({ action: z.literal("issue"), site: id, employee: id }),
  z.object({ action: z.literal("revoke"), employee: id }),
  z.object({
    action: z.literal("log"),
    site: id,
    category: z.enum(categories),
    detail: z.string().trim().min(2).max(1500),
    due: z.string().date().nullable(),
  }),
  z.object({
    action: z.literal("update"),
    id: z.string().uuid(),
    state: z.enum(["close", "archive", "restore"]),
  }),
]);
const headers = { "Cache-Control": "private, no-store" };
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (
    !user ||
    req.headers.get("origin") !== new URL(req.url).origin ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success)
    return Response.json(
      { error: "Check your details and try again." },
      { status: 400 },
    );
  const v = parsed.data;
  try {
    const data = await prisma.$transaction(async (tx) => {
      let token: string | undefined;
      if (
        "site" in v &&
        !(await tx.site.findFirst({ where: { id: v.site, status: "ACTIVE" } }))
      )
        throw Error();
      if (v.action === "zone") {
        await tx.$executeRaw`INSERT INTO field_ops.zones(site,lat,lng,radius) VALUES(${v.site},${v.lat},${v.lng},${v.radius}) ON CONFLICT(site) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,radius=excluded.radius`;
      } else if (v.action === "issue") {
        if (
          !(await tx.employee.findFirst({
            where: { id: v.employee, isActive: true },
          }))
        )
          throw Error();
        token = randomBytes(32).toString("hex");
        const hash = createHash("sha256").update(token).digest("hex");
        const changed =
          await tx.$executeRaw`INSERT INTO field_ops.passes(employee,site,digest) VALUES(${v.employee},${v.site},${hash}) ON CONFLICT(employee) DO UPDATE SET site=excluded.site,digest=excluded.digest WHERE NOT EXISTS (SELECT 1 FROM field_ops.events i JOIN attendance a ON a.id=i.record WHERE i.employee=${v.employee} AND i.kind='IN' AND a."siteId"<>excluded.site AND NOT EXISTS(SELECT 1 FROM field_ops.events o WHERE o.record=i.record AND o.kind='OUT'))`;
        if (!changed) throw Error();
      } else if (v.action === "revoke") {
        await tx.$executeRaw`DELETE FROM field_ops.passes WHERE employee=${v.employee}`;
      } else if (v.action === "log") {
        await tx.$executeRaw`INSERT INTO field_ops.journal(site,author,category,detail,due) VALUES(${v.site},${user.id},${v.category},${v.detail},${v.due}::date)`;
      } else {
        await tx.$executeRaw`UPDATE field_ops.journal SET archived=CASE WHEN ${v.state}='archive' THEN now() ELSE NULL END, closed=CASE WHEN ${v.state}='close' THEN now() ELSE closed END WHERE id=${v.id}::uuid`;
      }
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "FIELD_" + v.action.toUpperCase(),
          entityType: "Field",
          entityId: "employee" in v ? v.employee : "site" in v ? v.site : v.id,
          metadata: v,
        },
      });
      return { token };
    });
    return Response.json(data, { headers });
  } catch {
    return Response.json(
      {
        error:
          "Not confirmed. Check site setup, active shifts and connection before retrying.",
      },
      { status: 409 },
    );
  }
}
export async function GET(req: Request) {
  if (!(await getCurrentUser())) return new Response(null, { status: 403 });
  const id = new URL(req.url).searchParams.get("photo");
  if (!id || !z.string().uuid().safeParse(id).success)
    return new Response(null, { status: 400 });
  const [row] = await prisma.$queryRaw<
    { photo: Uint8Array }[]
  >`SELECT photo FROM field_ops.events WHERE id=${id}::uuid AND stamp>now()-interval '30 days'`;
  return row?.photo
    ? new Response(new Uint8Array(row.photo), {
        headers: {
          ...headers,
          "Content-Type": "image/jpeg",
          "X-Content-Type-Options": "nosniff",
        },
      })
    : new Response(null, { status: 404 });
}
