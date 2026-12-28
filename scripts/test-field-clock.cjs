const ts = require("typescript"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
function load(file, deps = {}) {
  const out = {};
  new Function(
    "require",
    "exports",
    ts.transpile(fs.readFileSync("src/" + file + ".ts", "utf8"), {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    }),
  )((k) => deps[k] || require(k), out);
  return out;
}
const field = load("lib/field");
assert(field.inZone(80, 20, 100));
assert(!field.inZone(90, 20, 100));
assert(!field.inZone(100, 1, 100));
assert(!field.inZone(1, 51, 100));
assert(Math.abs(field.distanceM(0, 0, 0.001, 0) - 111.19) < 0.1);
assert.equal(
  field.indianTime(new Date("2026-12-31T18:30:00Z")).day,
  "2027-01-01",
);
const x = load("lib/attendance-excel").workbook({
  month: "2026-12",
  staff: [{ code: "2", name: "Example" }],
  records: [
    {
      code: "1",
      name: "Test",
      day: "2026-12-31",
      arrival: "22:00",
      endDay: "2027-01-01",
      departure: "06:00",
      hours: 8,
      shift: "Night",
      site: "Sample",
      exit: "exit",
      distance: 10,
      accuracy: 5,
    },
  ],
});
assert.equal(x.Sheets["Shift details"].G2.v, "2027-01-01");
assert.equal(x.Sheets["2026-12"].AG3.v, "N");
const excel = require("xlsx");
assert.equal(
  excel.read(excel.write(x, { type: "buffer", bookType: "xlsx" })).SheetNames
    .length,
  2,
);
let active = true,
  open = false,
  created = 0,
  closed = 0;
const db = {
  $queryRaw: async (q) =>
    q[0].includes("passes")
      ? active
        ? [{ site: "A", employee: "e", lat: 23, lng: 70, radius: 100 }]
        : []
      : open
        ? [{ site: "A", record: "r", shift: "Night" }]
        : [],
  $executeRaw: async () => 1,
  attendance: {
    findUnique: async () => null,
    create: async () => {
      created++;
      return { id: "r" };
    },
    update: async () => {
      closed++;
      return { id: "r" };
    },
  },
};
const api = load("app/api/clock/route", {
  "@/lib/prisma": { prisma: { $transaction: (fn) => fn(db) } },
  "@/lib/field": field,
  "@/lib/rate-limit": { rateLimit: () => ({ ok: true }) },
});
const photo = Buffer.concat([
  Buffer.from([255, 216, 255]),
  Buffer.alloc(1200),
  Buffer.from([255, 217]),
]).toString("base64");
async function post(data) {
  return (
    await api.POST(
      new Request("https://example.org/api/clock", {
        method: "POST",
        headers: { Authorization: "Bearer " + "1".repeat(64) },
        body: JSON.stringify({
          lat: 23,
          lng: 70,
          accuracy: 10,
          kind: "IN",
          shift: "Night",
          timestamp: Date.now(),
          photo,
          ...data,
        }),
      }),
    )
  ).status;
}
(async () => {
  assert.equal(await post({ lat: 24 }), 403);
  assert.equal(await post({ timestamp: 0 }), 400);
  assert.equal(await post({ photo: "" }), 400);
  assert.equal(await post({}), 200);
  open = true;
  assert.equal(await post({}), 409);
  assert.equal(await post({ kind: "OUT" }), 200);
  active = false;
  assert.equal(await post({}), 403);
  assert.equal(created, 1);
  assert.equal(closed, 1);
  console.log("Field checks passed");
})();
