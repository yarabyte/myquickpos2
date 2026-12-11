/**
 * Short UI confirmation sounds via Web Audio (no asset files).
 * Safe to call from click handlers; no-ops when AudioContext is unavailable.
 */

type OscillatorKind = "sine" | "triangle" | "square" | "sawtooth";

type Tone = {
  frequency: number;
  startAt: number;
  duration: number;
  gain?: number;
  type?: OscillatorKind;
};

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new Ctx();
  }
  return sharedCtx;
}

function playTones(tones: readonly Tone[]): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  void ctx.resume().then(() => {
    const now = ctx.currentTime;
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = tone.gain ?? 0.08;
      const start = now + tone.startAt;
      const end = start + tone.duration;

      osc.type = tone.type ?? "sine";
      osc.frequency.setValueAtTime(tone.frequency, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  });
}

/** Two-note ascending chime — order sent to cashier. */
export function playOrderSentSound(): void {
  playTones([
    { frequency: 880, startAt: 0, duration: 0.09, gain: 0.09, type: "sine" },
    {
      frequency: 1174.66,
      startAt: 0.1,
      duration: 0.14,
      gain: 0.1,
      type: "sine",
    },
  ]);
}

/** Urgent triple beep — bill requested at the table. */
export function playBillRequestedSound(): void {
  playTones([
    { frequency: 988, startAt: 0, duration: 0.08, gain: 0.12, type: "square" },
    {
      frequency: 988,
      startAt: 0.12,
      duration: 0.08,
      gain: 0.12,
      type: "square",
    },
    {
      frequency: 1319,
      startAt: 0.28,
      duration: 0.16,
      gain: 0.14,
      type: "square",
    },
  ]);
}
