import { loadConfig } from "../config.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class LlmError extends Error {
  constructor(message, { status = 500, code = "LLM_ERROR", retryable = false } = {}) {
    super(message);
    this.name = "LlmError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function getProviderConfig(config = loadConfig()) {
  const active = config.llm.active_provider;
  const provider = config.llm.providers[active];
  if (!provider) {
    throw new LlmError(`Unknown active LLM provider: ${active}`, {
      status: 500,
      code: "PROVIDER_NOT_FOUND"
    });
  }
  return { active, provider };
}

export async function callChat({
  messages,
  temperature = 0.7,
  maxTokens,
  config = loadConfig(),
  fetchImpl = globalThis.fetch,
  retries = 3
}) {
  const { active, provider } = getProviderConfig(config);
  if (provider.enabled === false) {
    throw new LlmError("This provider is disabled.", {
      status: 400,
      code: "PROVIDER_DISABLED"
    });
  }

  const apiKey = process.env[provider.envKey];
  if (!apiKey) {
    throw new LlmError(`${provider.envKey} is missing from .env.`, {
      status: 400,
      code: "API_KEY_MISSING"
    });
  }

  let lastError;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    const temperatureParameter = active === "openai" && provider.model === "gpt-6.1-terra"
      ? {}
      : { temperature };
    const tokenLimit = maxTokens
      ? active === "openai"
        ? { max_completion_tokens: maxTokens }
        : { max_tokens: maxTokens }
      : {};
    const response = await fetchImpl(`${provider.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: provider.model,
        messages,
        ...temperatureParameter,
        ...tokenLimit
      })
    });

    if (response.ok) {
      const data = await response.json();
      return {
        provider: active,
        model: provider.model,
        content: data.choices?.[0]?.message?.content || "",
        usage: data.usage || {}
      };
    }

    const status = response.status;
    if (status === 429) {
      const retryAfter = Number(response.headers?.get?.("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 500 * 2 ** attempt;
      lastError = new LlmError(
        "The provider is rate-limited. Pausing before trying again.",
        { status: 429, code: "RATE_LIMITED", retryable: true }
      );
      if (attempt < retries - 1) await sleep(delay);
      continue;
    }

    let detail = "";
    try {
      const data = await response.json();
      const message = data?.error?.message;
      if (typeof message === "string") {
        detail = message
          .replaceAll(apiKey, "[redacted]")
          .replace(/[\r\n]+/g, " ")
          .slice(0, 500);
      }
    } catch {
      detail = "The provider returned an unreadable error response.";
    }

    throw new LlmError(
      `LLM provider returned HTTP ${status}${detail ? `: ${detail}` : ". Check provider configuration and credentials."}`,
      { status: status >= 400 && status < 600 ? status : 502, code: "PROVIDER_ERROR" }
    );
  }

  throw lastError;
}

