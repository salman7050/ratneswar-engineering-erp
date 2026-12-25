import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { participantFilter } from "@/lib/work-sharing";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireUser();

  const tasks = await prisma.task.findMany({
    where: participantFilter(user.id),
    select: {
      id: true, title: true, status: true, notes: true,
      assignedTo: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });
  return NextResponse.json({ tasks }, { headers: { "Cache-Control": "private, no-store" } });
}
