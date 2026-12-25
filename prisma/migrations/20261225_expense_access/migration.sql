ALTER TABLE expense_members ADD COLUMN IF NOT EXISTS "allSites" boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS "siteIds" text[] NOT NULL DEFAULT '{}';
UPDATE expense_members m SET "siteIds" = ARRAY[e."siteId"] FROM employees e
WHERE upper(m."employeeCode") = upper(e."employeeCode") AND e."isActive" AND e."siteId" IS NOT NULL
AND NOT m."allSites" AND cardinality(m."siteIds") = 0;
CREATE TABLE IF NOT EXISTS public.project_highlights (
  reference text PRIMARY KEY, client text NOT NULL, work text NOT NULL, scope text NOT NULL, awarded date NOT NULL
);
ALTER TABLE public.project_highlights ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_highlights FROM anon, authenticated;
