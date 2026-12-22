/** A party stays open only while it still has a non-voided line. */
export function orderHasActiveLines(
  lines: readonly { status: string }[],
): boolean {
  return lines.some((line) => line.status !== "VOIDED");
}
