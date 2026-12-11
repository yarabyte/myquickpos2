import { describe, expect, it } from "vitest";
import {
  formatCustomerNumber,
  parseCustomerNumber,
} from "@/server/domain/customer-number";

describe("numéro client", () => {
  it("formate MQ-00001", () => {
    expect(formatCustomerNumber(1)).toBe("MQ-00001");
    expect(formatCustomerNumber(42, "MQ")).toBe("MQ-00042");
    expect(formatCustomerNumber(99999)).toBe("MQ-99999");
  });

  it("refuse une séquence invalide", () => {
    expect(() => formatCustomerNumber(0)).toThrow("INVALID_SEQUENCE");
    expect(() => formatCustomerNumber(1.5)).toThrow("INVALID_SEQUENCE");
  });

  it("parse un numéro valide", () => {
    expect(parseCustomerNumber("MQ-00007")).toEqual({
      prefix: "MQ",
      sequence: 7,
    });
  });

  it("refuse un numéro mal formé", () => {
    expect(parseCustomerNumber("X")).toBeNull();
    expect(parseCustomerNumber("mq-0")).toBeNull();
  });
});
