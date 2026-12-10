// Real CC0 studio tabletop audio engine (Web Audio API buffer cache, 0ms latency, iOS Safari safe)

type SoundKey =
  | 'dice1'
  | 'dice2'
  | 'dice3'
  | 'wood1'
  | 'wood2'
  | 'card1'
  | 'card2'
  | 'trade'
  | 'robber'
  | 'click'
  | 'turn'
  | 'win';

const SOUND_KEYS: SoundKey[] = [
  'dice1',
  'dice2',
  'dice3',
  'wood1',
  'wood2',
  'card1',
  'card2',
  'trade',
  'robber',
  'click',
  'turn',
  'win',
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private loading = new Map<SoundKey, Promise<AudioBuffer | null>>();
  private preloaded = false;
  private muted: boolean;

  constructor() {
    this.muted = typeof window !== 'undefined' && localStorage.getItem('catan_muted') === '1';
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (typeof window !== 'undefined') {
      localStorage.setItem('catan_muted', this.muted ? '1' : '0');
    }
    return this.muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.preloaded) {
      this.preloaded = true;
      for (const k of SOUND_KEYS) {
        void this.loadBuffer(k);
      }
    }
    return this.ctx;
  }

  private loadBuffer(key: SoundKey): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(key);
    if (existing) return Promise.resolve(existing);
    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);

    const p = fetch(`/sounds/${key}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        if (decoded) this.buffers.set(key, decoded);
        return decoded;
      })
      .catch(() => null);

    this.loading.set(key, p);
    return p;
  }

  private playSample(key: SoundKey, volume = 0.75, pitchJitter = 0.05): void {
    const ctx = this.getCtx();
    if (!ctx) return;

    const playNow = (buf: AudioBuffer | null) => {
      if (!buf || !this.ctx || this.muted) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);
    };

    const cached = this.buffers.get(key);
    if (cached) {
      playNow(cached);
    } else {
      void this.loadBuffer(key).then(playNow);
    }
  }

  playWoodPlace(): void {
    const key: SoundKey = Math.random() < 0.5 ? 'wood1' : 'wood2';
    this.playSample(key, 0.8, 0.06);
  }

  playDiceRoll(): void {
    const pool: SoundKey[] = ['dice1', 'dice2', 'dice3'];
    const key = pool[Math.floor(Math.random() * pool.length)];
    this.playSample(key, 0.85, 0.04);
  }

  playCardDeal(): void {
    const key: SoundKey = Math.random() < 0.5 ? 'card1' : 'card2';
    this.playSample(key, 0.55, 0.06);
  }

  playTrade(): void {
    this.playSample('trade', 0.75, 0.03);
  }

  playRobber(): void {
    this.playSample('robber', 0.85, 0.04);
  }

  playTurnStart(): void {
    this.playSample('turn', 0.55, 0.02);
  }

  playReaction(): void {
    this.playSample('click', 0.65, 0.06);
  }

  playWin(): void {
    this.playSample('win', 0.85, 0);
  }
}

export const sound = new SoundEngine();
