import type * as THREE from 'three';
import './photo.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Current IST wall-clock parts, independent of the browser's time zone. */
function istParts() {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
}
const pad = (n: number) => String(n).padStart(2, '0');

/** P for photo: grabs the 3D view, stamps a caption, and offers it as a PNG download. */
export class PhotoMode {
  open = false;
  private root: HTMLDivElement;
  private img: HTMLImageElement;
  private link: HTMLAnchorElement;
  private flash: HTMLDivElement;
  private url: string | null = null;

  constructor(private onClose: () => void = () => {}) {
    this.flash = document.body.appendChild(document.createElement('div'));
    this.flash.className = 'photo-flash';
    this.root = document.body.appendChild(document.createElement('div'));
    this.root.id = 'photo';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Your photo');
    this.root.innerHTML = `
      <figure class="photo-card">
        <img alt="Snapshot of the campus" />
        <figcaption>
          <span class="photo-title"></span>
          <span class="photo-actions">
            <a class="photo-btn primary-btn" download>⬇ Download</a>
            <button type="button" class="photo-btn">Close <kbd>P</kbd></button>
          </span>
        </figcaption>
      </figure>`;
    this.img = this.root.querySelector('img')!;
    this.link = this.root.querySelector('a')!;
    this.root.querySelector('button')!.addEventListener('click', () => this.hide());
    this.root.addEventListener('click', (e) => { if (e.target === this.root) this.hide(); });
  }

  take(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, place: string) {
    // Render and read back in the same task, so the drawing buffer is still valid without preserveDrawingBuffer.
    renderer.render(scene, camera);
    dispatchEvent(new CustomEvent('verse:photo', { detail: { place } })); // PMMC photowalk steps listen (systems/clubs.ts)
    const src = renderer.domElement;
    const shot = document.createElement('canvas');
    shot.width = src.width;
    shot.height = src.height;
    const g = shot.getContext('2d')!;
    g.drawImage(src, 0, 0);

    const t = istParts();
    const when = `${t.d} ${MONTHS[t.mo]} ${t.y}, ${pad(t.h)}:${pad(t.mi)} IST`;
    const s = shot.height / 900; // scale the stamp with the image
    const x = 28 * s, y = shot.height - 28 * s;
    const grad = g.createLinearGradient(0, shot.height - 140 * s, 0, shot.height);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = grad;
    g.fillRect(0, shot.height - 140 * s, shot.width, 140 * s);
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 6 * s;
    g.font = `italic 600 ${Math.round(30 * s)}px Fraunces, serif`;
    g.fillText('DA-IICT Verse', x, y - 30 * s);
    g.font = `500 ${Math.round(18 * s)}px 'DM Sans', sans-serif`;
    g.fillText(`${place} · ${when}`, x, y);

    this.root.querySelector('.photo-title')!.textContent = `📸 ${place}`;
    this.img.src = shot.toDataURL('image/png');
    this.link.download = `daiict-verse-${t.y}${pad(t.mo + 1)}${pad(t.d)}-${pad(t.h)}${pad(t.mi)}.png`;
    this.link.removeAttribute('href');
    shot.toBlob((blob) => {
      if (!blob || !this.open) return;
      this.revoke();
      this.url = URL.createObjectURL(blob);
      this.link.href = this.url;
    }, 'image/png');

    this.flash.classList.remove('on');
    void this.flash.offsetWidth; // restart the animation
    this.flash.classList.add('on');
    this.root.hidden = false;
    this.open = true;
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.root.hidden = true;
    this.revoke();
    this.onClose();
  }

  private revoke() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
}
