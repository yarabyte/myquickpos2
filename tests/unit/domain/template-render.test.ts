import { describe, expect, it } from "vitest";
import {
  escapeTemplateValue,
  renderTemplate,
} from "@/server/domain/template-render";

describe("templates WhatsApp", () => {
  it("échappe les variables utilisateur", () => {
    expect(escapeTemplateValue("a{{x}}b")).toBe("a{ {x} }b");
  });

  it("interpolates sans injection de placeholders", () => {
    expect(
      renderTemplate("Bonjour {{name}}, code {{code}}", {
        name: "Ada {{hack}}",
        code: "123456",
      }),
    ).toBe("Bonjour Ada { {hack} }, code 123456");
  });
});
