// The free-tier model path (Gemini / any OpenAI-compatible API): request shape and JSON checking, with fetch stubbed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelError } from "@/lib/model";
import { OpenAICompatProvider } from "@/lib/model/openai";

const reply = (content: string, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("OpenAI-compatible provider", () => {
  const p = new OpenAICompatProvider("gemini-3.8-flash", "https://example.test/v1", "k");
  const input = { repo: "a/b", question: "Where is main?", excerpts: [{ id: "E1", path: "src/main.ts", start: 1, end: 3, text: "x" }] };

  it("sends a JSON chat request and parses a fenced JSON answer", async () => {
    const answer = { answer: "In src/main.ts", citations: [{ excerpt: "E1", start_line: 1, end_line: 2 }], confidence: "high", missing_evidence: [] };
    const f = reply("```json\n" + JSON.stringify(answer) + "\n```");
    vi.stubGlobal("fetch", f);
    await expect(p.answer(input)).resolves.toEqual(answer);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
    expect(JSON.parse(init.body as string)).toMatchObject({ model: "gemini-3.8-flash", response_format: { type: "json_object" } });
  });

  it("rejects output that does not match the schema, and a bad key", async () => {
    vi.stubGlobal("fetch", reply('{"answer": 5}'));
    await expect(p.answer(input)).rejects.toBeInstanceOf(ModelError);
    vi.stubGlobal("fetch", reply("{}", 401));
    await expect(p.answer(input)).rejects.toThrow(/key was rejected/);
  });

  it("tries the fallback model once when the main model is busy", async () => {
    const answer = { answer: "x", citations: [], confidence: "none", missing_evidence: [] };
    const f = vi.fn(async (_u: string, init: RequestInit) =>
      JSON.parse(init.body as string).model === "main"
        ? new Response("{}", { status: 503 })
        : new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] })),
    );
    vi.stubGlobal("fetch", f);
    const fb = new OpenAICompatProvider("main", "https://example.test/v1", "k", "lite");
    await expect(fb.answer(input)).resolves.toEqual(answer);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("uses Gemini's endpoint when GEMINI_API_KEY is set", () => {
    vi.stubEnv("GEMINI_API_KEY", "g");
    const g = OpenAICompatProvider.fromEnv();
    vi.unstubAllEnvs();
    expect(g.model).toBe("gemini-3.8-flash");
    expect((g as unknown as { baseUrl: string }).baseUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
  });
});
