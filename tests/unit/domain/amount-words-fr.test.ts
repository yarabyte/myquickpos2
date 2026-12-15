import { describe, expect, it } from "vitest";
import {
  amountInFrenchWordsFcfa,
  integerToFrenchWords,
  invoiceAmountInWordsSentence,
  quoteAmountInWordsSentence,
} from "@/server/domain/amount-words-fr";

describe("integerToFrenchWords", () => {
  it.each([
    [0, "zéro"],
    [1, "un"],
    [11, "onze"],
    [21, "vingt-et-un"],
    [71, "soixante-et-onze"],
    [80, "quatre-vingts"],
    [81, "quatre-vingt-un"],
    [90, "quatre-vingt-dix"],
    [100, "cent"],
    [200, "deux cents"],
    [201, "deux cent un"],
    [1000, "mille"],
    [10_000, "dix mille"],
    [93_500, "quatre-vingt-treize mille cinq cents"],
    [1_000_000, "un million"],
    [2_000_000, "deux millions"],
    [1_001_001, "un million mille un"],
  ] as const)("%i → %s", (n, expected) => {
    expect(integerToFrenchWords(n)).toBe(expected);
  });

  it("refuse les montants invalides", () => {
    expect(() => integerToFrenchWords(-1)).toThrow("INVALID_AMOUNT");
    expect(() => integerToFrenchWords(1.5)).toThrow("INVALID_AMOUNT");
  });
});

describe("formules document", () => {
  it("met le montant devis en majuscules avec FCFA", () => {
    expect(amountInFrenchWordsFcfa(10_000)).toBe("DIX MILLE FCFA");
    expect(quoteAmountInWordsSentence(10_000)).toBe(
      "Arrêté le présent devis à la somme de : DIX MILLE FCFA",
    );
  });

  it("met le montant facture au féminin", () => {
    expect(invoiceAmountInWordsSentence(10_000)).toBe(
      "Arrêtée la présente facture à la somme de : DIX MILLE FCFA",
    );
  });
});
