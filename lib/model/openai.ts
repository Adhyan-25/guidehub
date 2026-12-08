import "server-only";
import { z } from "zod";
import { ANSWER_SYSTEM, AnswerOut, GUIDE_SYSTEM, GuideText, ModelError, answerPrompt, guidePrompt, type Excerpt, type ModelProvider } from "./index";

class RetryableError extends ModelError {}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";

/** Any OpenAI-compatible chat API (Google Gemini's free tier, Groq, OpenRouter…). Output is JSON checked with zod. */
export class OpenAICompatProvider implements ModelProvider {
  name = "openai";
  constructor(
    public model: string,
    private baseUrl: string,
    private key: string,
    private fallback?: string, // tried once when the main model is busy, fails or is slow
  ) {}

  static fromEnv(): OpenAICompatProvider {
    const gemini = process.env.GEMINI_API_KEY;
    const key = gemini ?? process.env.OPENAI_API_KEY ?? "";
    const base = process.env.OPENAI_BASE_URL ?? (gemini ? GEMINI_BASE : "https://api.openai.com/v1");
    const model = process.env.GUIDEHUB_MODEL ?? (gemini ? "gemini-3.8-flash" : "gpt-4o-mini");
    const fallback = gemini && !process.env.GUIDEHUB_MODEL ? "gemini-3.5-flash-lite" : undefined;
    return new OpenAICompatProvider(model, base.replace(/\/$/, ""), key, fallback);
  }

  private async call<T extends z.ZodType>(system: string, user: string, schema: T, signal?: AbortSignal): Promise<z.infer<T>> {
    const shape = JSON.stringify(z.toJSONSchema(schema));
    const messages = [
      { role: "system", content: `${system}\n\nReply with one JSON object only, matching this JSON Schema:\n${shape}` },
      { role: "user", content: user },
    ];
    let res: Response;
    try {
      res = await this.send(this.model, messages, signal);
    } catch (e) {
      if (!this.fallback || !(e instanceof RetryableError)) throw e;
      res = await this.send(this.fallback, messages, signal);
    }
    const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string }; finish_reason?: string }[] } | null;
    const choice = body?.choices?.[0];
    if (choice?.finish_reason === "length") throw new ModelError("The model's answer was cut off.");
    const text = (choice?.message?.content ?? "").replace(/^```(?:json)?\s*|\s*```$/g, "");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new ModelError("The model returned output that was not JSON.");
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ModelError("The model returned output that did not match the schema.");
    return parsed.data as z.infer<T>;
  }

  private async send(model: string, messages: object[], signal?: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
        body: JSON.stringify({ model, messages, response_format: { type: "json_object" } }),
        signal: signal ?? AbortSignal.timeout(this.fallback ? 50_000 : 120_000),
      });
    } catch (e) {
      if ((e as Error).name === "AbortError" || (e as Error).name === "TimeoutError") throw new RetryableError("The model took too long and was stopped.");
      throw new RetryableError("The model API could not be reached.");
    }
    if (res.status === 401 || res.status === 403) throw new ModelError("The model API key was rejected. Check GEMINI_API_KEY / OPENAI_API_KEY.");
    if (res.status === 429) throw new RetryableError("The model API rate limit was reached. Try again shortly.");
    if (!res.ok) throw new (res.status >= 500 ? RetryableError : ModelError)(`The model API failed (${res.status}).`);
    return res;
  }

  writeGuide(input: { repo: string; heuristics: string; excerpts: Excerpt[]; signal?: AbortSignal }) {
    return this.call(GUIDE_SYSTEM, guidePrompt(input), GuideText, input.signal);
  }

  answer(input: { repo: string; question: string; excerpts: Excerpt[] }) {
    return this.call(ANSWER_SYSTEM, answerPrompt(input), AnswerOut);
  }
}
