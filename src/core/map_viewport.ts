import { clamp } from "./map_geometry";

// --- Zoom & pan tuning -------------------------------------------------------
/** The most zoomed-out scale (below the initial fit). Exported: the halo "too
 *  small to click" threshold is measured at this floor (see map_renderer). */
export const MIN_SCALE = 0.5; // below the initial fit, to pull edge regions clear of UI
const MAX_SCALE = 12;
const ZOOM_WHEEL_BASE = 1.0017; // per wheel-delta unit; <1 notch ≈ smooth step
const ZOOM_BUTTON_FACTOR = 1.5; // +/- buttons multiply/divide the scale by this
const PAN_STEP = 80; // arrow-button nudge, in viewBox units
const PAN_SLACK = 0.9; // how far past the frame you may pan (fraction of viewBox)
const DRAG_THRESHOLD_PX = 4; // movement beyond this counts as a pan, not a click
const TOUCH_DRAG_THRESHOLD_PX = 10; // a fingertip wobbles more than a mouse does
/** How far out (client px) a tap that landed on nothing looks for a region. */
const TOUCH_SLOP_RINGS = [8, 14, 20];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Owns the map's pan/zoom: the transform state (screen = scale * content +
 * translate), the wheel/drag/pinch gestures, and the click-vs-drag
 * disambiguation that turns a non-drag press into a pick. The MapRenderer supplies the <svg> for
 * input, the element to transform (per render), and two callbacks: `onChange`
 * (re-place frame-pinned labels, counter-scaled markers, halos) and `onPick`
 * (a region was clicked).
 */
export class MapViewport {
  /** The viewport <g> whose transform pans/zooms; set fresh each render. */
  private element: SVGGElement | null = null;

  private _scale = 1;
  private _tx = 0;
  private _ty = 0;

  // Drag bookkeeping, to tell a pan gesture apart from a click.
  private dragging = false;
  private dragMoved = false;
  /** id under the pointer at press time; picked on release if it wasn't a drag. */
  private pickCandidate: string | null = null;
  private lastView: [number, number] = [0, 0];
  private downClient: [number, number] = [0, 0];
  /** Movement (client px) past which the current press is a pan, not a pick. */
  private dragThreshold = DRAG_THRESHOLD_PX;

  /** Every pointer now down on the map (client px): one pans, two pinch. */
  private readonly pointers = new Map<number, [number, number]>();
  /** The last pinch reading: finger spread (client px) and midpoint (viewBox). */
  private pinchSpread = 0;
  private pinchMid: [number, number] = [0, 0];

  /**
   * The resting ("fully framed") transform that reset() returns to. The
   * identity, unless the frame has been squeezed on screen (see setVisible).
   */
  private home = { scale: 1, tx: 0, ty: 0 };
  /** The part of the frame on screen (viewBox units); null while that's all of it. */
  private visible: Box | null = null;
  /** The box the framed land occupies; the whole frame until setContent says. */
  private content: Box;
  /** Centre of the on-screen part of the frame; the +/- buttons zoom about it. */
  private centre: [number, number];

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly width: number,
    private readonly height: number,
    private readonly onChange: () => void,
    private readonly onPick: (id: string) => void
  ) {
    this.centre = [width / 2, height / 2];
    this.content = { x: 0, y: 0, w: width, h: height };
    this.attach();
  }

  get scale(): number {
    return this._scale;
  }
  get tx(): number {
    return this._tx;
  }
  get ty(): number {
    return this._ty;
  }

  /** Adopts the (new) viewport element and applies the current transform to it. */
  setElement(element: SVGGElement | null): void {
    this.element = element;
    this.apply();
  }

  /** Restores the resting (fully framed) view. */
  reset(): void {
    this._scale = this.home.scale;
    this._tx = this.home.tx;
    this._ty = this.home.ty;
    this.apply();
  }

  /**
   * Tells the viewport which part of the frame is actually on screen (viewBox
   * units) — less than all of it once a phone's keyboard opens or the phone is
   * turned. The resting view then centres the land in that part, shrinking it
   * only if it must; a map still at rest follows, one the player has moved is
   * left alone.
   */
  setVisible(x: number, y: number, w: number, h: number): void {
    this.visible = w >= this.width && h >= this.height ? null : { x, y, w, h };
    this.rehome();
  }

  /** Tells the viewport the box the freshly rendered land occupies in the frame. */
  setContent(x: number, y: number, w: number, h: number): void {
    this.content = { x, y, w, h };
    this.rehome();
  }

  /** Works out the resting view afresh, and moves a map at rest onto it. */
  private rehome(): void {
    const atRest =
      this._scale === this.home.scale && this._tx === this.home.tx && this._ty === this.home.ty;
    const seen = this.visible;
    if (!seen) {
      this.home = { scale: 1, tx: 0, ty: 0 };
      this.centre = [this.width / 2, this.height / 2];
    } else {
      const land = this.content;
      const scale = Math.min(1, seen.w / land.w, seen.h / land.h);
      this.centre = [seen.x + seen.w / 2, seen.y + seen.h / 2];
      this.home = {
        scale,
        tx: this.centre[0] - scale * (land.x + land.w / 2),
        ty: this.centre[1] - scale * (land.y + land.h / 2),
      };
    }
    if (atRest) this.reset();
  }

  /** Nudges the pan by a fraction (±1) of the arrow-button step, each axis. */
  nudge(dx: number, dy: number): void {
    this.panBy(dx * PAN_STEP, dy * PAN_STEP);
  }

  /** Zooms a step in/out about the frame centre (the +/- buttons). */
  zoomInStep(): void {
    this.zoomAround(ZOOM_BUTTON_FACTOR, this.centre[0], this.centre[1]);
  }
  zoomOutStep(): void {
    this.zoomAround(1 / ZOOM_BUTTON_FACTOR, this.centre[0], this.centre[1]);
  }

  private apply(): void {
    this.element?.setAttribute(
      "transform",
      `translate(${this._tx} ${this._ty}) scale(${this._scale})`
    );
    this.onChange();
  }

  /** Zooms by `factor`, keeping the viewBox point (sx, sy) fixed under it. */
  private zoomAround(factor: number, sx: number, sy: number): void {
    const next = clamp(this._scale * factor, MIN_SCALE * this.home.scale, MAX_SCALE);
    const ratio = next / this._scale;
    if (ratio === 1) return;
    this._tx = sx - (sx - this._tx) * ratio;
    this._ty = sy - (sy - this._ty) * ratio;
    this._scale = next;
    this.clampPan();
    this.apply();
  }

  private panBy(dx: number, dy: number): void {
    this._tx += dx;
    this._ty += dy;
    this.clampPan();
    this.apply();
  }

  /**
   * Bounds panning generously: you can push the map almost a full frame past
   * the edges (so a region hidden behind a HUD/prompt can be dragged into the
   * open), but never lose it entirely. Works at scale 1 too.
   */
  private clampPan(): void {
    const slackX = this.width * PAN_SLACK;
    const slackY = this.height * PAN_SLACK;
    this._tx = clamp(this._tx, this.width * (1 - this._scale) - slackX, slackX);
    this._ty = clamp(this._ty, this.height * (1 - this._scale) - slackY, slackY);
  }

  /** Pixel coords -> viewBox coords, accounting for letterboxing. */
  private clientToViewBox(clientX: number, clientY: number): [number, number] {
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const pt = this.svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const loc = pt.matrixTransform(ctm.inverse());
    return [loc.x, loc.y];
  }

  /** The first two pointers down, in the order they landed. */
  private firstPointers(): [number, number][] {
    return Array.from(this.pointers.values()).slice(0, 2);
  }

  /** Notes where a pinch's two fingers are now, as the baseline for its next move. */
  private readPinch(): void {
    const [a, b] = this.firstPointers();
    this.pinchSpread = Math.hypot(a[0] - b[0], a[1] - b[1]);
    this.pinchMid = this.clientToViewBox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }

  /**
   * A two-finger move: zooms by the change in the fingers' spread about their
   * midpoint, and pans by however far that midpoint itself travelled — so the
   * land stays pinned under both fingers.
   */
  private pinch(): void {
    const spread = this.pinchSpread;
    const mid = this.pinchMid;
    this.readPinch();
    if (spread > 0 && this.pinchSpread > 0) {
      this.zoomAround(this.pinchSpread / spread, mid[0], mid[1]);
    }
    this.panBy(this.pinchMid[0] - mid[0], this.pinchMid[1] - mid[1]);
  }

  /**
   * The region nearest a client point that itself hit nothing: probes widening
   * rings around it and returns the first data-id found, or null.
   */
  private regionNear(clientX: number, clientY: number): string | null {
    for (const radius of TOUCH_SLOP_RINGS) {
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const hit = document.elementFromPoint(
          clientX + radius * Math.cos(angle),
          clientY + radius * Math.sin(angle)
        );
        const id = hit && this.svg.contains(hit) ? hit.getAttribute("data-id") : null;
        if (id) return id;
      }
    }
    return null;
  }

  private attach(): void {
    this.svg.addEventListener(
      "wheel",
      (e) => {
        if (!this.element) return;
        e.preventDefault();
        const [sx, sy] = this.clientToViewBox(e.clientX, e.clientY);
        this.zoomAround(Math.pow(ZOOM_WHEEL_BASE, -e.deltaY), sx, sy);
      },
      { passive: false }
    );

    this.svg.addEventListener("pointerdown", (e) => {
      if (!this.element || e.button !== 0) return;
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pointers.size > 1) {
        // A second finger makes it a pinch — which is never a pick.
        this.dragMoved = true;
        this.pickCandidate = null;
        this.svg.classList.add("map--grabbing");
        this.readPinch();
        this.svg.setPointerCapture(e.pointerId);
        return;
      }
      this.dragging = true;
      this.dragMoved = false;
      this.dragThreshold =
        e.pointerType === "mouse" ? DRAG_THRESHOLD_PX : TOUCH_DRAG_THRESHOLD_PX;
      this.downClient = [e.clientX, e.clientY];
      this.lastView = this.clientToViewBox(e.clientX, e.clientY);
      // Capture the pick target now: pointer capture (below) retargets the later
      // click/up events to the <svg>, which would otherwise lose the data-id.
      const target = e.target as Element | null;
      this.pickCandidate = target?.getAttribute("data-id") ?? null;
      // A fingertip is far blunter than a cursor: a tap that lands on open sea
      // takes the nearest region within reach instead of counting for nothing.
      if (!this.pickCandidate && e.pointerType !== "mouse") {
        this.pickCandidate = this.regionNear(e.clientX, e.clientY);
      }
      this.svg.setPointerCapture(e.pointerId);
    });

    this.svg.addEventListener("pointermove", (e) => {
      if (!this.dragging || !this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pointers.size > 1) {
        this.pinch();
        return;
      }
      const curr = this.clientToViewBox(e.clientX, e.clientY);
      this.panBy(curr[0] - this.lastView[0], curr[1] - this.lastView[1]);
      this.lastView = curr;
      if (!this.dragMoved) {
        const moved = Math.hypot(
          e.clientX - this.downClient[0],
          e.clientY - this.downClient[1]
        );
        if (moved > this.dragThreshold) {
          this.dragMoved = true;
          this.svg.classList.add("map--grabbing");
        }
      }
    });

    const endDrag = (e: PointerEvent, pick: boolean) => {
      if (!this.pointers.delete(e.pointerId)) return;
      if (this.svg.hasPointerCapture(e.pointerId)) {
        this.svg.releasePointerCapture(e.pointerId);
      }
      if (this.pointers.size > 0) {
        // A finger lifted mid-pinch: those still down carry the gesture on.
        const [first] = this.firstPointers();
        if (this.pointers.size > 1) this.readPinch();
        else this.lastView = this.clientToViewBox(first[0], first[1]);
        return;
      }
      this.dragging = false;
      this.svg.classList.remove("map--grabbing");
      // A press that didn't turn into a pan is a pick.
      if (pick && !this.dragMoved && this.pickCandidate) {
        this.onPick(this.pickCandidate);
      }
      this.pickCandidate = null;
    };
    this.svg.addEventListener("pointerup", (e) => endDrag(e, true));
    this.svg.addEventListener("pointercancel", (e) => endDrag(e, false));
  }
}
