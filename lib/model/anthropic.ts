import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { ANSWER_SYSTEM, AnswerOut, GUIDE_SYSTEM, GuideText, ModelError, renderExcerpts, type Excerpt, type ModelProvider } from "./index";

type Effort = "low" | "medium" | "high";

export class AnthropicProvider implements ModelProvider {
  name = "anthropic";
  private client = new Anthropic(); // reads ANTHROPIC_API_KEY (or a signed-in `ant` profile)
  private effort: Effort;

  constructor(public model: string) {
    const e = process.env.GUIDEHUB_MODEL_EFFORT;
    this.effort = e === "low" || e === "high" ? e : "medium";
  }

  private async call<T extends z.ZodType>(system: string, user: string, schema: T, signal?: AbortSignal): Promise<z.infer<T>> {
    let res;
    try {
      res = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { effort: this.effort, format: betaZodOutputFormat(schema) },
        // If a safety classifier declines, the API retries on a fallback model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      }, { signal });
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) throw new ModelError("The model took too long and was stopped.");
      if (e instanceof Anthropic.AuthenticationError) throw new ModelError("The model API key was rejected. Check ANTHROPIC_API_KEY.");
      if (e instanceof Anthropic.RateLimitError) throw new ModelError("The model API rate limit was reached. Try again shortly.");
      if (e instanceof Anthropic.APIError) throw new ModelError(`The model API failed (${e.status ?? "network"}).`);
      throw e;
    }
    if (res.stop_reason === "refusal") throw new ModelError("The model declined this request.");
    if (res.stop_reason === "max_tokens") throw new ModelError("The model's answer was cut off.");
    if (!res.parsed_output) throw new ModelError("The model returned output that did not match the schema.");
    return res.parsed_output as z.infer<T>;
  }

  writeGuide(input: { repo: string; heuristics: string; excerpts: Excerpt[]; signal?: AbortSignal }) {
    const user = `Repository: ${input.repo}

Facts GuideHub already extracted from manifests and imports (reliable):
${input.heuristics}

Excerpts:
${renderExcerpts(input.excerpts)}

Write the guide fields. For "modules", write one entry per module id listed in the facts. For "readingPath", keep the same files in the same order and rewrite only "teaches".`;
    return this.call(GUIDE_SYSTEM, user, GuideText, input.signal);
  }

  answer(input: { repo: string; question: string; excerpts: Excerpt[] }) {
    const user = `Repository: ${input.repo}

Excerpts:
${renderExcerpts(input.excerpts)}

Question: ${input.question}`;
    return this.call(ANSWER_SYSTEM, user, AnswerOut);
  }
}
