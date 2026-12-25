"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize, fail, ok, zodError } from "@/lib/actions/action-utils";

function makeToken() {
  return `${crypto.randomUUID().replaceAll("-", "")}${crypto.randomUUID().replaceAll("-", "")}`;
}

const accessSchema = z.object({
  allSites: z.boolean(),
  siteIds: z.array(z.string().min(1)).max(500),
});

export async function saveSiteAccess(input: z.infer<typeof accessSchema> & { id: string }) {
  const { user, error } = await authorize("expenses", "edit");
  if (!user) return error;
  const parsed = accessSchema.extend({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return zodError(parsed.error);
  const { id, allSites, siteIds } = parsed.data;
  await prisma.expenseMember.update({ where: { id }, data: { allSites, siteIds: allSites ? [] : siteIds } });
  revalidatePath("/expenses");
  return ok({ id });
}

const memberSchema = accessSchema.extend({
  employeeCode: z.string().trim().min(1).max(80).transform(v => v.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().nullable(),
  roleLabel: z.string().trim().min(2).max(80),
  businessUnit: z.string().trim().min(2).max(120).default("Ratneswar Engineering"),
  area: z.string().trim().max(120).optional().nullable(),
});

export async function createExpenseMember(input: z.infer<typeof memberSchema>) {
  const { user, error } = await authorize("expenses", "create");
  if (!user) return error;

  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) return zodError(parsed.error);

  const employee = await prisma.employee.findFirst({ where: { employeeCode: { equals: parsed.data.employeeCode, mode: "insensitive" }, isActive: true }, select: { name: true, designation: true, phone: true, employeeCode: true } });
  const employeeCode = employee?.employeeCode.toUpperCase() ?? parsed.data.employeeCode;
  if (await prisma.expenseMember.findUnique({ where: { employeeCode } })) return fail("This employee already has a link. Use Copy Link or New Link.");
  const member = await prisma.expenseMember.create({
    data: {
      employeeCode,
      name: employee?.name ?? parsed.data.name,
      phone: employee?.phone ?? parsed.data.phone ?? null,
      roleLabel: employee?.designation ?? parsed.data.roleLabel,
      businessUnit: parsed.data.businessUnit,
      area: parsed.data.area || null,
      allSites: parsed.data.allSites, siteIds: parsed.data.allSites ? [] : parsed.data.siteIds,
      token: makeToken(),
      createdById: user.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      action: "EXPENSE_MEMBER_CREATED",
      entityType: "ExpenseMember",
      entityId: member.id,
      userId: user.id,
      metadata: { name: member.name, roleLabel: member.roleLabel },
    },
  });

  revalidatePath("/expenses");
  return ok(member);
}

export async function setExpenseMemberActive(id: string, isActive: boolean) {
  const { user, error } = await authorize("expenses", "edit");
  if (!user) return error;

  const member = await prisma.expenseMember.update({ where: { id }, data: { isActive } });
  await prisma.auditLog.create({
    data: {
      action: isActive ? "EXPENSE_LINK_ENABLED" : "EXPENSE_LINK_REVOKED",
      entityType: "ExpenseMember",
      entityId: id,
      userId: user.id,
    },
  });
  revalidatePath("/expenses");
  return ok(member);
}

export async function regenerateExpenseMemberLink(id: string) {
  const { user, error } = await authorize("expenses", "edit");
  if (!user) return error;

  const member = await prisma.expenseMember.update({
    where: { id },
    data: { token: makeToken(), isActive: true },
  });
  await prisma.auditLog.create({
    data: {
      action: "EXPENSE_LINK_REGENERATED",
      entityType: "ExpenseMember",
      entityId: id,
      userId: user.id,
    },
  });
  revalidatePath("/expenses");
  return ok(member);
}

export async function approveExpenseSubmission(id: string) {
  const { user, error } = await authorize("expenses", "approve");
  if (!user) return error;

  const submission = await prisma.expenseSubmission.findUnique({
    where: { id },
    include: { member: true, items: { include: { site: true } } },
  });
  if (!submission) return fail("Submission not found.");
  if (submission.status !== "PENDING") return fail("This submission has already been reviewed.");
  if (!submission.items.length) return fail("Submission has no expense lines.");

  const applied = await prisma.$transaction(async (tx) => {
    const claimed = await tx.expenseSubmission.updateMany({ where: { id, status: "PENDING" }, data: { status: "APPROVED", reviewedAt: new Date(), reviewedById: user.id } });
    if (!claimed.count) return false;
    for (const item of submission.items) {
      const siteLabel = item.site?.name || item.siteName || "General / Office";
      const categoryLabel = item.category.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());
      const expense = await tx.expense.create({
        data: {
          category: item.category,
          description: item.siteId ? item.description : `[${siteLabel}] ${item.description}`,
          amount: item.amount,
          date: item.date,
          businessUnit: submission.member.businessUnit,
          transactionType: "EXPENSE",
          payee: submission.member.employeeCode ? `${submission.member.name} (${submission.member.employeeCode})` : submission.member.name,
          paymentMode: item.paymentMode,
          bankReference: item.reference,
          documentUrl: item.receiptUrl,
          documentStatus: item.receiptUrl ? "AVAILABLE" : "DOCUMENT_PENDING",
          source: "EMPLOYEE_LINK",
          approved: true,
          siteId: item.siteId,
          createdById: user.id,
        },
      });

      await tx.memberPassbookEntry.create({
        data: {
          type: "EXPENSE",
          date: item.date,
          description: `${categoryLabel} | ${siteLabel} | ${item.description}`,
          amount: item.amount,
          reference: item.reference,
          proofUrl: item.receiptUrl,
          memberId: submission.memberId,
          siteId: item.siteId,
          sourceExpenseId: expense.id,
          createdById: user.id,
        },
      });

      await tx.expenseSubmissionItem.update({
        where: { id: item.id },
        data: { expenseId: expense.id },
      });
    }

    await tx.auditLog.create({
      data: {
        action: "EXPENSE_SUBMISSION_APPROVED",
        entityType: "ExpenseSubmission",
        entityId: id,
        userId: user.id,
        metadata: { memberId: submission.memberId, itemCount: submission.items.length },
      },
    });
    return true;
  });
  if (!applied) return fail("This submission has already been reviewed.");
  for (const item of submission.items) if (item.siteId) revalidatePath(`/sites/${item.siteId}`);
  revalidatePath("/dashboard");
  revalidatePath("/analytics");
  revalidatePath("/expenses");
  return ok(undefined);
}

export async function rejectExpenseSubmission(id: string) {
  const { user, error } = await authorize("expenses", "approve");
  if (!user) return error;

  const current = await prisma.expenseSubmission.findUnique({ where: { id }, select: { status: true, memberId: true } });
  if (!current) return fail("Submission not found.");
  if (current.status !== "PENDING") return fail("This submission has already been reviewed.");

  const changed = await prisma.expenseSubmission.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "REJECTED", reviewedAt: new Date(), reviewedById: user.id },
  });
  if (!changed.count) return fail("This submission has already been reviewed.");
  await prisma.auditLog.create({
    data: {
      action: "EXPENSE_SUBMISSION_REJECTED",
      entityType: "ExpenseSubmission",
      entityId: id,
      userId: user.id,
      metadata: { memberId: current.memberId },
    },
  });
  revalidatePath("/expenses");
  return ok(undefined);
}

const advanceSchema = z.object({
  memberId: z.string().min(1),
  amount: z.number().positive().max(100000000),
  date: z.coerce.date(),
  purpose: z.string().trim().min(2).max(500),
  reference: z.string().trim().max(120).optional().nullable(),
  proofUrl: z.string().trim().max(1000).optional().nullable(),
});

export async function recordMemberAdvance(input: z.infer<typeof advanceSchema>) {
  const { user, error } = await authorize("expenses", "create");
  if (!user) return error;

  const parsed = advanceSchema.safeParse(input);
  if (!parsed.success) return zodError(parsed.error);

  const member = await prisma.expenseMember.findUnique({ where: { id: parsed.data.memberId }, select: { id: true, name: true } });
  if (!member) return fail("Member not found.");

  const entry = await prisma.memberPassbookEntry.create({
    data: {
      type: "ADVANCE",
      date: parsed.data.date,
      description: parsed.data.purpose,
      amount: parsed.data.amount,
      reference: parsed.data.reference || null,
      proofUrl: parsed.data.proofUrl || null,
      memberId: member.id,
      createdById: user.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      action: "MEMBER_ADVANCE_RECORDED",
      entityType: "MemberPassbookEntry",
      entityId: entry.id,
      userId: user.id,
      metadata: { memberId: member.id, amount: parsed.data.amount },
    },
  });
  revalidatePath("/expenses");
  return ok(entry);
}

// Record a confirmed reimbursement/settlement, never initiate a bank payment or post a second expense.
export async function markExpenseSubmissionPaid(id: string, reference: string) {
  const { user, error } = await authorize("expenses", "edit");
  if (!user) return error;
  const ref = z.string().trim().min(2).max(150).safeParse(reference);
  if (!ref.success) return fail("Enter payment reference or settlement note.");
  const applied = await prisma.$transaction(async tx => {
    const changed = await tx.expenseSubmission.updateMany({ where: { id, status: "APPROVED" }, data: { status: "PAID", paidAt: new Date(), paymentReference: ref.data } });
    if (!changed.count) return false;
    const submission = await tx.expenseSubmission.findUniqueOrThrow({ where: { id }, include: { items: true } });
    const amount = submission.items.filter(i => i.reimbursementRequested).reduce((sum, i) => sum + Math.round(Number(i.amount) * 100), 0) / 100;
    if (amount > 0) await tx.memberPassbookEntry.create({ data: { type: "PAYMENT", memberId: submission.memberId, date: new Date(), amount, description: "Confirmed reimbursement", reference: ref.data, createdById: user.id } });
    await tx.auditLog.create({ data: { action: "EXPENSE_SUBMISSION_PAID", entityType: "ExpenseSubmission", entityId: id, userId: user.id, metadata: { amount, reference: ref.data } } });
    return true;
  });
  if (!applied) return fail("Only approved, unsettled submissions can be marked paid.");
  revalidatePath("/expenses");
  return ok(undefined);
}
