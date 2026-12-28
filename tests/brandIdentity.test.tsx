import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AperfoldMark, AssistantIdentity } from "../src/components/BrandMarks";
import { SelectMenu } from "../src/components/SelectMenu";
import { getStrings } from "../src/lib/i18n";
import { BUILTIN_MODELS, codeModelSpec } from "../src/lib/modelSelection";

describe("Aperfold and Tavi", () => {
  it("labels the desktop and the coding assistant in both languages", () => {
    for (const language of ["ru", "en"] as const) {
      const t = getStrings(language);
      expect(t.appName).toBe("Tavi Desktop");
      expect(t.settingsTitle).toContain("Tavi Desktop");
      expect(t.codeAgentTitle).toContain("Tavi Code");
      expect(t.modelsSubtitle).toContain("Aperfold");
    }
    expect(renderToStaticMarkup(<AperfoldMark size={35} />)).toContain('src="./aperfold.svg"');
  });

  it("pairs the assistant with public models and leaves third-party identities intact", () => {
    for (const { label, value } of BUILTIN_MODELS) {
      const html = renderToStaticMarkup(<AssistantIdentity model={codeModelSpec(value)} label={label} />);
      expect(html).toContain('src="./tavi.svg"');
      expect(html).toContain("Tavi · " + label);
    }
    for (const model of ["ext_provider/xallbi-nam", "ollama/command-r"]) {
      const html = renderToStaticMarkup(<AssistantIdentity model={model} label="Saved name" />);
      expect(html).toContain("Saved name");
      expect(html).not.toMatch(/Tavi|tavi\.svg/);
    }
  });

  it("shows an unconfigured external model without offering it in the menu", () => {
    const value = "ext_custom/custom-model";
    const menu = renderToStaticMarkup(<SelectMenu value={value} options={BUILTIN_MODELS}
      ariaLabel="Model" fallbackLabel={value} onChange={() => {}} />);
    expect(menu).toContain('title="Model · ext_custom/custom-model"');
    expect(menu.slice(menu.indexOf("</button>"))).not.toContain(value);
  });
});
