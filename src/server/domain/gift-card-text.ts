import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  create,
  type Font,
  type FontCollection,
  type PathCommand,
} from "fontkit";

export type GiftCardFontWeight = "regular" | "semibold";

const FONT_FILES: Record<GiftCardFontWeight, string> = {
  regular: "Inter-Regular.ttf",
  semibold: "Inter-SemiBold.ttf",
};

const fontCache = new Map<GiftCardFontWeight, Font>();

function asFont(value: Font | FontCollection | null): Font {
  if (!value || !("layout" in value)) {
    throw new Error("GIFT_CARD_FONT_INVALID");
  }
  return value;
}

function fontCandidates(filename: string): string[] {
  const cwd = process.cwd();
  return [
    path.join(cwd, "public", "fonts", filename),
    path.join(cwd, ".next", "standalone", "public", "fonts", filename),
  ];
}

export async function loadGiftCardFont(
  weight: GiftCardFontWeight,
): Promise<Font> {
  const cached = fontCache.get(weight);
  if (cached) return cached;

  const filename = FONT_FILES[weight];
  let lastError: unknown;
  for (const candidate of fontCandidates(filename)) {
    try {
      const buffer = await readFile(candidate);
      const font = asFont(create(buffer));
      fontCache.set(weight, font);
      return font;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("GIFT_CARD_FONT_MISSING");
}

export function giftCardTextWidth(
  font: Font,
  text: string,
  size: number,
  tracking = 0,
): number {
  if (!text) return 0;
  const run = font.layout(text);
  const scale = size / font.unitsPerEm;
  const extra = Math.max(0, run.glyphs.length - 1) * tracking;
  return run.advanceWidth * scale + extra;
}

export function fitGiftCardFontSize(
  font: Font,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
): number {
  let size = startSize;
  while (size > minSize && giftCardTextWidth(font, text, size) > maxWidth) {
    size -= 1;
  }
  return size;
}

export function wrapGiftCardText(
  font: Font,
  text: string,
  size: number,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (!current || giftCardTextWidth(font, next, size) <= maxWidth) {
      current = next;
      continue;
    }
    lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  return lines;
}

function round(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

function glyphPathData(
  commands: PathCommand[],
  scale: number,
  originX: number,
  originY: number,
): string {
  const parts: string[] = [];
  for (const command of commands) {
    if (command.command === "closePath") {
      parts.push("Z");
      continue;
    }
    const nums: string[] = [];
    for (let i = 0; i < command.args.length; i += 1) {
      const value = command.args[i] ?? 0;
      nums.push(
        i % 2 === 0
          ? round(value * scale + originX)
          : round(-value * scale + originY),
      );
    }
    const op =
      command.command === "moveTo"
        ? "M"
        : command.command === "lineTo"
          ? "L"
          : command.command === "quadraticCurveTo"
            ? "Q"
            : "C";
    parts.push(`${op}${nums.join(" ")}`);
  }
  return parts.join(" ");
}

export function renderGiftCardText(options: {
  font: Font;
  text: string;
  x: number;
  baseline: number;
  size: number;
  fill: string;
  anchor?: "start" | "middle" | "end";
  tracking?: number;
}): string {
  const text = options.text;
  if (!text) return "";

  const tracking = options.tracking ?? 0;
  const run = options.font.layout(text);
  const scale = options.size / options.font.unitsPerEm;
  const width = giftCardTextWidth(options.font, text, options.size, tracking);
  const anchor = options.anchor ?? "start";
  let cursor =
    anchor === "middle"
      ? options.x - width / 2
      : anchor === "end"
        ? options.x - width
        : options.x;

  const paths: string[] = [];
  for (let i = 0; i < run.glyphs.length; i += 1) {
    const glyph = run.glyphs[i];
    const pos = run.positions[i];
    if (!glyph || !pos) continue;
    const originX = cursor + pos.xOffset * scale;
    const originY = options.baseline - pos.yOffset * scale;
    const d = glyphPathData(glyph.path.commands, scale, originX, originY);
    if (d) {
      paths.push(`<path d="${d}" fill="${options.fill}"/>`);
    }
    cursor += pos.xAdvance * scale + tracking;
  }
  return paths.join("");
}
