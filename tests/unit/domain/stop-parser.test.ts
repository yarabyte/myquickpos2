import { describe, expect, it } from "vitest";
import { isStopMessage } from "@/server/domain/stop-parser";

describe("parsing STOP WhatsApp", () => {
  it.each(["STOP", "stop", " Arrêt ", "ARRET", "unsubscribe", "STOP ALL"])(
    "reconnaît %s",
    (body) => {
      expect(isStopMessage(body)).toBe(true);
    },
  );

  it.each(["bonjour", "stop please", "ne plus m'écrire", ""])(
    "ignore %s",
    (body) => {
      expect(isStopMessage(body)).toBe(false);
    },
  );
});
