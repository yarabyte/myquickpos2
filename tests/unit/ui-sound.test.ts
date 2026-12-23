import { afterEach, describe, expect, it, vi } from "vitest";

describe("playOrderSentSound", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("ne lève pas sans AudioContext", async () => {
    vi.stubGlobal("window", {
      AudioContext: undefined,
      webkitAudioContext: undefined,
    });
    const { playOrderSentSound } = await import("@/lib/ui-sound");
    expect(() => playOrderSentSound()).not.toThrow();
  });

  it("programme deux notes sur un AudioContext mocké", async () => {
    const stop = vi.fn();
    const start = vi.fn();
    const connect = vi.fn();
    const setValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();

    const osc = {
      type: "sine",
      frequency: { setValueAtTime },
      connect,
      start,
      stop,
    };
    const gainNode = {
      gain: { setValueAtTime, exponentialRampToValueAtTime },
      connect,
    };

    const resume = vi.fn().mockResolvedValue(undefined);
    const createOscillator = vi.fn(() => osc);
    const createGain = vi.fn(() => gainNode);

    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = resume;
      createOscillator = createOscillator;
      createGain = createGain;
    }

    vi.stubGlobal("window", {
      AudioContext: FakeAudioContext,
      webkitAudioContext: undefined,
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);

    const { playOrderSentSound } = await import("@/lib/ui-sound");
    playOrderSentSound();

    await vi.waitFor(() => {
      expect(createOscillator).toHaveBeenCalledTimes(2);
    });
    expect(createGain).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledTimes(2);
  });
});

describe("playBillRequestedSound", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("programme trois notes urgentes", async () => {
    const stop = vi.fn();
    const start = vi.fn();
    const connect = vi.fn();
    const setValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();

    const osc = {
      type: "sine",
      frequency: { setValueAtTime },
      connect,
      start,
      stop,
    };
    const gainNode = {
      gain: { setValueAtTime, exponentialRampToValueAtTime },
      connect,
    };

    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createOscillator = vi.fn(() => osc);
      createGain = vi.fn(() => gainNode);
    }

    vi.stubGlobal("window", {
      AudioContext: FakeAudioContext,
      webkitAudioContext: undefined,
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);

    const { playBillRequestedSound } = await import("@/lib/ui-sound");
    playBillRequestedSound();

    await vi.waitFor(() => {
      expect(osc.start).toHaveBeenCalledTimes(3);
    });
  });
});

describe("playScanAcceptedSound", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("programme un bip court d’acceptation", async () => {
    const stop = vi.fn();
    const start = vi.fn();
    const connect = vi.fn();
    const setValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();

    const osc = {
      type: "sine",
      frequency: { setValueAtTime },
      connect,
      start,
      stop,
    };
    const gainNode = {
      gain: { setValueAtTime, exponentialRampToValueAtTime },
      connect,
    };

    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createOscillator = vi.fn(() => osc);
      createGain = vi.fn(() => gainNode);
    }

    vi.stubGlobal("window", {
      AudioContext: FakeAudioContext,
      webkitAudioContext: undefined,
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);

    const { playScanAcceptedSound } = await import("@/lib/ui-sound");
    playScanAcceptedSound();

    await vi.waitFor(() => {
      expect(start).toHaveBeenCalledTimes(1);
    });
    expect(setValueAtTime).toHaveBeenCalledWith(1480, 0);
  });
});

describe("playScanRejectedSound", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("programme deux bips graves de refus", async () => {
    const start = vi.fn();
    const setValueAtTime = vi.fn();
    const osc = {
      type: "sine",
      frequency: { setValueAtTime },
      connect: vi.fn(),
      start,
      stop: vi.fn(),
    };
    const gainNode = {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };

    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createOscillator = vi.fn(() => osc);
      createGain = vi.fn(() => gainNode);
    }

    vi.stubGlobal("window", {
      AudioContext: FakeAudioContext,
      webkitAudioContext: undefined,
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);

    const { playScanRejectedSound } = await import("@/lib/ui-sound");
    playScanRejectedSound();

    await vi.waitFor(() => {
      expect(start).toHaveBeenCalledTimes(2);
    });
    expect(setValueAtTime).toHaveBeenCalledWith(280, 0);
    expect(setValueAtTime).toHaveBeenCalledWith(220, 0.14);
  });
});
