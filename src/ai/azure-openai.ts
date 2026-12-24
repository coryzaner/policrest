/**
 * Azure OpenAI chat completions with the Workers AI `ai.run()` shape the
 * recovered WorkersAI class already calls.
 */
import { getAzureToken } from "../azure/token.js";

export interface AzureOpenAIOptions {
  endpoint: string;
  deployment: string;
  apiVersion?: string;
  apiKey?: string;
}

interface RunInput {
  messages: { role: string; content: string }[];
  response_format?: { type?: string; json_schema?: unknown };
  max_tokens?: number;
  temperature?: number;
  stream?: boolean;
}

export class AzureOpenAIBinding {
  constructor(private opts: AzureOpenAIOptions) {}

  async run(model: string, input: RunInput): Promise<{ response: string } | ReadableStream<Uint8Array>> {
    const deployment = this.opts.deployment || model;
    const url = new URL(
      `/openai/deployments/${encodeURIComponent(deployment)}/chat/completions`,
      this.opts.endpoint.replace(/\/$/, "") + "/",
    );
    url.searchParams.set("api-version", this.opts.apiVersion || "2024-10-21");
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.opts.apiKey) headers["api-key"] = this.opts.apiKey;
    else if (!process.env.IDENTITY_ENDPOINT && !process.env.MSI_ENDPOINT) {
      throw new Error("Azure OpenAI needs AZURE_OPENAI_API_KEY or a managed identity");
    } else headers.authorization = `Bearer ${await getAzureToken("https://cognitiveservices.azure.com")}`;

    const schema = input.response_format?.json_schema;
    const body: Record<string, unknown> = {
      messages: input.messages,
      temperature: input.temperature ?? 0.2,
      max_tokens: input.max_tokens ?? 2048,
      stream: !!input.stream,
    };
    if (schema && typeof schema === "object") {
      const wrapped = "name" in (schema as object) ? schema : { name: "result", schema };
      body.response_format = { type: "json_schema", json_schema: wrapped };
    }
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Azure OpenAI HTTP ${res.status}: ${detail.slice(0, 300)}`);
    }
    if (input.stream) return toWorkersStream(res);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content ?? "";
    return { response: content };
  }
}

/** Workers AI copilot parser expects SSE lines `data: {"response":"..."}`. */
function toWorkersStream(res: Response): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  return new ReadableStream({
    async start(controller) {
      const reader = res.body?.getReader();
      if (!reader) {
        controller.close();
        return;
      }
      let buf = "";
      const emit = (text: string) => {
        if (!text) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ response: text })}\n\n`));
      };
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const json = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
              emit(json.choices?.[0]?.delta?.content ?? "");
            } catch {
              /* ignore keepalives */
            }
          }
        }
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch (err) {
        controller.error(err);
        return;
      }
      controller.close();
    },
  });
}
