"use client";

import { useEffect, useRef, useState } from "react";
import { fr } from "@/i18n/fr";

type Props = {
  onScan: (value: string) => void;
  onClose: () => void;
};

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
};

export function QrScanner({ onScan, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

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
            try {
              const codes = await detector.detect(videoRef.current);
              const value = codes[0]?.rawValue;
              if (value) {
                onScan(value);
                return;
              }
            } catch {
              /* keep scanning */
            }
            raf = requestAnimationFrame(() => {
              void tick();
            });
          };
          void tick();
          return;
        }

        // Fallback: zxing dynamic import
        const { BrowserMultiFormatReader } =
          await import("@zxing/browser").catch(() => ({
            BrowserMultiFormatReader: null,
          }));
        if (!BrowserMultiFormatReader) {
          setError("Scanner non supporté — saisie manuelle.");
          return;
        }
        const reader = new BrowserMultiFormatReader();
        const result = await reader.decodeOnceFromVideoDevice(undefined, video);
        if (!stopped && result.getText()) {
          onScan(result.getText());
        }
      } catch {
        setError("Caméra indisponible — saisie manuelle.");
      }
    }

    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onScan]);

  return (
    <div className="bg-background/95 fixed inset-0 z-50 flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{fr.customers.scanQr}</h2>
        <button type="button" className="text-sm underline" onClick={onClose}>
          {fr.common.cancel}
        </button>
      </div>
      <video
        ref={videoRef}
        className="bg-muted aspect-square w-full max-w-md self-center rounded-lg object-cover"
        muted
        playsInline
      />
      {error && <p className="text-destructive text-sm">{error}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) onScan(manual.trim());
        }}
      >
        <input
          className="border-input flex-1 rounded-md border px-3 py-2 text-sm"
          placeholder="Code ou jeton du bon"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
        <button
          type="submit"
          className="bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm"
        >
          OK
        </button>
      </form>
    </div>
  );
}
