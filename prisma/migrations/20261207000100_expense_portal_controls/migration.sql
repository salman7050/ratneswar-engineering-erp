-- Additive employee identity, settlement and private portal tables.
ALTER TYPE "ExpenseSubmissionStatus" ADD VALUE IF NOT EXISTS 'PAID';
ALTER TYPE "MemberPassbookEntryType" ADD VALUE IF NOT EXISTS 'PAYMENT';
ALTER TABLE "expense_members" ADD COLUMN "employeeCode" TEXT;
CREATE UNIQUE INDEX "expense_members_employeeCode_key" ON "expense_members"("employeeCode");
ALTER TABLE "expense_submissions" ADD COLUMN "paidAt" TIMESTAMP(3), ADD COLUMN "paymentReference" TEXT;
ALTER TABLE "expense_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_submission_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_passbook_entries" ENABLE ROW LEVEL SECURITY;
