/** Hour of day 0–23 in Africa/Douala (UTC+1, no DST). */
export function hourInDouala(date: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Douala",
    hour: "numeric",
    hourCycle: "h23",
  }).format(date);
  return Number(hour);
}
