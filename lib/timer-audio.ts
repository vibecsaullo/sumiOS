export interface TimerTrack {
  id: string;
  name: string;
  description: string;
  notes: number[]; // Frequencies in Hz
  stepMs: number;
  wave: OscillatorType;
}

export const TIMER_TRACKS: TimerTrack[] = [
  {
    id: "zen-chime",
    name: "Sino Zen & Harmonia",
    description: "Toque suave e meditativo",
    notes: [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25],
    stepMs: 420,
    wave: "sine",
  },
  {
    id: "lofi-bell",
    name: "Lo-Fi Rhodes",
    description: "Acordes quentes estilo lo-fi",
    notes: [392.0, 493.88, 587.33, 739.99, 587.33, 493.88],
    stepMs: 380,
    wave: "triangle",
  },
  {
    id: "crystal-arp",
    name: "Arpejo Cristalino",
    description: "Notas ascendentes limpas",
    notes: [440.0, 554.37, 659.25, 880.0, 1108.73, 880.0],
    stepMs: 280,
    wave: "sine",
  },
  {
    id: "morning-breeze",
    name: "Brisa da Manhã",
    description: "Melodia leve em Dó maior",
    notes: [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 523.25],
    stepMs: 320,
    wave: "triangle",
  },
  {
    id: "digital-pulse",
    name: "Pulso Moderno",
    description: "Alerta rítmico focado",
    notes: [659.25, 659.25, 880.0, 659.25, 987.77, 880.0],
    stepMs: 240,
    wave: "sine",
  },
  {
    id: "deep-gong",
    name: "Gongo Profundo",
    description: "Ressonância grave e calma",
    notes: [261.63, 329.63, 392.0, 523.25],
    stepMs: 650,
    wave: "sine",
  },
];

class TimerAudioEngine {
  private ctx: AudioContext | null = null;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private stepIdx = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, durationSec: number, wave: OscillatorType, volume: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);

    const safeVol = Math.max(0.01, Math.min(1, volume)) * 0.25;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(safeVol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  public startLoop(trackId: string, volume = 0.7) {
    this.stop();
    const track = TIMER_TRACKS.find((t) => t.id === trackId) || TIMER_TRACKS[0];
    this.stepIdx = 0;

    const tick = () => {
      const freq = track.notes[this.stepIdx % track.notes.length];
      this.playTone(freq, (track.stepMs / 1000) * 1.4, track.wave, volume);
      this.stepIdx++;
    };

    tick();
    this.loopTimer = setInterval(tick, track.stepMs);
  }

  public previewTrack(trackId: string, volume = 0.7) {
    this.stop();
    const track = TIMER_TRACKS.find((t) => t.id === trackId) || TIMER_TRACKS[0];
    let count = 0;
    const maxNotes = Math.min(4, track.notes.length);

    const tick = () => {
      if (count >= maxNotes) {
        this.stop();
        return;
      }
      this.playTone(track.notes[count], (track.stepMs / 1000) * 1.3, track.wave, volume);
      count++;
    };

    tick();
    this.loopTimer = setInterval(tick, track.stepMs);
  }

  public stop() {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }
}

export const timerAudio = new TimerAudioEngine();
