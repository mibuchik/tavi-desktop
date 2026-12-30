import { describe, expect, it } from "vitest";
import { buildChatSystemPrompt, buildModelIdentityAnchor } from "../electron/apiClient";

describe("apiClient chat system prompt and identity anchor", () => {
  it("returns Fimno 1 (9B) identity anchor for the legacy ID", () => {
    const prompt = buildModelIdentityAnchor("xallmi-lem");
    expect(prompt).toContain("Fimno 1 (9B)");
    expect(prompt).toContain("Tavi, ассистент Aperfold");
    expect(prompt).toContain("локально в Tavi Desktop");
  });

  it("identifies Dabl 1 as an Aperfold profile without claiming authorship or unsupported features", () => {
    const prompt = buildModelIdentityAnchor("xallbi-ion");
    expect(prompt).toContain("Dabl 1");
    expect(prompt).toContain("Tavi, ассистент Aperfold");
    expect(prompt).toContain("NOTICE.md");
    expect(prompt).not.toMatch(/512K|35B-A3B|MTP|мультимодальное зрение/);
  });

  it("identifies Thread 1 by its historical gateway IDs", () => {
    for (const id of ["xallbi-nam", "xallbi-nam:latest", "xall-turbo/xallbi-nam:latest"]) {
      const prompt = buildModelIdentityAnchor(id);
      expect(prompt).toContain("Thread 1 (73B");
      expect(prompt).toContain("Tavi, ассистент Aperfold");
      expect(prompt).toContain("Mixture of Architectures");
      expect(prompt).toContain("Qwen4-35B-A3B");
      expect(prompt).not.toContain("Fimno 1");
    }
  });

  it("leaves the concrete model to the router and third-party identities to the provider", () => {
    const auto = buildModelIdentityAnchor("xall-auto");
    expect(auto).toContain("Tavi");
    expect(auto).not.toMatch(/Fimno|Dabl|Thread/);
    expect(buildModelIdentityAnchor("ollama/command-r")).toBe("");
    expect(buildModelIdentityAnchor("ext_custom/xallbi-nam")).toBe("");
  });

  it("keeps Chat system prompt completely free of agentic tools, subagents, and skill dumps", () => {
    const chatSys = buildChatSystemPrompt("xallmi-lem", {
      id: "p1",
      name: "Demo Project",
      description: "Desc",
      systemPrompt: "Always answer briefly.",
      files: [{ id: "f1", name: "spec.md", content: "Spec content", size: 12, addedAt: 0 }],
      createdAt: 0,
      updatedAt: 0,
    });
    expect(chatSys).toContain("Fimno 1 (9B)");
    expect(chatSys).toContain("tavi-artifact");
    expect(chatSys).toContain("Always answer briefly.");
    expect(chatSys).toContain("Spec content");
    expect(chatSys).not.toContain("tavi__spawn_subagent");
    expect(chatSys).not.toContain("tavi__read_skill");
    expect(chatSys).not.toContain("Available installed skills");
  });
});
