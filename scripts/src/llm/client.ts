export interface LlmConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface LlmClient {
  available: boolean;
  complete(prompt: string, systemPrompt?: string): Promise<string>;
  completeJson<T = any>(prompt: string, systemPrompt?: string): Promise<T>;
}

export function createLlmClient(config: LlmConfig = {}): LlmClient {
  const apiKey = config.apiKey ?? process.env.MEETING_LLM_API_KEY ?? process.env.OPENAI_API_KEY;
  const baseUrl = config.baseUrl ?? process.env.MEETING_LLM_BASE_URL ?? "https://api.openai.com/v1";
  const model = config.model ?? process.env.MEETING_LLM_MODEL ?? "gpt-4o-mini";

  if (!apiKey) {
    return {
      available: false,
      async complete() {
        throw new Error("LLM 未配置 API Key，使用规则分析模式。");
      },
      async completeJson() {
        throw new Error("LLM 未配置 API Key，使用规则分析模式。");
      },
    };
  }

  async function rawComplete(prompt: string, systemPrompt?: string): Promise<string> {
    const messages = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push({ role: "user", content: prompt });
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages, temperature: 0.2 }),
    });
    if (!resp.ok) {
      throw new Error(`LLM 请求失败 (${resp.status}): ${await resp.text()}`);
    }
    const data = await resp.json() as any;
    return data.choices?.[0]?.message?.content ?? "";
  }

  return {
    available: true,
    async complete(prompt: string, systemPrompt?: string) {
      return rawComplete(prompt, systemPrompt);
    },
    async completeJson<T = any>(prompt: string, systemPrompt?: string): Promise<T> {
      const text = await rawComplete(prompt, systemPrompt);
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("LLM 未返回有效 JSON");
      return JSON.parse(jsonMatch[0]) as T;
    },
  };
}
