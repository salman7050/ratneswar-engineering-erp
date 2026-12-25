import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveStoredFileUrls } from "@/lib/supabase/storage-server";
import { UploadDialog } from "@/components/documents/upload-dialog";

export default async function OurWork() {
  await requirePermission("documents", "view");
  const [sites, files, orders] = await Promise.all([
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.document.findMany({ where: { category: "WORK_ORDER" }, orderBy: { createdAt: "desc" },
      select: { id: true, name: true, fileUrl: true, site: { select: { name: true, location: true } } } }),
    prisma.$queryRaw<{client:string; work:string; scope:string; reference:string; date:string}[]>
      `SELECT client, work, scope, reference, to_char(awarded, 'DD Mon YYYY') AS date FROM project_highlights ORDER BY awarded DESC`,
  ]);
  const documents = await resolveStoredFileUrls(files);
  return <main className="mx-auto max-w-6xl space-y-6 p-5 md:p-9">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-3xl font-semibold">Our Work</h1>
      <UploadDialog portfolio sites={sites} employees={[]} />
    </header>
    {!!documents.length && <section>
      <h2 className="mb-3 text-lg font-semibold">Uploaded work orders</h2>
      <div className="grid gap-4 md:grid-cols-2">{documents.map(doc =>
        <article key={doc.id} className="rounded-lg border border-l-4 border-l-blue-700 bg-card p-5">
          <h3 className="break-words text-lg font-semibold">{doc.name}</h3>
          {doc.site && <p className="my-2 text-sm">{doc.site.name} · {doc.site.location}</p>}
          {doc.fileUrl && <a className="text-sm underline" href={doc.fileUrl} target="_blank" rel="noreferrer">Open document</a>}
        </article>)}</div>
    </section>}
    <h2 className="text-lg font-semibold">Awarded projects</h2>
    <section className="grid gap-5 md:grid-cols-2">{orders.map(({client, work, scope, reference: ref, date}) =>
      <article key={ref} className="rounded-lg border border-t-4 border-t-teal-700 bg-card p-6">
        <p className="text-sm font-medium text-teal-700">{client}</p>
        <h3 className="my-2 text-xl font-semibold">{work}</h3>
        <p className="text-sm text-muted-foreground">{scope}</p>
        <footer className="mt-6 flex flex-wrap justify-between gap-2 border-t pt-3 text-xs">
          <span className="break-all">{ref}</span><time>{date}</time>
        </footer>
      </article>)}</section>
  </main>;
}
