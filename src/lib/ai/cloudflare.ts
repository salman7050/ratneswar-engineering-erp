import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

type Output = string | { response?: string; choices?: { message?: { content?: string } }[] };
function readText(result?: Output) {
  const value = typeof result === "string" ? result : result?.response || result?.choices?.[0]?.message?.content;
  return typeof value === "string" ? value.trim() : "";
}

type WorkersAi = { run(model: string, input: { messages: CloudAiMessage[]; temperature: number; max_tokens: number }): Promise<Output> };

function workersAi() {
  try {
    return (getCloudflareContext().env as { AI?: WorkersAi }).AI;
  } catch {
    return undefined;
  }
}

export type CloudAiMessage = { role: "system" | "user" | "assistant"; content: string };

interface CloudflareAiResponse {
  success?: boolean;
  errors?: Array<{ message?: string }>;
  result?: Output;
}

export function cloudAiConfigured() {
  return Boolean(workersAi() || (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_API_TOKEN));
}

export async function callCloudflareAI(
  messages: CloudAiMessage[],
  model = process.env.CLOUDFLARE_AI_MODEL || "@cf/zai-org/glm-4.7-flash",
  maxTokens = 4096,
  timeoutMs = 60_000
): Promise<string> {
  const binding = workersAi();
  if (binding) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Cloud AI timed out.")), timeoutMs);
    });
    const result = await Promise.race([
      Promise.resolve().then(() => binding.run(model, { messages, temperature: 0.1, max_tokens: maxTokens })),
      deadline,
    ]).finally(() => clearTimeout(timer));
    const text = readText(result);
    if (text) return text;
    throw new Error("Workers AI returned an empty response.");
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_API_TOKEN;
  if (!accountId || !token) throw new Error("Cloud AI is not configured yet. Add the Cloudflare account ID and AI API token in hosting environment variables.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages, temperature: 0.1, max_tokens: maxTokens }),
      signal: controller.signal,
      cache: "no-store",
    });

    const payload = await response.json().catch(() => ({})) as CloudflareAiResponse;
    if (!response.ok || payload.success === false) {
      const reason = payload.errors?.map((e) => e.message).filter(Boolean).join("; ") || `HTTP ${response.status}`;
      throw new Error(`Cloud AI request failed: ${reason}`);
    }

    const result = payload.result;
    const text = readText(result);
    if (!text?.trim()) throw new Error("Cloud AI returned an empty response.");
    return text.trim();
  } finally {
    clearTimeout(timeout);
  }
}
