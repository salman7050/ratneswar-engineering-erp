import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// A Worker invocation owns its TCP sockets. Never reuse its pool in another invocation.
const requestClients = new WeakMap<object, PrismaClient>();

function normalizePostgresConnectionString(raw: string): string {
  const match = raw.match(/^(postgres(?:ql)?:\/\/)(.*)$/i);
  if (!match) return raw;

  const scheme = match[1];
  const rest = match[2] ?? "";
  const separator = rest.lastIndexOf("@");
  if (separator < 0) return raw;

  const credentials = rest.slice(0, separator);
  const destination = rest.slice(separator + 1);
  const colon = credentials.indexOf(":");
  if (colon < 0) return raw;

  const usernameRaw = credentials.slice(0, colon);
  const passwordRaw = credentials.slice(colon + 1);

  const canonicalize = (value: string) => {
    try {
      return encodeURIComponent(decodeURIComponent(value));
    } catch {
      return encodeURIComponent(value);
    }
  };

  return `${scheme}${canonicalize(usernameRaw)}:${canonicalize(passwordRaw)}@${destination}`;
}

function createPrisma(workerRequest: boolean): PrismaClient {
  const rawConnectionString = process.env.DATABASE_URL;
  if (!rawConnectionString) throw new Error("DATABASE_URL is required");

  const adapter = new PrismaPg({
    connectionString: normalizePostgresConnectionString(rawConnectionString),
    // Limit concurrent sockets within each request, while allowing parallel reads.
    max: workerRequest ? 2 : 1,
    connectionTimeoutMillis: 30_000,
    idleTimeoutMillis: 10_000,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export function getPrisma(): PrismaClient {
  // OpenNext exposes the current invocation through async-local context.
  // Node builds / local CLI do not need a Cloudflare context.
  if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") {
    const { ctx } = getCloudflareContext();
    let client = requestClients.get(ctx);
    if (!client) {
      client = createPrisma(true);
      requestClients.set(ctx, client);
    }
    return client;
  }

  return globalForPrisma.prisma ??= createPrisma(false);
}

// Resolve lazily, only when a page, action, or route uses Prisma. Preserve
// existing model delegates and bind client methods (including $transaction).
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getPrisma();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
