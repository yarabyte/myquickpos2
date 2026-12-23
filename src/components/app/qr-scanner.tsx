"use client";

import {
  Check,
  Flashlight,
  FlashlightOff,
  Keyboard,
  ScanLine,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fr } from "@/i18n/fr";
import {
  playScanAcceptedSound,
  playScanRejectedSound,
  unlockUiAudio,
} from "@/lib/ui-sound";
import { cn } from "@/lib/utils";

export type QrScanOutcome =
  undefined | boolean | { ok: boolean; message?: string };

type Props = {
  onScan: (value: string) => QrScanOutcome | Promise<QrScanOutcome>;
  onClose: () => void;
  title?: string;
  hint?: string;
  manualPlaceholder?: string;
};

type Phase = "starting" | "scanning" | "processing" | "accepted" | "rejected";

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
};

const SUCCESS_HOLD_MS = 720;
const REJECT_HOLD_MS = 2200;

export function scanAccepted(result: QrScanOutcome): boolean {
  if (result === false) return false;
  if (
    typeof result === "object" &&
    result !== null &&
    "ok" in result &&
    result.ok === false
  ) {
    return false;
  }
  return true;
}

export function scanOutcomeMessage(result: QrScanOutcome): string | undefined {
  if (
    typeof result === "object" &&
    result !== null &&
    "message" in result &&
    typeof result.message === "string" &&
    result.message.length > 0
  ) {
    return result.message;
  }
  return undefined;
}

function buzz(ok: boolean): void {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  ) {
    return;
  }
  navigator.vibrate(ok ? 18 : [40, 50, 40]);
}

export function QrScanner({
  onScan,
  onClose,
  title,
  hint,
  manualPlaceholder,
}: Props) {
  const titleId = useId();
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const phaseRef = useRef<Phase>("starting");
  const lastRejectedRef = useRef<{ value: string; until: number } | null>(null);
  const holdTimerRef = useRef<number>(0);
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
    onCloseRef.current = onClose;
  }, [onScan, onClose]);

  const setPhaseSafe = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const finishAccepted = useCallback(() => {
    playScanAcceptedSound();
    buzz(true);
    setDetail(null);
    setPhaseSafe("accepted");
    holdTimerRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, SUCCESS_HOLD_MS);
  }, [setPhaseSafe]);

  const finishRejected = useCallback(
    (value: string, message?: string) => {
      playScanRejectedSound();
      buzz(false);
      lastRejectedRef.current = {
        value,
        until: Date.now() + REJECT_HOLD_MS,
      };
      setDetail(message ?? fr.scanner.retry);
      setPhaseSafe("rejected");
      holdTimerRef.current = window.setTimeout(() => {
        setDetail(null);
        setPhaseSafe("scanning");
      }, REJECT_HOLD_MS);
    },
    [setPhaseSafe],
  );

  const handleRaw = useCallback(
    async (raw: string, source: "camera" | "manual") => {
      const value = raw.trim();
      if (!value) return;
      if (
        phaseRef.current === "processing" ||
        phaseRef.current === "accepted"
      ) {
        return;
      }
      if (source === "camera" && phaseRef.current !== "scanning") return;
      if (source === "camera") {
        const last = lastRejectedRef.current;
        if (last && last.value === value && Date.now() < last.until) return;
      }

      window.clearTimeout(holdTimerRef.current);
      setPhaseSafe("processing");
      setDetail(null);

      try {
        const result = (await onScanRef.current(value)) ?? undefined;
        if (scanAccepted(result)) {
          finishAccepted();
          return;
        }
        finishRejected(value, scanOutcomeMessage(result));
      } catch {
        finishRejected(value);
      }
    },
    [finishAccepted, finishRejected, setPhaseSafe],
  );

  useEffect(() => {
    unlockUiAudio();
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    let zxingStop: (() => void) | null = null;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as
          (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        if (caps?.torch) setTorchAvailable(true);

        setPhaseSafe("scanning");

        const Detector = (
          window as unknown as {
            BarcodeDetector?: new (opts: {
              formats: string[];
            }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;

        if (Detector) {
          const detector = new Detector({ formats: ["qr_code"] });
          const tick = async () => {
            if (stopped || !videoRef.current) return;
            if (phaseRef.current === "scanning") {
              try {
                const codes = await detector.detect(videoRef.current);
                const value = codes[0]?.rawValue;
                if (value) {
                  void handleRaw(value, "camera");
                }
              } catch {
                /* keep scanning */
              }
            }
            raf = requestAnimationFrame(() => {
              void tick();
            });
          };
          void tick();
          return;
        }

        const { BrowserMultiFormatReader } =
          await import("@zxing/browser").catch(() => ({
            BrowserMultiFormatReader: null,
          }));
        if (!BrowserMultiFormatReader) {
          setError(fr.scanner.unsupported);
          return;
        }
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoElement(
          video,
          (result) => {
            const text = result?.getText();
            if (text) void handleRaw(text, "camera");
          },
        );
        zxingStop = () => {
          controls.stop();
        };
      } catch {
        setError(fr.scanner.cameraDenied);
        setPhaseSafe("scanning");
      }
    }

    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      zxingStop?.();
      window.clearTimeout(holdTimerRef.current);
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [handleRaw, setPhaseSafe]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  }

  function onManualSubmit(event: FormEvent) {
    event.preventDefault();
    void handleRaw(manual, "manual");
  }

  const heading = title ?? fr.scanner.title;
  const subtitle = hint ?? fr.scanner.hint;
  const placeholder = manualPlaceholder ?? fr.scanner.manualPlaceholder;
  const statusText =
    phase === "starting"
      ? fr.scanner.starting
      : phase === "processing"
        ? fr.scanner.processing
        : phase === "accepted"
          ? fr.scanner.accepted
          : phase === "rejected"
            ? (detail ?? fr.scanner.rejected)
            : subtitle;

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-zinc-950 text-zinc-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <header className="flex items-center gap-3 px-4 py-3">
        <ScanLine className="size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-base font-semibold">
            {heading}
          </h2>
          <p className="truncate text-sm text-zinc-400">{subtitle}</p>
        </div>
        {torchAvailable ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-12 text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
            aria-pressed={torchOn}
            aria-label={torchOn ? fr.scanner.torchOff : fr.scanner.torchOn}
            onClick={() => {
              void toggleTorch();
            }}
          >
            {torchOn ? (
              <FlashlightOff className="size-5" aria-hidden />
            ) : (
              <Flashlight className="size-5" aria-hidden />
            )}
          </Button>
        ) : null}
        <Button
          ref={closeRef}
          type="button"
          variant="ghost"
          size="icon-lg"
          className="size-12 text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
          aria-label={fr.scanner.close}
          onClick={onClose}
        >
          <X className="size-5" aria-hidden />
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4">
        <div className="relative aspect-square w-full max-w-md overflow-hidden rounded-3xl bg-zinc-900">
          <video
            ref={videoRef}
            className="size-full object-cover"
            muted
            playsInline
            autoPlay
          />
          <div
            className="pointer-events-none absolute inset-[14%] rounded-2xl"
            aria-hidden
          >
            <span className="absolute top-0 left-0 size-8 rounded-tl-xl border-t-4 border-l-4 border-primary" />
            <span className="absolute top-0 right-0 size-8 rounded-tr-xl border-t-4 border-r-4 border-primary" />
            <span className="absolute bottom-0 left-0 size-8 rounded-bl-xl border-b-4 border-l-4 border-primary" />
            <span className="absolute right-0 bottom-0 size-8 rounded-br-xl border-r-4 border-b-4 border-primary" />
            {phase === "scanning" ? (
              <span className="absolute inset-x-3 top-0 h-0.5 bg-primary motion-safe:animate-[qr-scan-line_1.6s_ease-in-out_infinite_alternate]" />
            ) : null}
          </div>

          {phase === "starting" || phase === "processing" ? (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/55">
              <p className="rounded-full bg-zinc-950/80 px-4 py-2 text-sm font-medium">
                {phase === "starting"
                  ? fr.scanner.starting
                  : fr.scanner.processing}
              </p>
            </div>
          ) : null}

          {phase === "accepted" ? (
            <div
              className="bg-success/90 absolute inset-0 flex flex-col items-center justify-center gap-2"
              aria-hidden
            >
              <Check className="size-14" />
              <p className="text-xl font-semibold">{fr.scanner.accepted}</p>
            </div>
          ) : null}

          {phase === "rejected" ? (
            <div
              className="bg-destructive/90 absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center"
              aria-hidden
            >
              <X className="size-14" />
              <p className="text-xl font-semibold">{fr.scanner.rejected}</p>
              {detail ? (
                <p className="text-sm text-zinc-50/90">{detail}</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <p
          className={cn(
            "mt-4 min-h-10 max-w-md text-center text-sm",
            phase === "accepted" && "font-medium text-success",
            phase === "rejected" && "font-medium text-destructive",
            phase !== "accepted" && phase !== "rejected" && "text-zinc-300",
          )}
          aria-live="assertive"
        >
          {statusText}
        </p>
        {error ? (
          <p
            className="text-warning mt-1 max-w-md text-center text-sm"
            role="alert"
          >
            {error}
          </p>
        ) : null}
      </div>

      <form
        className="border-t border-zinc-800 bg-zinc-950 px-4 py-3"
        onSubmit={onManualSubmit}
      >
        <label
          htmlFor="qr-manual"
          className="mb-2 flex items-center gap-2 text-sm text-zinc-400"
        >
          <Keyboard className="size-4" aria-hidden />
          {fr.scanner.manualLabel}
        </label>
        <div className="flex gap-2">
          <Input
            id="qr-manual"
            className="h-12 flex-1 border-zinc-700 bg-zinc-900 font-mono tracking-wider text-zinc-50 placeholder:text-zinc-500"
            placeholder={placeholder}
            value={manual}
            autoCapitalize="characters"
            autoComplete="off"
            disabled={phase === "processing" || phase === "accepted"}
            onChange={(event) => setManual(event.target.value)}
          />
          <Button
            type="submit"
            className="h-12 min-w-24 px-4"
            disabled={
              phase === "processing" ||
              phase === "accepted" ||
              manual.trim().length === 0
            }
          >
            {fr.scanner.submit}
          </Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
