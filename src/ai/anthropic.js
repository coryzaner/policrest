/**
 * Small slice of the Anthropic Messages API used by the recovered GrcAI client.
 * The Worker bundle shipped the full SDK. This module keeps the two calls that
 * client makes: beta.messages.parse (structured output) and beta.messages.stream.
 */
import { z } from "zod";

export class RateLimitError extends Error {
  constructor(message = "Rate limited") {
    super(message);
    this.name = "RateLimitError";
  }
}

export class APIError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "APIError";
    this.status = status;
  }
}

function textFromContent(content) {
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") parts.push(block.text);
    else if (typeof block.text === "string") parts.push(block.text);
    else if (typeof block.json === "string") parts.push(block.json);
    else if (block.json && typeof block.json === "object") parts.push(JSON.stringify(block.json));
  }
  return parts.join("\n").trim();
}

export class Anthropic {
  static RateLimitError = RateLimitError;
  static APIError = APIError;

  constructor({ apiKey, baseURL, timeout } = {}) {
    if (!apiKey) throw new Error("apiKey is required");
    this.apiKey = apiKey;
    this.baseURL = (baseURL || "https://api.anthropic.com").replace(/\/$/, "");
    this.timeout = timeout ?? 60_000;
    this.beta = {
      messages: {
        parse: (body, opts) => this.parse(body, opts),
        stream: (body) => this.stream(body),
      },
    };
  }

  async request(path, body, timeout) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout ?? this.timeout);
    try {
      const res = await fetch(`${this.baseURL}${path}`, {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": Array.isArray(body.betas) ? body.betas.join(",") : "server-side-fallback-2026-07-01",
        },
        body: JSON.stringify(body),
      });
      const raw = await res.text();
      let json = {};
      try {
        json = raw ? JSON.parse(raw) : {};
      } catch {
        json = { error: { message: raw.slice(0, 300) } };
      }
      if (res.status === 429) throw new RateLimitError(json.error?.message || "Rate limited");
      if (!res.ok) throw new APIError(res.status, json.error?.message || `Anthropic HTTP ${res.status}`);
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  wireBody(body) {
    const format = body.output_config?.format;
    const output = body.output_config
      ? {
          ...body.output_config,
          format: format ? { type: format.type, schema: format.schema } : undefined,
        }
      : undefined;
    return { wire: { ...body, output_config: output }, format };
  }

  async parse(body, opts = {}) {
    const { wire, format } = this.wireBody(body);
    const json = await this.request("/v1/messages", wire, opts.timeout ?? this.timeout);
    const text = textFromContent(json.content);
    let parsed = json.parsed_output ?? null;
    if (parsed == null && format?.parse && text) parsed = format.parse(text);
    return { ...json, parsed_output: parsed };
  }

  stream(body) {
    const ctrl = new AbortController();
    const collected = { stop_reason: null, content: [] };
    const self = this;
    const { wire } = this.wireBody(body);
    let started = null;

    async function* events() {
      const res = await fetch(`${self.baseURL}/v1/messages`, {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": self.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": Array.isArray(body.betas) ? body.betas.join(",") : "server-side-fallback-2026-07-01",
        },
        body: JSON.stringify({ ...wire, stream: true }),
      });
      if (res.status === 429) throw new RateLimitError("Rate limited");
      if (!res.ok) {
        const raw = await res.text();
        throw new APIError(res.status, raw.slice(0, 300) || `Anthropic HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split("\n");
        buf = chunks.pop() ?? "";
        for (const line of chunks) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          let evt;
          try {
            evt = JSON.parse(data);
          } catch {
            continue;
          }
          if (evt.type === "message_delta" && evt.delta?.stop_reason) collected.stop_reason = evt.delta.stop_reason;
          if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
            collected.content.push({ type: "text", text: evt.delta.text });
          }
          yield evt;
        }
      }
    }

    const iterator = {
      abort() {
        ctrl.abort();
      },
      async finalMessage() {
        if (!started) started = events();
        for await (const _evt of started) {
          /* drain if the caller did not already iterate */
        }
        return collected;
      },
      [Symbol.asyncIterator]() {
        started = events();
        return started;
      },
    };
    return iterator;
  }
}

/** Same shape the bundled SDK's zodOutputFormat returned to messages.parse. */
export function zodOutputFormat(schema) {
  const { $schema, ...rest } = z.toJSONSchema(schema);
  return {
    type: "json_schema",
    schema: rest,
    parse(text) {
      let value;
      try {
        value = JSON.parse(text);
      } catch {
        const start = text.indexOf("{");
        const end = text.lastIndexOf("}");
        if (start < 0 || end <= start) throw new Error("Structured output was not JSON");
        value = JSON.parse(text.slice(start, end + 1));
      }
      const parsed = schema.safeParse(value);
      if (!parsed.success) {
        throw new Error(`Failed to parse structured output: ${parsed.error.message}`);
      }
      return parsed.data;
    },
  };
}
