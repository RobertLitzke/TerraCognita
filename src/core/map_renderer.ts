import {
  Dataset,
  DEFAULT_PLAY_OPTIONS,
  neighbouringLands,
  isNaturalDataset,
  isQuizzable,
  PlaceCollection,
  PlaceFeature,
  PlayOptions,
} from "./geography";
import type { FlagSet } from "./dataset_loader";
import { isMobileLayout } from "./device";
import { Box, createFittedPath, surroundings } from "./projection";
import { labelPoint, islandHulls } from "./label_point";
import {
  connectedRegionIds,
  landBorders,
  hullPath,
  lineMidpoint,
  SVG_NS,
} from "./map_geometry";
import { GridRenderer } from "./map_graticule";
import { MapViewport, MIN_SCALE } from "./map_viewport";
import type { GeoProjection } from "d3-geo";

export type RegionState =
  | "correct"
  | "wrong"
  | "revealed"
  | "done"
  | "target"
  | "claimed"
  | "missed";

/**
 * Decorative frame inset from the viewBox edge (viewBox units). The sea fills
 * this framed interior; the land viewport is clipped to it so nothing — neither
 * the framed dataset nor the muted context world — bleeds past the frame.
 */
const FRAME_INSET = 6;

/** Width of the strip that closes gaps between a state set and its neighbours. */
const SEAM_DEGREES = 0.45;

/**
 * Halos are for *islands* — a small region marooned in the sea, hard to click and
 * easy to miss. Such a region gets a faint circular halo at its centroid carrying
 * the same id, enlarging the hitbox. A scattered archipelago (Marshall Is.,
 * Solomon Is.) instead gets a hull drawn around each cluster of its islands, so
 * the whole chain is one legible, clickable shape rather than just its largest
 * isle or a scatter of specks (see makeHaloBlob).
 *
 * A region that shares a land border with a neighbour is mainland, not an island,
 * and gets no halo however small it looks zoomed out — so the Netherlands, Greece,
 * Azerbaijan and Bangladesh no longer ring (see connectedRegionIds). The lone
 * exception is a region so tiny it can't be clicked at all (an enclaved microstate
 * — the Vatican, Monaco, San Marino…): it earns a halo despite its borders.
 *
 * A *circle* only shows while its region is too small to comfortably click at the
 * *current* zoom: as you zoom in and the island grows, it fades out (so the circle
 * around, say, Taiwan doesn't linger once you've zoomed in). A hull never fades —
 * its isles stay too small to click however far you zoom.
 */
const HALO_AREA_THRESHOLD = 40; // on-screen px² (projected area × scale²) below which a halo shows
const HALO_RADIUS = 4.5;
/**
 * How close two islands' halo discs must come (gap between rims, in viewBox
 * units) to be wrapped in the same hull. Tuned so a compact nation's isles fuse
 * into one shape while genuinely ocean-separated groups (Kiribati's three) stay
 * apart. Scaled off the disc radius so it tracks the halo's footprint.
 */
const HALO_BLOB_MERGE = HALO_RADIUS * 2.2;

/**
 * Build a halo for any region small enough to need one at the most zoomed-out
 * scale; per-zoom visibility is toggled from there. (On-screen area shrinks with
 * scale², so the create threshold is the show threshold at MIN_SCALE.)
 */
const HALO_CREATE_THRESHOLD = HALO_AREA_THRESHOLD / (MIN_SCALE * MIN_SCALE);

/**
 * On-screen area (px² at the initial fit) below which a region is essentially
 * unclickable and earns a halo even though it borders a neighbour — the enclaved
 * microstates (the Vatican, Monaco, San Marino, Liechtenstein, Andorra,
 * Luxembourg). Set just under Luxembourg's footprint and well below any ordinary
 * small nation's (Brunei, Gambia), so only true specks slip through.
 */
const ENCLAVE_HALO_FLOOR = 3;

/**
 * Islands the land-border test (connectedRegionIds) wrongly reads as mainland
 * because they share their island with a neighbour: Cyprus (with Northern
 * Cyprus), Ireland (Northern Ireland), Hispaniola's two nations — the Dominican
 * Republic and Haiti — and Timor-Leste (with Indonesia, on Timor). None has a
 * *continental* mainland, so each still earns an island halo when it's small.
 * (Brunei and the like sit on a *large* shared island — Borneo — and stay
 * mainland; the politically split small islands are this fixed handful.)
 */
const SHARED_ISLAND_IDS = new Set(["CY", "IE", "DO", "HT", "TL"]);

/**
 * Planted national-flag geometry in local viewBox units, at a size factor of
 * 1.0 (configureFlags scales both by ≈1.2 in ordinary country modes, ≈1.4 in
 * the Flags pursuit). `COUNTRY_FLAG_W` is the cloth width — its height follows a
 * 4×3 ratio to match the source flags so they never warp; `COUNTRY_FLAG_POLE`
 * is the staff height, near the generic pennant's. Kept deliberately tiny, just
 * a touch larger than the pennant it replaces. Tunable.
 */
const COUNTRY_FLAG_W = 10;
const COUNTRY_FLAG_POLE = 14;

/** Margin (viewBox units) left around the land when it's fitted to the frame. */
const FIT_PADDING = 12;

/** The map frame (viewBox units): a fixed 5:3 sheet, scaled to fit the window. */
const FRAME_WIDTH = 1000;
const FRAME_HEIGHT = 600;
/**
 * On a phone the frame instead takes the shape of the space it's given — a tall
 * sheet in portrait — so the map fills the screen rather than sitting letterboxed
 * in a 5:3 strip across its middle. This is how many screen px one viewBox unit
 * spans there; it matches a typical desktop window, so markers, labels, and
 * halos come out the same size on a phone as they do on a monitor.
 */
const MOBILE_PX_PER_UNIT = 1.25;

/** The frame for a container: the fixed desktop sheet, or the container's own shape on a phone. */
function frameSize(container: HTMLElement): [number, number] {
  if (!isMobileLayout()) return [FRAME_WIDTH, FRAME_HEIGHT];
  const { width, height } = container.getBoundingClientRect();
  if (width < 1 || height < 1) return [FRAME_WIDTH, FRAME_HEIGHT]; // not laid out
  return [Math.round(width / MOBILE_PX_PER_UNIT), Math.round(height / MOBILE_PX_PER_UNIT)];
}

/**
 * Renders a dataset as clickable SVG paths. Hover highlighting is pure CSS;
 * click hit-detection is free via the DOM. The engine subscribes with onPick().
 *
 * The map can be zoomed (scroll wheel or the +/- buttons) and panned (drag, or
 * the arrow buttons). Sea fills a fixed framed interior; the land sits inside
 * the pan/zoom viewport group, which is clipped to that frame so it never bleeds
 * past the border.
 */
export class MapRenderer {
  private readonly svg: SVGSVGElement;
  /** Land + halos live here; its transform is what pans/zooms. */
  private viewport: SVGGElement | null = null;
  /** id -> every element that represents it (path, and optional halo). */
  private readonly elementsById = new Map<string, SVGElement[]>();
  /** id -> its projected centroid, for placing flags. */
  private readonly centroidById = new Map<string, [number, number]>();
  /**
   * Small-region halos + their projected area, for per-zoom show/hide. `el` is a
   * single <circle> for a one-piece region, or a <g> of hulls for an archipelago.
   * `persistent` halos (the archipelago hulls) never fade — their isles stay too
   * small to click at any zoom — so the area is only consulted for the circles.
   */
  private readonly halos: { el: SVGElement; area: number; persistent?: boolean }[] = [];
  /** Planted flags ride here, on top of everything else. */
  private flagsLayer: SVGGElement | null = null;
  /** Planted flags + their anchor, so we can keep them a constant screen size. */
  private readonly flags: { el: SVGGElement; cx: number; cy: number }[] = [];
  /**
   * When set (configureFlags), a solved realm whose id carries a flag flies its
   * own national banner in place of the generic pennant; null leaves the pennant
   * for every realm. Config, not per-render state — it survives a map reset.
   */
  private countryFlags: FlagSet | null = null;
  /** Size factor for a planted country flag (≈1.2 normally, ≈1.4 in Flags). */
  private countryFlagSize = 1.2;
  /** Claimed-city dots (Population · Cities) ride here, like flags. */
  private cityLayer: SVGGElement | null = null;
  private readonly cityMarkers: { el: SVGGElement; cx: number; cy: number }[] = [];
  /**
   * Peak markers (Natural Features · Mountains): a summit is a Point, so it gets
   * a clickable cairn glyph rather than a polygon path. Counter-scaled like flags
   * so each stays a constant, comfortably clickable size at any zoom.
   */
  private readonly markers: { el: SVGGElement; cx: number; cy: number }[] = [];
  /** Region name labels, drawn for the post-run map review ("name the lands"). */
  private labelsLayer: SVGGElement | null = null;
  private readonly regionLabels: { el: SVGGElement; cx: number; cy: number }[] = [];
  /** Draws + maintains the graticule (lines in the viewport, labels on the frame). */
  private readonly gridRenderer = new GridRenderer();
  /** The fitted projection of the last render, for placing lon/lat markers. */
  private projection: GeoProjection | null = null;
  /** The curved "look here" arrow over the current target (Name the Land). */
  private arrowLayer: SVGGElement | null = null;
  private arrow: { el: SVGGElement; cx: number; cy: number } | null = null;
  /** The scale the flags (and arrow) are currently counter-scaled for. */
  private flagScale = 1;
  private pickHandler: ((id: string) => void) | null = null;
  private readonly width: number;
  private readonly height: number;
  /** True when the frame was cut to its container (a phone), not the fixed sheet. */
  private readonly fitted: boolean;

  /** Owns the pan/zoom transform, the drag gestures, and click-vs-drag picking. */
  private readonly panZoom: MapViewport;

  constructor(container: HTMLElement) {
    [this.width, this.height] = frameSize(container);
    const fitted = this.width !== FRAME_WIDTH || this.height !== FRAME_HEIGHT;
    this.fitted = fitted;
    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.setAttribute("class", "map");
    this.svg.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
    // A frame cut to its container (phone) is pinned to the top and cropped,
    // never rescaled, if that container later changes shape — see trackVisible.
    this.svg.setAttribute("preserveAspectRatio", fitted ? "xMidYMin slice" : "xMidYMid meet");
    this.panZoom = new MapViewport(
      this.svg,
      this.width,
      this.height,
      () => this.onViewportChange(),
      (id) => this.pickHandler?.(id)
    );
    container.appendChild(this.svg);
    container.appendChild(this.makeControls());
    if (fitted) this.trackVisible(container);
  }

  /**
   * Keeps the pan/zoom posted on how much of a phone's frame is on screen. The
   * frame was cut to the container as it stood; when an on-screen keyboard or a
   * turn of the phone reshapes that container, the frame is cropped to it, and
   * the viewport shrinks the resting map to sit whole in what's left.
   */
  private trackVisible(container: HTMLElement): void {
    if (typeof ResizeObserver === "undefined") return;
    new ResizeObserver(() => {
      const { width, height } = container.getBoundingClientRect();
      if (width < 1 || height < 1) return;
      const pxPerUnit = Math.max(width / this.width, height / this.height);
      // Within a hair of the whole frame counts as all of it (rounding, a
      // one-pixel nudge of the header), so the resting map doesn't twitch.
      const seen = (px: number, full: number) =>
        px / pxPerUnit > full * 0.98 ? full : px / pxPerUnit;
      const w = seen(width, this.width);
      const h = seen(height, this.height);
      this.panZoom.setVisible((this.width - w) / 2, 0, w, h);
    }).observe(container);
  }

  onPick(handler: (id: string) => void): void {
    this.pickHandler = handler;
  }

  /**
   * Draws a dataset. With a `backdrop` (Natural Features), the borders are drawn
   * beneath as inert context and the dataset's features (peaks, rivers, lakes,
   * gulfs) are drawn on top by geometry type; the map frames to the backdrop's
   * focus. For a sub-country set the backdrop is only the faint land around its
   * country. Without one (Borders, Population), the dataset's own polygons are
   * the interactive land and frame the view.
   */
  render(
    dataset: Dataset,
    opts: PlayOptions = DEFAULT_PLAY_OPTIONS,
    world: Dataset | null = null
  ): void {
    this.clear();
    this.panZoom.reset();

    const natural = isNaturalDataset(dataset.meta);
    const backdrop = natural ? world : null;
    const features = dataset.collection.features as PlaceFeature[];
    const active = features.filter((f) => isQuizzable(dataset.meta, f, opts));
    // Which regions touch a neighbour (share a land border): an island halo is
    // only drawn for the rest. Intrinsic to the geometry, so found once here over
    // the whole collection (not just the focus, so a continent map still knows a
    // country's borders run off its edge). Natural features get no border halos.
    const connectedIds = natural ? new Set<string>() : connectedRegionIds(features);
    // Frame to the backdrop's focus (a continent's borders) when it has one, so a
    // continental set reads against its whole continent. A focus-less backdrop
    // (the World view) instead frames to the features themselves — otherwise the
    // world's tallest peaks would be an unclickable speck on a whole-world map.
    const backdropActive =
      backdrop && backdrop.meta.focus
        ? (backdrop.collection.features as PlaceFeature[]).filter((f) =>
            isQuizzable(backdrop.meta, f, opts)
          )
        : [];
    const fitFeatures = backdropActive.length ? backdropActive : active;
    const fitTo: PlaceCollection = { type: "FeatureCollection", features: fitFeatures };
    const path = createFittedPath(
      dataset.meta.projection,
      fitTo,
      this.width,
      this.height,
      FIT_PADDING,
      dataset.meta.rotate
    );
    const projection = path.projection<GeoProjection>();
    this.projection = projection;
    // Where the framed land sits, margin and all — what the resting view keeps
    // on screen if a phone's keyboard later takes part of the frame.
    const [[landX0, landY0], [landX1, landY1]] = path.bounds(fitTo as never);
    this.panZoom.setContent(
      landX0 - FIT_PADDING,
      landY0 - FIT_PADDING,
      landX1 - landX0 + FIT_PADDING * 2,
      landY1 - landY0 + FIT_PADDING * 2
    );
    // The halo rules below are tuned in the desktop frame's units. A phone's
    // smaller frame shrinks every projected area, which would crown half the map
    // with halos; this factor converts an area back to what it would measure on
    // the desktop sheet, for the rules that judge a region's nature (a speck of
    // an enclave, a true archipelago) rather than its size on this screen.
    const deskScale = this.fitted
      ? createFittedPath(
          dataset.meta.projection,
          fitTo,
          FRAME_WIDTH,
          FRAME_HEIGHT,
          FIT_PADDING,
          dataset.meta.rotate
        )
          .projection<GeoProjection>()
          .scale()
      : projection.scale();
    const deskArea = (deskScale / projection.scale()) ** 2;

    this.svg.appendChild(this.makeDefs()); // the frame clip-path
    this.svg.appendChild(this.makeSea()); // sea fills the framed interior

    const viewport = document.createElementNS(SVG_NS, "g");
    viewport.setAttribute("class", "map__viewport");

    // The viewport pans/zooms; this wrapper carries the clip so the land is
    // confined to the frame regardless of how far it's panned.
    const clip = document.createElementNS(SVG_NS, "g");
    clip.setAttribute("class", "map__frame-clip");
    clip.setAttribute("clip-path", "url(#tc-frame)");

    const context = document.createElementNS(SVG_NS, "g");
    context.setAttribute("class", "map__context");
    const regions = document.createElementNS(SVG_NS, "g");
    regions.setAttribute("class", "map__regions");
    const halos = document.createElementNS(SVG_NS, "g");
    halos.setAttribute("class", "map__halos");
    const grid = document.createElementNS(SVG_NS, "g");
    grid.setAttribute("class", "map__grid");
    const markers = document.createElementNS(SVG_NS, "g");
    markers.setAttribute("class", "map__markers");
    const flags = document.createElementNS(SVG_NS, "g");
    flags.setAttribute("class", "map__flags");
    const cities = document.createElementNS(SVG_NS, "g");
    cities.setAttribute("class", "map__cities");
    const arrows = document.createElementNS(SVG_NS, "g");
    arrows.setAttribute("class", "map__arrows");

    // Borders backdrop (Natural Features): the focus as inert bordered land, the
    // rest of the world as muted context. The features draw on top of it.
    if (backdrop) {
      for (const feature of backdrop.collection.features as PlaceFeature[]) {
        const d = path(feature as never);
        if (!d) continue;
        const ctx = document.createElementNS(SVG_NS, "path");
        const cls = isQuizzable(backdrop.meta, feature, opts)
          ? "map__region map__region--backdrop"
          : "map__region map__region--context";
        ctx.setAttribute("class", cls);
        ctx.setAttribute("d", d);
        context.appendChild(ctx);
      }
    }

    for (const feature of features) {
      const d = path(feature as never);
      if (!d) continue;

      // Scenery water (the Great Lakes on a Mountains map): drawn inert for
      // orientation, never a target, regardless of the dataset's focus.
      if (natural && feature.properties.context) {
        const still = document.createElementNS(SVG_NS, "path");
        still.setAttribute("class", "map__water-still");
        still.setAttribute("d", d);
        context.appendChild(still);
        continue;
      }

      if (!isQuizzable(dataset.meta, feature, opts)) {
        // Disabled context (rest of the world, omitted territories): drawn inert
        // — but only when no backdrop already supplies the context layer.
        if (!backdrop) {
          const ctx = document.createElementNS(SVG_NS, "path");
          // A realm set aside by the mode (e.g. no flag on file) is greyed like
          // context but answers a hover with why it's out of play.
          const setAside = opts.excluded?.ids.has(feature.properties.id);
          ctx.setAttribute(
            "class",
            "map__region map__region--context" + (setAside ? " map__region--unavailable" : "")
          );
          ctx.setAttribute("d", d);
          if (setAside && opts.excluded) {
            const title = document.createElementNS(SVG_NS, "title");
            title.textContent = `${feature.properties.name} — ${opts.excluded.reason}`;
            ctx.appendChild(title);
          }
          context.appendChild(ctx);
        }
        continue;
      }

      // Natural features are points (peaks), lines (rivers), or polygons (lakes,
      // gulfs) — drawn by geometry type rather than as a single land path.
      if (natural) {
        this.drawNatural(feature, d, path, projection, regions, markers, halos);
        continue;
      }

      const id = feature.properties.id;
      const el = document.createElementNS(SVG_NS, "path");
      el.setAttribute("class", "map__region");
      el.setAttribute("d", d);
      el.dataset.id = id;
      regions.appendChild(el);
      this.track(id, el);

      // Anchor flags and halos at an interior point (the pole of
      // inaccessibility), not the area-weighted centroid: for a curved or
      // scattered region the centroid can sit outside the land — Vietnam's,
      // say, lands in Laos. Fall back to the centroid if no interior point
      // could be found.
      const anchor =
        labelPoint(projection, feature.geometry) ?? path.centroid(feature as never);
      if (Number.isFinite(anchor[0]) && Number.isFinite(anchor[1])) {
        this.centroidById.set(id, [anchor[0], anchor[1]]);
      }

      const area = path.area(feature as never);
      // An island halo is for a small region marooned in the sea: too small to
      // click *and* sharing no land border (so a bordered nation like the
      // Netherlands or Greece never rings). The exceptions are an island split
      // with a neighbour (Cyprus, Ireland, Hispaniola, Timor — see
      // SHARED_ISLAND_IDS) and an enclaved microstate too tiny to click at all,
      // both of which earn a halo despite reading as bordered.
      const isIsland =
        !connectedIds.has(id) ||
        SHARED_ISLAND_IDS.has(id) ||
        area * deskArea < ENCLAVE_HALO_FLOOR;
      if (area < HALO_CREATE_THRESHOLD && isIsland) {
        // A scattered island nation (Marshall Is., Solomon Is.) can't be covered
        // by one centroid circle — most of its isles would stay unreachable, and
        // loose circles read as confetti. Wrap each cluster of isles in a hull
        // instead, so the chain is one legible, clickable shape; a one-piece tiny
        // region (Vatican, Nauru) keeps the single circle.
        const isBlob =
          feature.geometry.type === "MultiPolygon" &&
          feature.geometry.coordinates.length >= 2;
        const halo = isBlob
          ? this.makeHaloBlob(
              id,
              islandHulls(projection, feature.geometry, HALO_RADIUS, HALO_BLOB_MERGE)
            )
          : this.makeHalo(id, anchor);
        if (halo) {
          halos.appendChild(halo);
          this.track(id, halo);
          // Archipelago hulls stay put at every zoom (persistent); a single
          // small-region circle fades once its land is big enough to click. So
          // does the hull of a large island group that only earned one because
          // a phone's frame is small (Japan, on a world map) — its isles do
          // become clickable as you zoom in.
          const persistent = isBlob && area * deskArea < HALO_CREATE_THRESHOLD;
          this.halos.push({ el: halo, area, persistent });
        }
      }
    }

    // The pale bands an engraver would run along every shore. One path for all
    // the land, so it costs a couple of elements rather than one per region.
    const landSource = backdrop ?? (natural ? null : dataset);
    const around = world && !natural ? surroundings(dataset.meta.projection, projection) : null;
    const { home, lands: neighbours } = around
      ? neighbouringLands(dataset, world!)
      : { home: undefined, lands: [] };
    const shores = [
      { d: landSource && path(landSource.collection as never), abroad: false },
      {
        d: around && around.path({ type: "FeatureCollection", features: neighbours } as never),
        abroad: true,
      },
    ];
    if (around?.insets.length) this.svg.appendChild(this.makeInsetClip(around.insets));
    const keepOut = (el: SVGElement) => {
      if (around?.insets.length) el.setAttribute("clip-path", "url(#tc-outside-insets)");
    };
    for (const band of ["outer", "inner"]) {
      for (const { d, abroad } of shores) {
        if (!d) continue;
        const coast = document.createElementNS(SVG_NS, "path");
        coast.setAttribute("class", `map__coast map__coast--${band}`);
        coast.setAttribute("d", d);
        if (abroad) keepOut(coast);
        viewport.appendChild(coast);
      }
    }
    if (around) {
      const abroad = document.createElementNS(SVG_NS, "g");
      abroad.setAttribute("class", "map__abroad");
      keepOut(abroad);
      for (const feature of neighbours) {
        const d = around.path(feature as never);
        if (!d) continue;
        const land = document.createElementNS(SVG_NS, "path");
        land.setAttribute("d", d);
        abroad.appendChild(land);
      }
      // The world's outlines are coarser than a state set's, so the two leave
      // slivers of sea between them. A strip along the land borders fills those;
      // its width is in degrees, as the mismatch is.
      const borders = home ? landBorders(home, neighbours) : [];
      const seamPath = around.path({ type: "MultiLineString", coordinates: borders } as never);
      if (seamPath) {
        const seam = document.createElementNS(SVG_NS, "path");
        seam.setAttribute("class", "map__seam");
        seam.setAttribute("d", seamPath);
        seam.setAttribute("stroke-width", String((projection.scale() * Math.PI * SEAM_DEGREES) / 180));
        abroad.appendChild(seam);
      }
      viewport.appendChild(abroad);
      for (const [x0, y0, x1, y1] of around.insets) {
        const box = document.createElementNS(SVG_NS, "path");
        box.setAttribute("class", "map__inset");
        box.setAttribute("d", `M${x0} ${y0}H${x1}V${y1}H${x0}Z`);
        viewport.appendChild(box);
      }
    }
    viewport.appendChild(context); // underneath: backdrop world
    viewport.appendChild(regions);
    viewport.appendChild(halos); // small-region halos stay clickable
    viewport.appendChild(grid); // faint graticule, above the land
    viewport.appendChild(markers); // peak cairns sit above the borders backdrop
    viewport.appendChild(cities); // claimed-city dots sit above the land
    viewport.appendChild(flags); // planted flags crown the lot
    viewport.appendChild(arrows); // the target pointer rides above everything
    clip.appendChild(viewport);
    this.svg.appendChild(clip);
    this.svg.appendChild(this.makeFrame()); // the border, atop the land
    this.svg.appendChild(this.makeNeatline());
    if (!this.fitted) this.svg.appendChild(this.makeCompassRose());

    // The graticule labels float just inside the frame, above everything; they
    // sit outside the clip/viewport so they stay pinned to the edge on pan/zoom.
    const gridLabels = document.createElementNS(SVG_NS, "g");
    gridLabels.setAttribute("class", "map__grid-labels");
    this.svg.appendChild(gridLabels);

    this.viewport = viewport;
    this.flagsLayer = flags;
    this.cityLayer = cities;
    this.arrowLayer = arrows;
    this.gridRenderer.build(this.svg, grid, gridLabels, projection);
    this.updateHaloVisibility();
    this.panZoom.setElement(viewport);
  }

  /** Clips to everywhere but the given boxes. */
  private makeInsetClip(insets: Box[]): SVGElement {
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.id = "tc-outside-insets";
    const hole = document.createElementNS(SVG_NS, "path");
    const boxes = insets.map(([x0, y0, x1, y1]) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`);
    hole.setAttribute("d", `M-9999 -9999H9999V9999H-9999Z${boxes.join("")}`);
    hole.setAttribute("clip-rule", "evenodd");
    clip.appendChild(hole);
    return clip;
  }

  /**
   * Draws one Natural Features target by geometry type: a Point becomes a
   * clickable peak cairn (counter-scaled to a constant size); a LineString a
   * river (a hairline over a fat transparent hit-stroke, so a thread-thin river
   * is still easy to click); a Polygon a water-filled clickable region. Each
   * carries the feature id for hit-testing and gets a flag/label anchor.
   */
  private drawNatural(
    feature: PlaceFeature,
    d: string,
    path: ReturnType<typeof createFittedPath>,
    projection: GeoProjection,
    regions: SVGGElement,
    markers: SVGGElement,
    halos: SVGGElement
  ): void {
    const id = feature.properties.id;
    const geom = feature.geometry;

    if (geom.type === "Point" || geom.type === "MultiPoint") {
      const coords = geom.type === "Point" ? [geom.coordinates] : geom.coordinates;
      let anchored = false;
      for (const c of coords) {
        const xy = projection(c as [number, number]);
        if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) continue;
        const { g, shape } = this.makePeakMarker(id);
        markers.appendChild(g);
        this.track(id, shape);
        const entry = { el: g, cx: xy[0], cy: xy[1] };
        this.markers.push(entry);
        this.positionFlag(entry); // place + counter-scale, like a flag
        if (!anchored) {
          this.centroidById.set(id, [xy[0], xy[1]]);
          anchored = true;
        }
      }
      return;
    }

    if (geom.type === "LineString" || geom.type === "MultiLineString") {
      const group = this.makeRiver(id, d);
      regions.appendChild(group);
      this.track(id, group);
      // A river's centroid can sit well off the line; anchor its flag on the
      // line itself — the middle vertex of its longest run.
      const mid = lineMidpoint(projection, geom);
      if (mid) this.centroidById.set(id, mid);
      return;
    }

    // Lake or gulf: a clickable water polygon.
    const el = document.createElementNS(SVG_NS, "path");
    el.setAttribute("class", "map__region map__region--water");
    el.setAttribute("d", d);
    el.dataset.id = id;
    regions.appendChild(el);
    this.track(id, el);

    const anchor = labelPoint(projection, geom) ?? path.centroid(feature as never);
    if (Number.isFinite(anchor[0]) && Number.isFinite(anchor[1])) {
      this.centroidById.set(id, [anchor[0], anchor[1]]);
    }

    // A small lake/gulf (Lake Constance) is near-impossible to click on its own;
    // dilate its outline — a fat, faint blue stroke tracing the water's own shape
    // — to enlarge the hitbox and draw the eye. It fades as you zoom in and the
    // water grows big enough to click unaided.
    const area = path.area(feature as never);
    if (area < HALO_CREATE_THRESHOLD) {
      const halo = this.makeWaterHalo(id, d);
      halos.appendChild(halo);
      this.track(id, halo);
      this.halos.push({ el: halo, area });
    }
  }

  /**
   * Applies a visual state (correct/wrong/revealed/done) to a region. An
   * optional `grade` (3/2/1 for the attempt it was solved on, 0 when revealed)
   * tints the retired colour — bright green fading to pale green, then pale red.
   */
  setState(id: string, state: RegionState, grade?: number): void {
    for (const el of this.elementsById.get(id) ?? []) {
      el.dataset.state = state;
      if (grade !== undefined) el.dataset.grade = String(grade);
    }
  }

  /** Clears all per-region states (keeps planted flags) and the target arrow. */
  reset(): void {
    for (const els of this.elementsById.values()) {
      for (const el of els) {
        delete el.dataset.state;
        delete el.dataset.grade;
      }
    }
    this.clearArrow();
  }

  /**
   * Plants a curved "look here" arrow pointing at a region's anchor, to find a
   * highlighted target at a glance even on a crowded map. Like flags, it's
   * counter-scaled so it stays a constant size on screen as you zoom. Replaces
   * any existing arrow; cleared on reset.
   */
  pointAt(id: string): void {
    if (!this.arrowLayer) return;
    this.clearArrow();
    const centroid = this.centroidById.get(id);
    if (!centroid) return;
    this.arrow = { el: this.makeArrow(), cx: centroid[0], cy: centroid[1] };
    this.positionArrow();
    this.arrowLayer.appendChild(this.arrow.el);
  }

  private clearArrow(): void {
    this.arrow?.el.remove();
    this.arrow = null;
  }

  /** Anchors the arrow at its target and counter-scales it to a constant size. */
  private positionArrow(): void {
    this.arrow?.el.setAttribute(
      "transform",
      `translate(${this.arrow.cx} ${this.arrow.cy}) scale(${1 / this.panZoom.scale})`
    );
  }

  /**
   * Opts the planted markers into real national flags. With `flags` set, a
   * solved realm whose id carries a flag flies it (scaled by `sizeFactor`)
   * rather than the generic pennant; realms with no flag on file keep the
   * pennant. Pass `null` to fly the pennant for every realm. Set once before
   * play — it's config, so a per-round map reset leaves it intact.
   */
  configureFlags(flags: FlagSet | null, sizeFactor: number): void {
    this.countryFlags = flags;
    this.countryFlagSize = sizeFactor;
  }

  /**
   * Plants a flag at a region's centroid: its own national banner when country
   * flags are configured and one is on file for the realm, otherwise a small
   * generic pennant labelled with its name. Flags persist for the rest of the
   * game (one per completed region), turning the map into a record of where
   * you've been.
   */
  plantFlag(id: string, name: string): void {
    if (!this.flagsLayer) return;
    const centroid = this.centroidById.get(id);
    if (!centroid) return;
    const svg = this.countryFlags?.[id];
    const el = svg ? this.makeCountryFlag(svg, this.countryFlagSize) : this.makeFlag(name);
    const flag = { el, cx: centroid[0], cy: centroid[1] };
    this.flags.push(flag);
    this.positionFlag(flag);
    this.flagsLayer.appendChild(flag.el);
  }

  /**
   * Anchors a flag at its centroid and counter-scales it by 1/scale, so it sits
   * inside the (scaling) viewport yet stays a constant size on screen however
   * far the player zooms.
   */
  private positionFlag(flag: { el: SVGGElement; cx: number; cy: number }): void {
    flag.el.setAttribute(
      "transform",
      `translate(${flag.cx} ${flag.cy}) scale(${1 / this.panZoom.scale})`
    );
  }

  /** Projects a [lon, lat] to viewBox coords under the current fit, or null. */
  project(lonlat: [number, number]): [number, number] | null {
    if (!this.projection) return null;
    const xy = this.projection(lonlat);
    if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) return null;
    return [xy[0], xy[1]];
  }

  /**
   * Drops a claimed-city dot (with its name) at a lon/lat. Used by the
   * Population · Cities mode, where the targets are points, not polygons — the
   * map starts bare (no hints) and fills with markers as cities are claimed.
   * Counter-scaled like flags so it holds a constant size on zoom.
   */
  plotCity(lonlat: [number, number], name: string): void {
    if (!this.cityLayer) return;
    const xy = this.project(lonlat);
    if (!xy) return;
    const marker = { el: this.makeCityMarker(name), cx: xy[0], cy: xy[1] };
    this.cityMarkers.push(marker);
    this.positionFlag(marker);
    this.cityLayer.appendChild(marker.el);
  }

  /**
   * Stars a landmark (with its name) at a lon/lat — the capital of a realm just
   * solved in the Capitals pursuit, marking where its seat actually stands
   * beside the flag planted at the realm's heart. Rides the city layer and is
   * counter-scaled the same way, so it keeps its size on zoom and persists for
   * the rest of the game.
   */
  plotLandmark(lonlat: [number, number], name: string): void {
    if (!this.cityLayer) return;
    const xy = this.project(lonlat);
    if (!xy) return;
    const marker = { el: this.makeLandmarkMarker(name), cx: xy[0], cy: xy[1] };
    this.cityMarkers.push(marker);
    this.positionFlag(marker);
    this.cityLayer.appendChild(marker.el);
  }

  /**
   * Names the lands: draws a constant-size text label at each given region's
   * anchor, for reviewing the map after a run. Counter-scaled like flags so they
   * hold their size on zoom. Regions with no known anchor (off-frame, or drawn as
   * inert context) are skipped. Replaces any labels already drawn.
   */
  labelRegions(items: { id: string; name: string }[]): void {
    if (!this.viewport) return;
    this.clearLabels();
    const layer = document.createElementNS(SVG_NS, "g");
    layer.setAttribute("class", "map__labels");
    for (const { id, name } of items) {
      const anchor = this.centroidById.get(id);
      if (!anchor) continue;
      const label = { el: this.makeRegionLabel(name), cx: anchor[0], cy: anchor[1] };
      this.regionLabels.push(label);
      this.positionFlag(label); // same translate + counter-scale as a flag
      layer.appendChild(label.el);
    }
    this.viewport.appendChild(layer); // above the land, beneath nothing it matters
    this.labelsLayer = layer;
  }

  /** Removes any region name labels (leaves states, flags, and city dots). */
  clearLabels(): void {
    this.labelsLayer?.remove();
    this.labelsLayer = null;
    this.regionLabels.length = 0;
  }

  // --- Pan & zoom --------------------------------------------------------------

  /**
   * The MapViewport's change callback: re-places everything pinned to the frame
   * or counter-scaled after a pan/zoom — the graticule edge labels on every move,
   * and (only when the scale actually changed) the constant-size flags, markers,
   * labels, arrow, and the per-zoom halo visibility.
   */
  private onViewportChange(): void {
    const { scale, tx, ty } = this.panZoom;
    // The graticule lines pan/zoom for free inside the viewport, but their edge
    // labels are pinned to the frame, so they're re-placed on every move.
    this.gridRenderer.updateLabels(
      scale,
      tx,
      ty,
      this.width,
      this.height,
      FRAME_INSET,
      this.fitted
    );
    // Flags ride along with pan for free (they're in the viewport); only a zoom
    // changes their counter-scale, so re-lay them out just when the scale moves.
    // Halo visibility is likewise a function of scale, so refresh it here too.
    if (scale !== this.flagScale) {
      this.flagScale = scale;
      for (const flag of this.flags) this.positionFlag(flag);
      for (const marker of this.cityMarkers) this.positionFlag(marker);
      for (const marker of this.markers) this.positionFlag(marker);
      for (const label of this.regionLabels) this.positionFlag(label);
      this.positionArrow();
      this.updateHaloVisibility();
    }
  }

  /**
   * Shows a small-region halo only while that region is too small to click at
   * the current zoom (its on-screen area, projected × scale², is below the
   * threshold). Halos thus fade in as you zoom out and away as you zoom in.
   */
  private updateHaloVisibility(): void {
    const screenFactor = this.panZoom.scale * this.panZoom.scale;
    for (const halo of this.halos) {
      // Archipelago hulls never fade: their isles stay too small to find or click
      // even zoomed in, so the only handle on them must remain.
      if (halo.persistent) continue;
      const tooSmall = halo.area * screenFactor < HALO_AREA_THRESHOLD;
      halo.el.classList.toggle("map__halo--hidden", !tooSmall);
    }
  }

  /** Pans, zooms, or resets for a key press. False when the key isn't a map control. */
  handleKey(key: string): boolean {
    switch (key) {
      case "ArrowUp": this.panZoom.nudge(0, 1); return true;
      case "ArrowDown": this.panZoom.nudge(0, -1); return true;
      case "ArrowLeft": this.panZoom.nudge(1, 0); return true;
      case "ArrowRight": this.panZoom.nudge(-1, 0); return true;
      case "+":
      case "=": this.panZoom.zoomInStep(); return true;
      case "-":
      case "_": this.panZoom.zoomOutStep(); return true;
      case "0": this.panZoom.reset(); return true;
      default: return false;
    }
  }

  /** The +/- and arrow-pad overlay in the map's corner. */
  private makeControls(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "map__controls";

    const pad = document.createElement("div");
    pad.className = "map__pad";
    pad.append(
      this.padSpacer(),
      this.ctrlButton("▲", "Pan up", () => this.panZoom.nudge(0, 1), "pan"),
      this.padSpacer(),
      this.ctrlButton("◀", "Pan left", () => this.panZoom.nudge(1, 0), "pan"),
      this.ctrlButton("⤣", "Reset view", () => this.panZoom.reset()),
      this.ctrlButton("▶", "Pan right", () => this.panZoom.nudge(-1, 0), "pan"),
      this.padSpacer(),
      this.ctrlButton("▼", "Pan down", () => this.panZoom.nudge(0, -1), "pan"),
      this.padSpacer()
    );

    const zoom = document.createElement("div");
    zoom.className = "map__zoom";
    zoom.append(
      this.ctrlButton("+", "Zoom in", () => this.panZoom.zoomInStep()),
      this.ctrlButton("−", "Zoom out", () => this.panZoom.zoomOutStep())
    );

    wrap.append(pad, zoom);
    return wrap;
  }

  private ctrlButton(
    label: string,
    aria: string,
    onClick: () => void,
    kind?: string
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    // The kind lets the phone layout drop the arrows, which a drag replaces there.
    btn.className = "map__ctrl" + (kind ? ` map__ctrl--${kind}` : "");
    btn.textContent = label;
    btn.setAttribute("aria-label", aria);
    btn.addEventListener("click", onClick);
    return btn;
  }

  private padSpacer(): HTMLElement {
    const span = document.createElement("span");
    span.className = "map__pad-spacer";
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  /** The sea backdrop, filling the framed interior. */
  private makeSea(): SVGRectElement {
    const sea = this.frameRect();
    sea.setAttribute("class", "map__sea");
    return sea;
  }

  /** The visible border drawn at the ocean's edge, atop the land. */
  private makeFrame(): SVGRectElement {
    const frame = this.frameRect();
    frame.setAttribute("class", "map__frame");
    return frame;
  }

  /** The graduated border of an engraved map: alternate dark and light divisions. */
  private makeNeatline(): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__neatline");
    for (const kind of ["paper", "ink"]) {
      const rect = this.frameRect(FRAME_INSET / 2);
      rect.setAttribute("class", `map__neatline-${kind}`);
      g.appendChild(rect);
    }
    return g;
  }

  /** A compass rose for the bottom-left corner. Decoration: it takes no clicks. */
  private makeCompassRose(): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__rose");
    g.setAttribute("transform", `translate(62 ${this.height - 58})`);
    // Each point is a kite split down its spine: one half inked, one left pale.
    const point = (deg: number, len: number, half: number): string =>
      `<g transform="rotate(${deg})"><path class="map__rose-dark" d="M0 ${-len}L${half} ${-half}L0 0Z"/>` +
      `<path class="map__rose-light" d="M0 ${-len}L${-half} ${-half}L0 0Z"/></g>`;
    g.innerHTML =
      `<circle class="map__rose-ring" r="26"/><circle class="map__rose-ring" r="23.5"/>` +
      [45, 135, 225, 315].map((d) => point(d, 22, 4)).join("") +
      [0, 90, 180, 270].map((d) => point(d, 32, 5.5)).join("") +
      `<text class="map__rose-north" y="-35" text-anchor="middle">N</text>`;
    return g;
  }

  /** A rect spanning the framed interior (inset from the viewBox edge). */
  private frameRect(inset = FRAME_INSET): SVGRectElement {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(inset));
    rect.setAttribute("y", String(inset));
    rect.setAttribute("width", String(this.width - inset * 2));
    rect.setAttribute("height", String(this.height - inset * 2));
    return rect;
  }

  /** Defs used by the renderer (the clip that keeps land inside the frame). */
  private makeDefs(): SVGDefsElement {
    const defs = document.createElementNS(SVG_NS, "defs");
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.setAttribute("id", "tc-frame");
    clip.appendChild(this.frameRect());
    defs.appendChild(clip);
    return defs;
  }

  /** Builds a planted flag marker (pole, cloth, name label) at the local origin. */
  private makeFlag(name: string): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__flag");

    // Inner group carries the plant animation, so it can't clobber the transform.
    const rise = document.createElementNS(SVG_NS, "g");
    rise.setAttribute("class", "map__flag-rise");

    const pole = document.createElementNS(SVG_NS, "line");
    pole.setAttribute("class", "map__flag-pole");
    pole.setAttribute("x1", "0");
    pole.setAttribute("y1", "0");
    pole.setAttribute("x2", "0");
    pole.setAttribute("y2", "-14");

    // A little pennant, drawn furled at the top of the staff.
    const cloth = document.createElementNS(SVG_NS, "path");
    cloth.setAttribute("class", "map__flag-cloth");
    cloth.setAttribute("d", "M0,-14 L8,-12 Q4,-10.5 8,-9 L0,-9 Z");

    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("class", "map__flag-label");
    label.setAttribute("x", "0");
    label.setAttribute("y", "8");
    label.setAttribute("text-anchor", "middle");
    label.textContent = name;

    rise.append(pole, cloth, label);
    g.append(rise);
    return g;
  }

  /**
   * Builds a planted national flag at the local origin — the realm's own banner
   * flown from a short staff, in place of the generic pennant. The cloth is an
   * `<image>` of the flag SVG (carried as a data URI), so each flag renders as
   * its own isolated document: any number can fly at once with no risk of their
   * internal clip/gradient ids colliding. `sizeFactor` scales the whole marker;
   * the 4×3 cloth matches the source flags' aspect, so it never warps.
   */
  private makeCountryFlag(svg: string, sizeFactor: number): SVGGElement {
    const w = COUNTRY_FLAG_W * sizeFactor;
    const h = w * 0.75; // source flags are 4×3
    const top = -COUNTRY_FLAG_POLE * sizeFactor;

    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__flag map__flag--country");

    // Inner group carries the plant animation, so it can't clobber the transform.
    const rise = document.createElementNS(SVG_NS, "g");
    rise.setAttribute("class", "map__flag-rise");

    const pole = document.createElementNS(SVG_NS, "line");
    pole.setAttribute("class", "map__flag-pole");
    pole.setAttribute("x1", "0");
    pole.setAttribute("y1", "0");
    pole.setAttribute("x2", "0");
    pole.setAttribute("y2", String(top));

    const href = "data:image/svg+xml," + encodeURIComponent(svg);
    const img = document.createElementNS(SVG_NS, "image");
    img.setAttribute("class", "map__flag-img");
    img.setAttribute("x", "0");
    img.setAttribute("y", String(top));
    img.setAttribute("width", String(w));
    img.setAttribute("height", String(h));
    img.setAttribute("preserveAspectRatio", "none");
    img.setAttribute("href", href);
    // Older renderers (e.g. the standalone file:// build) still read xlink:href.
    img.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);

    // A hairline frame around the cloth, crisp at any zoom.
    const border = document.createElementNS(SVG_NS, "rect");
    border.setAttribute("class", "map__flag-border");
    border.setAttribute("x", "0");
    border.setAttribute("y", String(top));
    border.setAttribute("width", String(w));
    border.setAttribute("height", String(h));

    rise.append(pole, img, border);
    g.append(rise);
    return g;
  }

  /** Builds a claimed-city marker (a dot and its name) at the local origin. */
  private makeCityMarker(name: string): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__city");

    // Inner group carries the drop-in animation, clear of the position transform.
    const rise = document.createElementNS(SVG_NS, "g");
    rise.setAttribute("class", "map__city-rise");

    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("class", "map__city-dot");
    dot.setAttribute("cx", "0");
    dot.setAttribute("cy", "0");
    dot.setAttribute("r", "2.6");

    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("class", "map__city-label");
    label.setAttribute("x", "0");
    label.setAttribute("y", "-5");
    label.setAttribute("text-anchor", "middle");
    label.textContent = name;

    rise.append(dot, label);
    g.append(rise);
    return g;
  }

  /** Builds a landmark marker (a five-pointed star and its name) at the local origin. */
  private makeLandmarkMarker(name: string): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__landmark");

    // Inner group carries the drop-in animation, clear of the position transform.
    const rise = document.createElementNS(SVG_NS, "g");
    rise.setAttribute("class", "map__landmark-rise");

    // The cartographer's capital star, centred on the spot it marks.
    const star = document.createElementNS(SVG_NS, "path");
    star.setAttribute("class", "map__landmark-star");
    star.setAttribute(
      "d",
      "M0,-4 L0.94,-1.29 L3.8,-1.24 L1.52,0.49 L2.35,3.24 L0,1.6 " +
        "L-2.35,3.24 L-1.52,0.49 L-3.8,-1.24 L-0.94,-1.29 Z"
    );

    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("class", "map__landmark-label");
    label.setAttribute("x", "0");
    label.setAttribute("y", "-6");
    label.setAttribute("text-anchor", "middle");
    label.textContent = name;

    rise.append(star, label);
    g.append(rise);
    return g;
  }

  /**
   * Builds a peak cairn marker at the local origin (Natural Features · Mountains)
   * — a small mountain glyph whose summit sits on the projected coordinate. The
   * `<g>` carries the position+counter-scale transform; the inner `<path>` is the
   * clickable, state-tinted shape and holds the feature id for hit-testing.
   */
  private makePeakMarker(id: string): { g: SVGGElement; shape: SVGPathElement } {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__peak-marker");
    const shape = document.createElementNS(SVG_NS, "path");
    shape.setAttribute("class", "map__peak");
    // Twin-summit ridge, apex region near the origin (the summit's true spot).
    shape.setAttribute("d", "M-8.5,6 L-2,-6 L1,-1 L4.5,-9 L8.5,6 Z");
    shape.dataset.id = id;
    g.appendChild(shape);
    return { g, shape };
  }

  /**
   * Builds a river (Natural Features · Water): a fat transparent hit-stroke under
   * a hairline, so a thread-thin polyline is still easy to click. Both paths and
   * the group carry the id; state is driven on the group (it tints the hairline).
   */
  private makeRiver(id: string, d: string): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__river-group");
    g.dataset.id = id;
    const hit = document.createElementNS(SVG_NS, "path");
    hit.setAttribute("class", "map__river-hit");
    hit.setAttribute("d", d);
    hit.dataset.id = id; // each segment is its own hit target (pick reads data-id)
    const line = document.createElementNS(SVG_NS, "path");
    line.setAttribute("class", "map__river");
    line.setAttribute("d", d);
    g.append(hit, line);
    return g;
  }

  /** Builds a bare name label (no pin) for the map review, at the local origin. */
  private makeRegionLabel(name: string): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__region-label");
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("class", "map__region-label-text");
    text.setAttribute("x", "0");
    text.setAttribute("y", "0");
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "middle");
    text.textContent = name;
    g.append(text);
    return g;
  }

  /**
   * Builds the target pointer: a curved shaft sweeping in from the upper left to
   * an arrowhead that aims down-right at the region. The tip stops well short of
   * the local origin (the anchor) so the arrow points at the land from outside
   * rather than covering it. Fades in via CSS, then holds still.
   */
  private makeArrow(): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__arrow");

    // Shaft and head share the down-right diagonal (toward the origin) at their
    // join, so the head reads as a clean continuation of the curve, not a stray
    // triangle. The tip stops short of the origin so it points without covering.
    const shaft = document.createElementNS(SVG_NS, "path");
    shaft.setAttribute("class", "map__arrow-shaft");
    shaft.setAttribute("d", "M-52,-42 Q-29.5,-29.5 -20.4,-20.4");

    const head = document.createElementNS(SVG_NS, "path");
    head.setAttribute("class", "map__arrow-head");
    head.setAttribute("d", "M-14,-14 L-23.5,-17.2 L-17.2,-23.5 Z");

    g.append(shaft, head);
    return g;
  }

  /**
   * A dilation halo for a small lake/gulf: its own outline drawn with a fat,
   * constant-width stroke, so it reads as the water's shape grown outward (not a
   * generic disc) and is easy to click. Carries the id and is state-tinted like
   * any halo; fades on zoom via the shared halo machinery.
   */
  private makeWaterHalo(id: string, d: string): SVGPathElement {
    const halo = document.createElementNS(SVG_NS, "path");
    halo.setAttribute("class", "map__halo map__halo--water");
    halo.setAttribute("d", d);
    halo.dataset.id = id;
    return halo;
  }

  private makeHalo(id: string, [cx, cy]: [number, number]): SVGCircleElement | null {
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
    const halo = document.createElementNS(SVG_NS, "circle");
    halo.setAttribute("class", "map__halo");
    halo.setAttribute("cx", String(cx));
    halo.setAttribute("cy", String(cy));
    halo.setAttribute("r", String(HALO_RADIUS));
    halo.dataset.id = id;
    return halo;
  }

  /**
   * Builds an archipelago's halo: one hull per cluster of islands, fitted around
   * their halo footprints so a scattered nation reads as a legible, clickable
   * shape rather than loose specks. Each hull — and the group — carries the
   * region id, so a click or hover anywhere on it hits the country. State is
   * driven on the group, like a plain halo; unlike one, it never fades on zoom
   * (the isles stay too small to click). Returns null if nothing projected.
   */
  private makeHaloBlob(id: string, hulls: [number, number][][]): SVGGElement | null {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "map__halo-blob");
    g.dataset.id = id;
    for (const hull of hulls) {
      if (hull.length < 3) continue;
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("class", "map__halo-hull");
      path.setAttribute("d", hullPath(hull));
      path.dataset.id = id; // each hull is its own hit target (pick reads data-id)
      g.appendChild(path);
    }
    return g.childNodes.length ? g : null;
  }

  private track(id: string, el: SVGElement): void {
    const list = this.elementsById.get(id);
    if (list) list.push(el);
    else this.elementsById.set(id, [el]);
  }

  private clear(): void {
    while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);
    this.elementsById.clear();
    this.centroidById.clear();
    this.halos.length = 0;
    this.flags.length = 0;
    this.cityMarkers.length = 0;
    this.markers.length = 0;
    this.regionLabels.length = 0;
    this.gridRenderer.clear();
    this.flagScale = 1;
    this.viewport = null;
    this.flagsLayer = null;
    this.cityLayer = null;
    this.labelsLayer = null;
    this.arrowLayer = null;
    this.arrow = null;
    this.projection = null;
  }
}
