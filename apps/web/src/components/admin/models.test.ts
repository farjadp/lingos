import { describe, expect, it } from "vitest";
import { bestModel, textModels } from "./models";

describe("model choice", () => {
  it("takes the newest strong model, and the second family for chat", () => {
    const openai = ["gpt-5.6-sol", "gpt-6.2-sol", "gpt-6.3-astra", "gpt-6-luna", "gpt-6.3-astra-2026-12-11", "gpt-9-new"];
    expect(bestModel("openai", "analysis", openai)).toBe("gpt-6.3-astra");
    expect(bestModel("openai", "chat", openai)).toBe("gpt-6.2-sol");
    const claude = ["claude-opus-4-8", "claude-opus-5", "claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-4-5-20251001"];
    expect(bestModel("anthropic", "vision", claude)).toBe("claude-opus-5-6");
    expect(bestModel("anthropic", "chat", claude)).toBe("claude-sonnet-5-6");
  });
  it("does not pick a preview or an old major version", () => {
    const ids = ["gemini-2.5-pro", "gemini-3.1-pro-preview", "gemini-3.8-flash", "gemini-3.5-flash-lite"];
    expect(bestModel("gemini", "vision", ids)).toBe("gemini-3.8-flash");
    expect(bestModel("gemini", "vision", [...ids, "gemini-4-pro"])).toBe("gemini-4-pro");
  });
  it("picks nothing from names it does not know", () => expect(bestModel("openai", "chat", ["abc"])).toBe(""));
  it("hides models for other jobs", () => {
    expect(textModels(["gpt-6-tts", "gpt-6.2-sol", "text-embedding-3-large", "gpt-6.3-astra", "gpt-6.3-astra-2026-12-11"]))
      .toEqual(["gpt-6.3-astra", "gpt-6.2-sol"]);
  });
});
