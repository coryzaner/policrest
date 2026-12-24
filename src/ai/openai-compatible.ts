/** OpenAI-compatible chat completions for AI_BASE_URL / AI_MODEL / AI_API_KEY. */
export class OpenAICompatibleBinding {
  constructor(
    private baseUrl: string,
    private model: string,
    private apiKey: string,
  ) {}

  async run(_model: string, input: {
    messages: { role: string; content: string }[];
    response_format?: { type?: string; json_schema?: unknown };
    max_tokens?: number;
    temperature?: number;
    stream?: boolean;
  }): Promise<{ response: string } | ReadableStream<Uint8Array>> {
    const url = new URL("/v1/chat/completions", this.baseUrl.replace(/\/$/, "") + "/");
    const schema = input.response_format?.json_schema;
    const body: Record<string, unknown> = {
      model: this.model,
      messages: input.messages,
      temperature: input.temperature ?? 0.2,
      max_tokens: input.max_tokens ?? 2048,
      stream: !!input.stream,
    };
    if (schema && typeof schema === "object") {
      body.response_format = {
        type: "json_schema",
        json_schema: "name" in (schema as object) ? schema : { name: "result", schema },
      };
    }
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`OpenAI-compatible HTTP ${res.status}: ${detail.slice(0, 300)}`);
    }
    if (input.stream) return res.body ?? new ReadableStream();
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return { response: json.choices?.[0]?.message?.content ?? "" };
  }
}
