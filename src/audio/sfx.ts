/**
 * Campus sound engine: every sound is synthesised live with the Web Audio API, so no audio files are
 * downloaded (see public/audio/SOURCES.md). Lazy-loaded by ambience.ts on the first tap or key press,
 * because browsers only allow audio after a user gesture.
 *
 * Graph: one-shots → fx ─┐
 *        loops/birds → amb (ducked under the radio) ─┼→ master (volume, mute) → compressor → speakers
 */

export type Surface = 'path' | 'road' | 'grass' | 'gravel' | 'wet';
/** Target loudness 0..1 per ambient layer. */
export interface Layers { crickets: number; chatter: number; rain: number; wind: number }

type AC = typeof AudioContext;

export class Sfx {
  readonly ctx: AudioContext;
  private master: GainNode;
  private amb: GainNode;
  private fx: GainNode;
  private white: AudioBuffer;
  private layer: Record<keyof Layers, GainNode>;
  private chatterBands: BiquadFilterNode[] = [];
  private chatterAmps: GainNode[] = [];
  private chatterNext = 0;

  constructor() {
    const C: AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: AC }).webkitAudioContext;
    const ctx = this.ctx = new C({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.amb = this.gain(1, this.master);
    this.fx = this.gain(1, this.master);

    // 2 s of white noise feeds every noisy sound.
    this.white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.white.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.layer = {
      crickets: this.gain(0, this.amb),
      chatter: this.gain(0, this.amb),
      rain: this.gain(0, this.amb),
      wind: this.gain(0, this.amb),
    };
    this.buildCrickets();
    this.buildChatter();
    this.buildRain();
    this.buildWind();
  }

  // ------------------------------------------------------------------ controls
  setVolume(v: number) { this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  /** 0..1 multiplier for the ambient bus (radio ducking, welcome screen hush). */
  setAmbience(v: number) { this.amb.gain.setTargetAtTime(v, this.ctx.currentTime, 0.4); }
  setLayers(l: Layers) {
    const t = this.ctx.currentTime;
    for (const k of Object.keys(l) as (keyof Layers)[]) this.layer[k].gain.setTargetAtTime(l[k], t, 0.8);
  }
  /** Call every frame while audible: drives the cheap chatter "speech" modulation. */
  tick(chatterOn: boolean) {
    const t = this.ctx.currentTime;
    if (!chatterOn || t < this.chatterNext) return;
    this.chatterNext = t + 0.09;
    // Each "voice" hops between vowel formants and pauses now and then, like a crowded canteen.
    for (let i = 0; i < this.chatterBands.length; i++) {
      if (Math.random() < 0.45) this.chatterBands[i].frequency.setTargetAtTime(350 + Math.random() * 1500, t, 0.03);
      this.chatterAmps[i].gain.setTargetAtTime(Math.random() < 0.25 ? 0.05 : 0.6 + Math.random() * 0.6, t, 0.04);
    }
    if (Math.random() < 0.04) this.clink();
  }

  // ------------------------------------------------------------------ helpers
  private gain(v: number, to: AudioNode | AudioParam) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (to instanceof AudioParam) g.connect(to); else g.connect(to);
    return g;
  }
  private noise(loop = false, offset = Math.random() * 1.5) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.white;
    s.loop = loop;
    if (loop) s.start(0, offset);
    return s;
  }
  private filter(type: BiquadFilterType, freq: number, q = 1) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  /** Attack/decay envelope on a fresh gain node. */
  private env(to: AudioNode, at: number, peak: number, attack: number, decay: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(to);
    return g;
  }
  private pan(to: AudioNode, p: number): AudioNode {
    if (!this.ctx.createStereoPanner) return to;
    const n = this.ctx.createStereoPanner();
    n.pan.value = p;
    n.connect(to);
    return n;
  }
  private burst(to: AudioNode, at: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number, attack = 0.004) {
    const src = this.noise();
    const out = this.env(to, at, peak, attack, dur);
    src.connect(this.filter(type, freq, q)).connect(out);
    src.start(at, Math.random() * 1.5);
    src.stop(at + attack + dur + 0.05);
  }
  private tone(to: AudioNode, at: number, type: OscillatorType, freq: number, peak: number, attack: number, decay: number) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.connect(this.env(to, at, peak, attack, decay));
    o.start(at);
    o.stop(at + attack + decay + 0.05);
    return o;
  }

  // ------------------------------------------------------------------ loops
  private buildCrickets() {
    // Two crickets: a 4–5 kHz carrier gated by a fast pulse (the chirp) and a slow one (chirp groups).
    for (const [freq, pulse, group, p] of [[4400, 29, 1.7, -0.5], [4750, 33, 2.3, 0.6]]) {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      o.frequency.value = freq;
      const a = ctx.createGain(); a.gain.value = 0.5;
      const fast = ctx.createOscillator(); fast.type = 'square'; fast.frequency.value = pulse;
      const fastAmt = ctx.createGain(); fastAmt.gain.value = 0.5;
      fast.connect(fastAmt).connect(a.gain);
      const b = ctx.createGain(); b.gain.value = 0;
      const slow = ctx.createOscillator(); slow.type = 'square'; slow.frequency.value = group;
      const slowAmt = ctx.createGain(); slowAmt.gain.value = 0.09;
      slow.connect(slowAmt).connect(b.gain);
      const bias = ctx.createConstantSource(); bias.offset.value = 0.09;
      bias.connect(b.gain);
      o.connect(a).connect(b).connect(this.pan(this.layer.crickets, p));
      for (const n of [o, fast, slow, bias]) n.start();
    }
  }

  private buildChatter() {
    // Four "voices" of band-passed noise; tick() moves their formants around so it reads as talk.
    const body = this.filter('lowpass', 2200);
    body.connect(this.layer.chatter);
    for (let i = 0; i < 4; i++) {
      const src = this.noise(true);
      const band = this.filter('bandpass', 600 + i * 300, 7);
      const amp = this.ctx.createGain(); amp.gain.value = 0;
      src.connect(band).connect(amp).connect(this.pan(body, (i / 3) * 1.2 - 0.6));
      this.chatterBands.push(band);
      this.chatterAmps.push(amp);
    }
    const murmur = this.noise(true);
    murmur.connect(this.filter('bandpass', 450, 1.2)).connect(this.gain(0.25, this.layer.chatter));
  }

  private buildRain() {
    const src = this.noise(true);
    const hp = this.filter('highpass', 500);
    const lp = this.filter('lowpass', 5000);
    src.connect(hp).connect(lp).connect(this.gain(0.5, this.layer.rain));
    const drops = this.noise(true);
    drops.connect(this.filter('bandpass', 2600, 2)).connect(this.gain(0.35, this.layer.rain));
  }

  private buildWind() {
    // Soft daytime air through the neem trees; a slow LFO sweeps the band.
    const src = this.noise(true);
    const band = this.filter('bandpass', 400, 0.8);
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.07;
    const amt = this.gain(180, band.frequency);
    lfo.connect(amt);
    lfo.start();
    src.connect(band).connect(this.gain(0.35, this.layer.wind));
  }

  // ------------------------------------------------------------------ one-shots
  /** One footstep. `loud` 0..1 (running is louder). */
  step(surface: Surface, loud: number) {
    const t = this.ctx.currentTime + 0.005, v = 0.12 + loud * 0.1;
    const out = this.pan(this.fx, (Math.random() - 0.5) * 0.2);
    switch (surface) {
      case 'path': // concrete pavers: short, crisp heel click
        this.burst(out, t, 0.05, 'bandpass', 2200 + Math.random() * 600, 1.5, v * 1.2);
        this.burst(out, t, 0.03, 'lowpass', 300, 1, v * 0.8, 0.002);
        break;
      case 'road': // asphalt: duller scuff
        this.burst(out, t, 0.07, 'bandpass', 900 + Math.random() * 300, 1.2, v * 1.1);
        break;
      case 'grass': // soft swish
        this.burst(out, t, 0.13, 'highpass', 2500 + Math.random() * 1500, 0.7, v * 0.55, 0.02);
        this.burst(out, t, 0.05, 'lowpass', 220, 1, v * 0.5, 0.01);
        break;
      case 'gravel': // a few tiny crunches
        for (let i = 0; i < 5; i++) this.burst(out, t + i * 0.012 + Math.random() * 0.01, 0.025, 'bandpass', 2800 + Math.random() * 2500, 3, v * 0.8, 0.001);
        break;
      case 'wet': // slap and splash
        this.burst(out, t, 0.05, 'bandpass', 1400, 1, v);
        this.burst(out, t + 0.02, 0.18, 'bandpass', 3200 + Math.random() * 800, 2, v * 0.7, 0.01);
        break;
    }
  }

  /** The classic Indian cycle "tring-tring": two bright inharmonic strikes. */
  cycleBell() {
    const t = this.ctx.currentTime + 0.01;
    for (const dt of [0, 0.16]) for (const [f, a] of [[2350, 0.22], [3510, 0.12], [5880, 0.06]]) {
      const o = this.tone(this.fx, t + dt, 'sine', f, a, 0.002, 0.6);
      o.frequency.setValueAtTime(f * 1.003, t + dt); // tiny shimmer
    }
  }

  /** Scooter "peep peep". */
  horn() {
    const t = this.ctx.currentTime + 0.01;
    const lp = this.filter('lowpass', 1800);
    lp.connect(this.fx);
    for (const dt of [0, 0.22]) for (const f of [420, 520]) this.tone(lp, t + dt, 'square', f, 0.07, 0.01, 0.16);
  }

  /** Electric class bell: a hammer at ~20 Hz on a metal gong for `secs`, at distance-scaled `vol`. */
  classBell(vol: number, secs = 2.6) {
    const ctx = this.ctx, t = ctx.currentTime + 0.02;
    const out = this.gain(0, this.fx);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(vol * 0.35, t + 0.03);
    out.gain.setValueAtTime(vol * 0.35, t + secs);
    out.gain.exponentialRampToValueAtTime(0.0001, t + secs + 0.8);
    const hammer = ctx.createGain(); hammer.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 21;
    const lfoAmt = this.gain(0.5, hammer.gain);
    lfo.connect(lfoAmt);
    // Distance dulls the bell: far away loses the top partials.
    const lp = this.filter('lowpass', 1500 + vol * 5000);
    hammer.connect(lp).connect(out);
    const parts = [[1150, 0.5], [2730, 0.3], [4120, 0.15]].map(([f, a]) => {
      const o = ctx.createOscillator(); o.frequency.value = f;
      o.connect(this.gain(a, hammer));
      return o;
    });
    for (const n of [lfo, ...parts]) { n.start(t); n.stop(t + secs + 1); }
  }

  /** A bulbul/sparrow-ish phrase of quick chirps. */
  birdChirp(vol: number) {
    const t0 = this.ctx.currentTime + 0.02;
    const out = this.pan(this.amb, Math.random() * 1.6 - 0.8);
    const base = 2600 + Math.random() * 1800, notes = 2 + Math.floor(Math.random() * 5), gap = 0.07 + Math.random() * 0.08;
    for (let i = 0; i < notes; i++) {
      const t = t0 + i * gap;
      const o = this.tone(out, t, 'sine', base, vol * 0.08, 0.005, 0.06);
      const up = Math.random() < 0.5;
      o.frequency.setValueAtTime(base * (up ? 0.8 : 1.25), t);
      o.frequency.exponentialRampToValueAtTime(base * (up ? 1.3 : 0.85), t + 0.05);
    }
  }

  /** The koel's rising "ku-OO", heard all over Gujarat in the mornings. */
  koel(vol: number) {
    const t0 = this.ctx.currentTime + 0.02, rise = 1 + Math.random() * 0.15;
    const out = this.pan(this.amb, Math.random() * 1.4 - 0.7);
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.75, f = 700 * Math.pow(1.12 * rise, i);
      const o = this.tone(out, t, 'sine', f, vol * 0.1, 0.03, 0.35);
      o.frequency.setValueAtTime(f * 0.8, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.25);
    }
  }

  /** Peacock: a loud, nasal "may-AWW", two or three times. Very much the DA-IICT soundtrack. */
  peacock(vol: number) {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02, reps = 2 + Math.floor(Math.random() * 2);
    const out = this.pan(this.amb, Math.random() * 1.6 - 0.8);
    const nasal = this.filter('bandpass', 1300, 3);
    nasal.connect(out);
    const body = this.filter('lowpass', 2600);
    body.connect(out);
    for (let i = 0; i < reps; i++) {
      const t = t0 + i * 0.85;
      for (const [type, dest, amp] of [['sawtooth', nasal, 0.22], ['triangle', body, 0.08]] as const) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(520, t);
        o.frequency.exponentialRampToValueAtTime(1050, t + 0.12);
        o.frequency.setValueAtTime(1050, t + 0.32);
        o.frequency.exponentialRampToValueAtTime(780, t + 0.55);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol * amp, t + 0.05);
        g.gain.setValueAtTime(vol * amp, t + 0.4);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 0.65);
      }
    }
  }

  /** Steel plate / glass clink from the canteen counter. */
  private clink() {
    const t = this.ctx.currentTime + 0.01, f = 3000 + Math.random() * 2500;
    this.tone(this.pan(this.layer.chatter, Math.random() - 0.5), t, 'sine', f, 0.12, 0.002, 0.18);
  }

  /** Low rolling rumble; weather.ts fires `verse:thunder` just after the lightning flash. */
  thunder(vol: number) {
    const t = this.ctx.currentTime + 0.02;
    this.burst(this.amb, t, 2.8, 'lowpass', 160, 0.7, vol * 0.9, 0.15);
    this.burst(this.amb, t + 0.1, 0.6, 'lowpass', 500, 0.7, vol * 0.4, 0.02);
  }
}
