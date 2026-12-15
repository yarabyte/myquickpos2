/**
 * Convert an integer XAF amount to French words (Cameroon / France style):
 * 70 = soixante-dix, 80 = quatre-vingts, 90 = quatre-vingt-dix.
 * Output is uppercase with "FCFA" suffix for legal documents.
 */

const UNITS = [
  "",
  "un",
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
] as const;

const TEENS = [
  "dix",
  "onze",
  "douze",
  "treize",
  "quatorze",
  "quinze",
  "seize",
  "dix-sept",
  "dix-huit",
  "dix-neuf",
] as const;

const TENS = [
  "",
  "",
  "vingt",
  "trente",
  "quarante",
  "cinquante",
  "soixante",
] as const;

function wordAt(list: readonly string[], index: number): string {
  if (index < 0 || index >= list.length) return "";
  return list.at(index) ?? "";
}

function underSixty(n: number): string {
  if (n < 10) return wordAt(UNITS, n);
  if (n < 20) return wordAt(TEENS, n - 10);
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  const tenWord = wordAt(TENS, ten);
  if (unit === 0) return tenWord;
  if (unit === 1) return `${tenWord}-et-un`;
  return `${tenWord}-${wordAt(UNITS, unit)}`;
}

/** 0..99 */
function underHundred(n: number): string {
  if (n < 60) return underSixty(n);
  if (n < 80) {
    // 60-79: soixante + 0-19 (« et » before un / onze)
    const rest = n - 60;
    if (rest === 0) return "soixante";
    if (rest === 1) return "soixante-et-un";
    if (rest === 11) return "soixante-et-onze";
    return `soixante-${underSixty(rest)}`;
  }
  // 80-99: quatre-vingt(s) + 0-19
  const rest = n - 80;
  if (rest === 0) return "quatre-vingts";
  return `quatre-vingt-${underSixty(rest)}`;
}

/** 0..999 */
function underThousand(n: number): string {
  if (n < 100) return underHundred(n);
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  let head: string;
  if (hundreds === 1) {
    head = "cent";
  } else {
    head = `${wordAt(UNITS, hundreds)} cent`;
    if (rest === 0) head += "s";
  }
  if (rest === 0) return head;
  return `${head} ${underHundred(rest)}`;
}

/** Absolute integer words without currency (lowercase). */
export function integerToFrenchWords(amount: number): string {
  if (!Number.isInteger(amount) || !Number.isFinite(amount) || amount < 0) {
    throw new Error("INVALID_AMOUNT");
  }
  if (amount === 0) return "zéro";

  const billions = Math.floor(amount / 1_000_000_000);
  const millions = Math.floor((amount % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((amount % 1_000_000) / 1_000);
  const units = amount % 1_000;

  const parts: string[] = [];

  if (billions > 0) {
    if (billions === 1) parts.push("un milliard");
    else parts.push(`${underThousand(billions)} milliards`);
  }
  if (millions > 0) {
    if (millions === 1) parts.push("un million");
    else parts.push(`${underThousand(millions)} millions`);
  }
  if (thousands > 0) {
    if (thousands === 1) parts.push("mille");
    else parts.push(`${underThousand(thousands)} mille`);
  }
  if (units > 0) {
    parts.push(underThousand(units));
  }

  return parts.join(" ");
}

/** Uppercase legal form: "DIX MILLE FCFA". */
export function amountInFrenchWordsFcfa(amount: number): string {
  return `${integerToFrenchWords(amount).toUpperCase()} FCFA`;
}

/** Quote closing formula. */
export function quoteAmountInWordsSentence(totalTtc: number): string {
  return `Arrêté le présent devis à la somme de : ${amountInFrenchWordsFcfa(totalTtc)}`;
}

/** Invoice closing formula. */
export function invoiceAmountInWordsSentence(totalTtc: number): string {
  return `Arrêtée la présente facture à la somme de : ${amountInFrenchWordsFcfa(totalTtc)}`;
}
