const assert = require("node:assert/strict");
const { AsyncLocalStorage } = require("node:async_hooks");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/prisma.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  reportDiagnostics: true,
});
assert.equal(compiled.diagnostics.length, 0);
const requests = new AsyncLocalStorage();

function load(worker) {
  let created = 0;
  class Adapter {
    constructor(options) { this.options = options; }
  }
  class Client {
    constructor(options) {
      this.id = ++created;
      this.options = options;
      this.user = { findMany: () => this.id };
    }
    $transaction() { return this.id; }
  }
  const sandbox = {
    exports: {},
    navigator: { userAgent: worker ? "Cloudflare-Workers" : "Node.js" },
    process: { env: { DATABASE_URL: "postgresql://user:p%40ss@localhost:5432/db", NODE_ENV: "production" } },
    require(name) {
      if (name === "@prisma/client") return { PrismaClient: Client };
      if (name === "@prisma/adapter-pg") return { PrismaPg: Adapter };
      if (name === "@opennextjs/cloudflare") return {
        getCloudflareContext() {
          const ctx = requests.getStore();
          assert.ok(ctx, "Database client accessed outside a Worker request");
          return { ctx };
        },
      };
      throw new Error("Unexpected import: " + name);
    },
  };
  vm.runInNewContext(compiled.outputText, sandbox);
  return { ...sandbox.exports, count: () => created };
}

(async () => {
  const worker = load(true);
  assert.equal(worker.count(), 0, "Import must not create a Worker connection");
  const first = {};
  const second = {};
  let firstClient;
  let secondClient;
  await Promise.all([
    requests.run(first, async () => {
      firstClient = worker.getPrisma();
      await Promise.resolve();
      assert.equal(worker.getPrisma(), firstClient);
      assert.equal(worker.prisma.user.findMany(), firstClient.id);
      assert.equal(worker.prisma.$transaction(), firstClient.id);
    }),
    requests.run(second, async () => {
      secondClient = worker.getPrisma();
      await Promise.resolve();
      assert.equal(worker.getPrisma(), secondClient);
      assert.equal(worker.prisma.user.findMany(), secondClient.id);
    }),
  ]);
  assert.notEqual(firstClient, secondClient, "Concurrent requests must not share Prisma clients");
  assert.equal(firstClient.options.adapter.options.max, 2);
  assert.equal(firstClient.options.adapter.options.connectionString, "postgresql://user:p%40ss@localhost:5432/db");
  requests.run({}, () => assert.notEqual(worker.getPrisma(), firstClient));
  assert.equal(worker.count(), 3);

  const node = load(false);
  assert.equal(node.count(), 0);
  assert.equal(node.getPrisma(), node.getPrisma(), "Node should reuse a process-local client");
  assert.equal(node.count(), 1);
  assert.equal(node.getPrisma().options.adapter.options.max, 1);
  console.log("PASS: lazy initialization, concurrent request isolation, method binding, URL normalization, and Node reuse");
})().catch(error => { console.error(error); process.exitCode = 1; });
