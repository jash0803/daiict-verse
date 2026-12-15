import './radio.css';
import { STATIONS, type Station } from '../audio/stations';

/** Minimal slice of the YouTube IFrame Player API we use. */
interface YTPlayer {
  loadPlaylist(ids: string[], index?: number): void;
  playVideo(): void;
  pauseVideo(): void;
  nextVideo(): void;
  setVolume(v: number): void;
  getPlayerState(): number;
  getPlaylistIndex(): number;
  getVideoData(): { title?: string };
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: object) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}
const ENDED = 0, PLAYING = 1, PAUSED = 2;
const KEY = 'daiict-verse:radio';

let apiPromise: Promise<void> | null = null;
/** Load the IFrame API only when the radio is first used, so it costs nothing until then. */
function loadApi(): Promise<void> {
  return (apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve();
    window.onYouTubeIframeAPIReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiPromise = null; reject(new Error('YouTube unavailable')); };
    document.head.appendChild(s);
  }));
}

const shuffle = <T,>(a: T[]) => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};
/** "Song | Artist | Label | 2017 …" → "Song · Artist" */
const tidy = (t: string) => t.split(/\s*[|]\s*/).filter(Boolean).slice(0, 2).join(' · ') || t;

/** Campus radio: a pill in the top bar that streams Gujarati stations via a small YouTube player. */
export class Radio {
  private root: HTMLElement;
  private host: HTMLElement;
  private panel: HTMLElement;
  private pill: HTMLButtonElement;
  private playBtn: HTMLButtonElement;
  private nowEl: HTMLElement;
  private player: YTPlayer | null = null;
  private creating: Promise<YTPlayer> | null = null;
  private station: Station;
  private volume: number;
  private playing = false;
  private errors = 0;

  constructor(parent: HTMLElement) {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as { station?: string; volume?: number };
    this.station = STATIONS.find((s) => s.id === saved.station) ?? STATIONS[0];
    this.volume = saved.volume ?? 70;

    this.root = document.createElement('div');
    this.root.className = 'radio';
    this.root.innerHTML = `
      <div class="radio-bar">
        <div class="radio-screen"><div class="radio-host"></div></div>
        <button class="radio-pill" type="button" aria-expanded="false" title="Campus radio (R to play/pause)">
          📻 <span class="radio-label">Radio</span> <kbd>R</kbd>
        </button>
      </div>
      <div class="radio-panel" hidden>
        <div class="radio-stations" role="radiogroup" aria-label="Station">
          ${STATIONS.map((s) => `<button type="button" role="radio" data-station="${s.id}"><b>${s.name}</b><small>${s.tagline}</small></button>`).join('')}
        </div>
        <div class="radio-now" aria-live="polite">Tap play to tune in</div>
        <div class="radio-controls">
          <button type="button" class="radio-play" aria-label="Play">▶</button>
          <button type="button" class="radio-next" aria-label="Next song">⏭</button>
          <input type="range" class="radio-vol" min="0" max="100" aria-label="Volume" />
        </div>
      </div>`;
    parent.appendChild(this.root);

    const q = <T extends HTMLElement>(s: string) => this.root.querySelector(s) as T;
    this.host = q('.radio-host');
    this.panel = q('.radio-panel');
    this.pill = q('.radio-pill');
    this.playBtn = q('.radio-play');
    this.nowEl = q('.radio-now');
    const vol = q<HTMLInputElement>('.radio-vol');
    vol.value = String(this.volume);

    // Blur after clicks so Space/Enter don't re-trigger buttons while walking around.
    const click = (el: HTMLElement, fn: () => unknown) => el.addEventListener('click', () => { fn(); el.blur(); });
    click(this.pill, () => this.setOpen(this.panel.hidden === true));
    click(this.playBtn, () => this.toggle());
    click(q('.radio-next'), () => this.next());
    this.root.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((b) =>
      click(b, () => this.tune(STATIONS.find((s) => s.id === b.dataset.station)!)),
    );
    vol.addEventListener('input', () => {
      this.volume = Number(vol.value);
      this.player?.setVolume(this.volume);
      this.save();
    });
    this.render();
  }

  setOpen(open: boolean) {
    this.panel.hidden = !open;
    this.root.classList.toggle('open', open);
    this.pill.setAttribute('aria-expanded', String(open));
  }

  /** Play/pause; the first call tunes into the saved station. */
  toggle() {
    if (!this.player) return void this.tune(this.station);
    if (this.playing) this.player.pauseVideo();
    else this.player.playVideo();
  }

  next() {
    if (this.player) this.player.nextVideo();
    else this.tune(this.station);
  }

  async tune(station: Station) {
    this.station = station;
    this.errors = 0;
    this.save();
    this.nowEl.textContent = `Tuning in to ${station.name}…`;
    this.render();
    try {
      const p = await this.ensurePlayer();
      p.loadPlaylist(shuffle(station.videos));
    } catch {
      this.nowEl.textContent = 'Radio needs an internet connection';
    }
  }

  private ensurePlayer(): Promise<YTPlayer> {
    if (this.player) return Promise.resolve(this.player);
    return (this.creating ??= loadApi().then(
      () => new Promise<YTPlayer>((resolve) => {
        const p = new window.YT!.Player(this.host, {
          width: '100%', height: '100%',
          playerVars: { controls: 0, playsinline: 1, rel: 0, disablekb: 1, iv_load_policy: 3, fs: 0 },
          events: {
            onReady: () => { p.setVolume(this.volume); this.player = p; this.root.classList.add('live'); resolve(p); },
            onStateChange: (e: { data: number }) => this.onState(e.data),
            onError: () => this.onError(),
          },
        });
      }),
    ));
  }

  private onState(state: number) {
    const p = this.player;
    if (!p) return;
    if (state === PLAYING) {
      this.playing = true;
      this.errors = 0;
      const title = p.getVideoData().title;
      if (title) this.nowEl.textContent = tidy(title);
    } else if (state === PAUSED) this.playing = false;
    else if (state === ENDED && p.getPlaylistIndex() >= this.station.videos.length - 1) {
      // End of the shuffled list: reshuffle so the station never stops.
      return void this.tune(this.station);
    }
    this.render();
  }

  /** Removed / non-embeddable video: skip it, unless the whole station is failing. */
  private onError() {
    const p = this.player;
    if (!p) return;
    if (++this.errors >= this.station.videos.length) {
      this.playing = false;
      this.nowEl.textContent = `${this.station.name} is off air right now`;
      return this.render();
    }
    if (p.getPlaylistIndex() >= this.station.videos.length - 1) this.tune(this.station);
    else p.nextVideo();
  }

  private render() {
    this.playBtn.textContent = this.playing ? '⏸' : '▶';
    this.playBtn.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
    this.root.classList.toggle('playing', this.playing);
    (this.root.querySelector('.radio-label') as HTMLElement).textContent = this.playing ? this.station.name : 'Radio';
    this.root.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((b) => {
      const on = b.dataset.station === this.station.id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
  }

  private save() {
    localStorage.setItem(KEY, JSON.stringify({ station: this.station.id, volume: this.volume }));
  }
}
