// The noises of ui/common/RangePanel.kt (RangeSounds). Synthesised rather than shipped: a few
// tones need no asset and no licence. Android's ToneGenerator presets are approximated with
// short oscillator envelopes of the same length.

type Note = { freq: number; ms: number; type?: OscillatorType; gap?: number };

export class RangeSounds {
  private context: AudioContext | null = null;

  private ctx(): AudioContext | null {
    if (this.context) return this.context;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      this.context = Ctor ? new Ctor() : null;
    } catch {
      this.context = null;
    }
    return this.context;
  }

  hit(): void {
    this.play([{ freq: 1320, ms: 90 }]);
  }

  miss(): void {
    this.play([{ freq: 400, ms: 35, type: "square" }, { freq: 300, ms: 35, type: "square", gap: 0 }]);
  }

  wrong(): void {
    this.play([{ freq: 880, ms: 70, type: "square" }, { freq: 660, ms: 70, type: "square", gap: 20 }, { freq: 880, ms: 60, type: "square", gap: 20 }]);
  }

  /** The one a card plays when it is pressed. */
  note(): void {
    this.play([{ freq: 1480, ms: 90, type: "sine" }]);
  }

  private play(notes: Note[]): void {
    const ctx = this.ctx();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") void ctx.resume();
      let at = ctx.currentTime;
      for (const note of notes) {
        at += (note.gap ?? 0) / 1000;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = note.type ?? "sine";
        osc.frequency.value = note.freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.18, at + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + note.ms / 1000);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + note.ms / 1000 + 0.02);
        at += note.ms / 1000;
      }
    } catch {
      // No sound is fine.
    }
  }

  release(): void {
    try {
      void this.context?.close();
    } catch {
      // Already closed.
    }
    this.context = null;
  }
}
