import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { distanceM, indianTime, inZone } from "@/lib/field";
import { createHash } from "node:crypto";
import { z } from "zod";

const respond = (data: object, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const input = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().positive().max(50),
  shift: z.enum(["Day", "Night"]),
  kind: z.enum(["IN", "OUT"]),
  timestamp: z.number().finite(),
  photo: z
    .string()
    .min(1000)
    .max(100000)
    .regex(/^\/9j\/[A-Za-z0-9+/]+=*$/),
});
type Pass = {
  employee: string;
  site: string;
  name: string;
  label: string;
  lat: number;
  lng: number;
  radius: number;
};
export async function POST(req: Request) {
  const secret = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!secret || !/^[a-f0-9]{64}$/.test(secret))
    return respond({ error: "Invalid link." }, 403);
  const digest = createHash("sha256").update(secret).digest("hex");
  if (!rateLimit("clock:" + digest, 20, 60000).ok)
    return respond({ error: "Please wait a minute." }, 429);
  if (Number(req.headers.get("content-length")) > 110000)
    return respond({ error: "Photo too large." }, 413);
  try {
    const data = await req.json();
    return await prisma.$transaction(async (tx) => {
      const [p] = await tx.$queryRaw<
        Pass[]
      >`SELECT p.employee,p.site,e.name,s.name AS label,z.lat,z.lng,z.radius FROM field_ops.passes p JOIN employees e ON e.id=p.employee JOIN sites s ON s.id=p.site JOIN field_ops.zones z ON z.site=p.site WHERE p.digest=${digest} AND e."isActive" AND s.status='ACTIVE' FOR UPDATE OF p`;
      if (!p)
        return respond({ error: "Link disabled. Contact the office." }, 403);
      const [open] = await tx.$queryRaw<
        { record: string; site: string; shift: string }[]
      >`SELECT i.shift,a.id as record,a."siteId" as site FROM field_ops.events i JOIN attendance a ON i.record=a.id WHERE i.employee=${p.employee} AND i.kind='IN' AND NOT EXISTS(SELECT 1 FROM field_ops.events o WHERE o.record=i.record AND o.kind='OUT') LIMIT 1`;
      if (open && open.site !== p.site)
        return respond(
          { error: "Open shift at another site. Contact the office." },
          409,
        );
      const kind = open ? "OUT" : "IN";
      const { day, time } = indianTime();
      const date = new Date(day);
      const exists =
        !open &&
        (await tx.attendance.findUnique({
          where: {
            siteId_employeeId_date: {
              siteId: p.site,
              employeeId: p.employee,
              date,
            },
          },
          select: { id: true },
        }));
      if (data?.kind === "status")
        return respond({
          name: p.name,
          site: p.label,
          radius: p.radius,
          shift: open?.shift,
          kind: exists ? "DONE" : kind,
        });
      const parsed = input.safeParse(data);
      if (!parsed.success)
        return respond(
          { error: "Capture a new photo with GPS accuracy within 50 m." },
          400,
        );
      const { lat, lng, accuracy, timestamp, photo } = parsed.data;
      if (kind !== parsed.data.kind || exists)
        return respond(
          { error: "Already recorded. Reload to check your shift." },
          409,
        );
      if (Math.abs(Date.now() - timestamp) > 60000)
        return respond({ error: "GPS reading expired. Try again." }, 400);
      const distance = distanceM(lat, lng, p.lat, p.lng);
      if (!inZone(distance, accuracy, p.radius))
        return respond(
          {
            error:
              "Outside the verified area or GPS uncertain. Move closer to the site centre.",
          },
          403,
        );
      if (
        Buffer.from(photo, "base64").readUInt16BE(
          Buffer.from(photo, "base64").length - 2,
        ) !== 0xffd9
      )
        return respond({ error: "Recapture photo." }, 400);
      const row = open
        ? await tx.attendance.update({
            where: { id: open.record },
            data: { checkOut: time },
          })
        : await tx.attendance.create({
            data: {
              siteId: p.site,
              employeeId: p.employee,
              date,
              checkIn: time,
              status: "PRESENT",
              notes: "GPS check-in",
            },
          });
      await tx.$executeRaw`INSERT INTO field_ops.events(record,employee,kind,lat,lng,accuracy,distance,radius,shift,photo) VALUES(${row.id},${p.employee},${kind},${lat},${lng},${accuracy},${distance},${p.radius},${open?.shift ?? parsed.data.shift},decode(${photo},'base64'))`;
      await tx.$executeRaw`UPDATE field_ops.events SET photo=NULL WHERE stamp<now()-interval '30 days' AND photo IS NOT NULL`;
      return respond({
        message:
          (open ? "Checked out" : "Checked in") +
          " · " +
          day +
          " " +
          time +
          " IST",
        kind: open ? "DONE" : "OUT",
      });
    });
  } catch {
    return respond(
      {
        error: "Could not confirm attendance. Reload to check before retrying.",
      },
      503,
    );
  }
}
