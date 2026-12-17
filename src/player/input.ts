/** Keyboard + mouse-drag look + touch (left joystick, right drag look). */
export class Input {
  keys = new Set<string>();
  lookDX = 0;
  lookDY = 0;
  zoom = 0;
  joy = { x: 0, y: 0, active: false };
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private pressed = new Set<string>();
  private joyId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private lookId: number | null = null;

  constructor(private el: HTMLElement, private stick: HTMLElement, private knob: HTMLElement) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Tab') e.preventDefault(); // Tab is the info-card key, not focus navigation
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerType === 'touch') return;
      this.lookDX += e.clientX - this.lastX; this.lookDY += e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
    });
    el.addEventListener('pointerup', () => (this.dragging = false));
    el.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });

    el.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < innerWidth * 0.45 && this.joyId === null) {
          this.joyId = t.identifier; this.joyOrigin = { x: t.clientX, y: t.clientY };
          this.stick.style.left = t.clientX - 55 + 'px'; this.stick.style.top = t.clientY - 55 + 'px';
          this.stick.hidden = false; this.joy.active = true;
        } else if (this.lookId === null) {
          this.lookId = t.identifier; this.lastX = t.clientX; this.lastY = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyId) {
          let dx = t.clientX - this.joyOrigin.x, dy = t.clientY - this.joyOrigin.y;
          const d = Math.hypot(dx, dy), max = 45;
          if (d > max) { dx *= max / d; dy *= max / d; }
          this.joy.x = dx / max; this.joy.y = dy / max;
          this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        } else if (t.identifier === this.lookId) {
          this.lookDX += (t.clientX - this.lastX) * 1.4; this.lookDY += (t.clientY - this.lastY) * 1.4;
          this.lastX = t.clientX; this.lastY = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyId) {
          this.joyId = null; this.joy = { x: 0, y: 0, active: false };
          this.stick.hidden = true; this.knob.style.transform = '';
        } else if (t.identifier === this.lookId) this.lookId = null;
      }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  /** Movement axes: x = strafe right, y = forward. */
  axes() {
    let x = 0, y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.joy.active) { x += this.joy.x; y -= this.joy.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  /** True once per key press. */
  tapped(code: string) {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }

  consumeLook() {
    const d = { x: this.lookDX, y: this.lookDY, zoom: this.zoom };
    this.lookDX = this.lookDY = this.zoom = 0;
    return d;
  }
}
