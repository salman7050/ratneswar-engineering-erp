"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { categories } from "@/lib/field";
import type { FieldData } from "./page";
const field =
  "block w-full min-w-0 rounded-md border bg-white p-2.5 mt-1 text-sm";
const card = "rounded-xl border bg-white p-5 space-y-4";
export default function Field({
  sites,
  staff,
  records,
  logs,
  month,
}: FieldData) {
  const router = useRouter();
  const [tab, setTab] = useState("Register");
  const [site, choose] = useState(sites[0]?.id ?? "");
  const selected = sites.find((s) => s.id === site);
  const [meters, setMeters] = useState<string | null>(null);
  const [gps, setGPS] = useState("");
  const [msg, say] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, search] = useState("");
  const [bin, recycle] = useState(false);
  const matches = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const rows = records.filter((r) => matches(r.name, r.code, r.site));
  async function save(body: object) {
    setBusy(true);
    say("");
    setLink("");
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Refresh and sign in again.");
      say(
        data.token
          ? "Copy this private link now. It is displayed only once."
          : "Saved.",
      );
      if (data.token) setLink(location.origin + "/clock#" + data.token);
      router.refresh();
      return true;
    } catch (e) {
      say(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  const picker = (
    <label>
      Site
      <select
        className={field}
        value={site}
        onChange={(e) => {
          choose(e.target.value);
          setMeters(null);
          setGPS("");
          say("");
          setLink("");
        }}
      >
        {sites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
  async function exportRows() {
    try {
      (await import("@/lib/attendance-excel")).download({
        staff,
        records,
        month,
      });
    } catch {
      say("Could not download the register. Check your connection.");
    }
  }
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 text-sm text-slate-800 md:p-8">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-emerald-700">
          Field operations
        </p>
        <h1 className="text-2xl font-semibold">Attendance & site logs</h1>
      </div>
      <div className="flex flex-wrap gap-2">
        {["Register", "Site zones", "Employee links", "Site log"].map((t) => (
          <Button
            disabled={busy}
            key={t}
            variant={tab === t ? "default" : "outline"}
            onClick={() => {
              setTab(t);
              say("");
              setLink("");
              search("");
            }}
          >
            {t}
          </Button>
        ))}
      </div>
      {msg && (
        <p role="status" className="rounded-md border bg-white p-3">
          {msg}
        </p>
      )}
      {link && (
        <div className={card}>
          <input
            readOnly
            value={link}
            className={field}
            onFocus={(e) => e.target.select()}
          />
          <Button
            onClick={() =>
              navigator.clipboard.writeText(link).then(
                () => say("Copied. Share privately with this employee."),
                () => say("Select and copy the link manually."),
              )
            }
          >
            Copy link
          </Button>
        </div>
      )}
      {tab === "Register" && (
        <section className={card}>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="month"
              aria-label="Month"
              className="rounded-md border p-2"
              value={month}
              onChange={(e) =>
                router.push("/attendance?month=" + e.target.value)
              }
            />
            <input
              className="min-w-0 flex-1 rounded-md border p-2"
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Employee, code or site"
            />
            <Button onClick={exportRows}>Monthly Excel · All</Button>
          </div>
          <p>
            {rows.length} check-ins · {rows.filter((r) => !r.exit).length} open
            · {rows.reduce((n, r) => n + (r.hours ?? 0), 0).toFixed(1)} hours
            recorded
          </p>
          {!rows.length && (
            <p className="py-8 text-center text-slate-500">
              No GPS attendance for this selection. Set a site zone, then issue
              an employee link.
            </p>
          )}
          {rows.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap justify-between gap-3 border-t pt-3"
            >
              <div>
                <strong>
                  {r.name} · {r.code}
                </strong>
                <p>
                  {r.site} · {r.day}
                </p>
                <p>
                  {r.shift} · {r.arrival} –{" "}
                  {r.endDay && r.endDay !== r.day ? r.endDay + " " : ""}
                  {r.departure ?? "On site"} IST · {r.hours?.toFixed(2) ?? "—"}{" "}
                  h
                </p>
              </div>
              <div className="space-x-3 text-blue-700">
                <a
                  href={`https://maps.google.com/?q=${r.lat},${r.lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Map · {Math.round(r.distance)} m ±{Math.ceil(r.accuracy)}
                </a>
                {Date.now() - Date.parse(r.day) < 31 * 86400000 && (
                  <>
                    <a
                      href={"/api/attendance?photo=" + r.photo}
                      target="_blank"
                      rel="noreferrer"
                    >
                      In photo
                    </a>
                    {r.exit && (
                      <a
                        href={"/api/attendance?photo=" + r.exit}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Out photo
                      </a>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
          <p className="text-xs text-slate-500">
            Photos available for 30 days. Hours include breaks. Salary is
            unchanged.
          </p>
        </section>
      )}
      {tab === "Site zones" && (
        <form
          className={card}
          key={site + gps + selected?.lat}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save({
              action: "zone",
              site,
              lat: Number(f.get("lat")),
              lng: Number(f.get("lng")),
              radius: Number(f.get("radius")),
            });
          }}
        >
          {picker}
          <p>
            Stand at the authorised check-in point or enter its verified map
            coordinates. Only use a location where photography is permitted.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              navigator.geolocation.getCurrentPosition(
                (p) => {
                  if (p.coords.accuracy > 30)
                    return say("GPS uncertain. Try again outdoors.");
                  setGPS(p.coords.latitude + "," + p.coords.longitude);
                  say(
                    "Accuracy ±" +
                      Math.ceil(p.coords.accuracy) +
                      " m. Review before saving.",
                  );
                },
                () => say("Allow precise location or enter coordinates."),
                { enableHighAccuracy: true, timeout: 15000 },
              )
            }
          >
            Use current location
          </Button>
          <div className="grid gap-4 sm:grid-cols-3">
            <label>
              Latitude
              <input
                className={field}
                type="number"
                step="any"
                required
                name="lat"
                defaultValue={gps ? gps.split(",")[0] : (selected?.lat ?? "")}
              />
            </label>
            <label>
              Longitude
              <input
                className={field}
                required
                name="lng"
                type="number"
                step="any"
                defaultValue={gps ? gps.split(",")[1] : (selected?.lng ?? "")}
              />
            </label>
            <label>
              Radius (m)
              <input
                className={field}
                type="number"
                min="30"
                max="2000"
                required
                name="radius"
                value={meters ?? selected?.radius ?? 100}
                onChange={(e) => setMeters(e.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4 rounded-md bg-slate-50 p-3">
            <svg
              viewBox="0 0 180 140"
              width="180"
              aria-label="Site radius illustration"
            >
              <circle
                cx="90"
                cy="70"
                r="62"
                fill="#e0f2fe"
                stroke="#0284c7"
                strokeDasharray="4 3"
              />
              <circle cx="90" cy="70" r="5" fill="#075985" />
              <path d="M90 70h62" stroke="#075985" />
              <text x="119" y="63" fontSize="11" textAnchor="middle">
                {meters || selected?.radius || 100} m
              </text>
            </svg>
            <div>
              <b>Radius · {meters || selected?.radius || 100} m</b>
              <p>
                Full width · {2 * (Number(meters) || selected?.radius || 100)} m
              </p>
              {selected?.radius && (
                <a
                  className="text-blue-700"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://maps.google.com/?q=${selected.lat},${selected.lng}`}
                >
                  View saved pin on Google Maps
                </a>
              )}
            </div>
          </div>
          <Button disabled={busy || !site}>Save zone</Button>
        </form>
      )}
      {tab === "Employee links" && (
        <section className={card}>
          {picker}
          <p>
            One active attendance site per employee. Replacing a link disables
            the old one. Expense links stay separate.{" "}
            <Link href="/employees" className="text-blue-700">
              Manage employees →
            </Link>
          </p>
          {!selected?.radius && (
            <p className="text-amber-800">Save this site’s zone first.</p>
          )}
          {staff.map((e) => (
            <div
              key={e.id}
              className="flex flex-wrap items-center gap-3 border-t pt-3"
            >
              <div className="mr-auto">
                <b>
                  {e.name} · {e.code}
                </b>
                <p>
                  {sites.find((s) => s.id === e.site)?.name ?? "Unassigned"} ·{" "}
                  {e.linked ? "Active link" : "No link"}
                </p>
              </div>
              <Button
                disabled={busy || !selected?.radius}
                onClick={() => {
                  if (
                    confirm(
                      "Issue private attendance link for " +
                        e.name +
                        " at " +
                        selected?.name +
                        "? Any previous link will stop working.",
                    )
                  )
                    void save({ action: "issue", site, employee: e.id });
                }}
              >
                {e.linked ? "Replace" : "Issue link"}
              </Button>
              {e.linked && (
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => {
                    if (confirm("Disable attendance link for " + e.name + "?"))
                      void save({ action: "revoke", employee: e.id });
                  }}
                >
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
      {tab === "Site log" && (
        <>
          <form
            className={card}
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              if (
                await save({
                  action: "log",
                  site,
                  category: f.get("category"),
                  detail: f.get("detail"),
                  due: f.get("due") || null,
                })
              )
                form.reset();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {picker}
              <label>
                Record
                <select name="category" className={field}>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Due date (optional)
                <input type="date" name="due" className={field} />
              </label>
            </div>
            <textarea
              className={field}
              name="detail"
              placeholder="Work completed, quantities, equipment or follow-up"
              required
              minLength={2}
              maxLength={1500}
            />
            <Button disabled={busy || !site}>Add record</Button>
          </form>
          <section className={card}>
            <Button variant="outline" onClick={() => recycle(!bin)}>
              {bin ? "Back to records" : "Recycle bin"}
            </Button>
            {logs
              .filter((l) => l.bin === bin)
              .map((l) => (
                <div key={l.id} className="space-y-2 border-t pt-3">
                  <b>
                    {l.category} · {l.site}
                  </b>
                  <p>
                    {l.day} · {l.author}{" "}
                    {l.done ? "· Closed" : l.due ? "· Due " + l.due : ""}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{l.detail}</p>
                  {(bin
                    ? ["restore"]
                    : l.done
                      ? ["archive"]
                      : ["close", "archive"]
                  ).map((state) => (
                    <Button
                      key={state}
                      className="mr-2 capitalize"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void save({ action: "update", id: l.id, state })
                      }
                    >
                      {state}
                    </Button>
                  ))}
                </div>
              ))}
          </section>
        </>
      )}
    </main>
  );
}
