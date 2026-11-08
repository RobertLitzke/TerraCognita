import {
  buildGraticule,
  formatMeridian,
  formatParallel,
  GraticuleLine,
} from "./graticule";
import {
  anchorAlongEdge,
  labelBox,
  polyline,
  projectRuns,
  spanEverything,
  SVG_NS,
} from "./map_geometry";
import type { GeoProjection } from "d3-geo";

// --- Graticule labels --------------------------------------------------------
const GRID_LABEL_TOP_DY = 10; // meridian label's drop below the top frame edge
const GRID_LABEL_LEFT_DX = 4; // parallel label's inset from the left frame edge
const GRID_LABEL_CLEAR = 1.5; // px of breathing room knocked out around a label
const GRID_LABEL_GAP = 2; // least space kept between neighbours when thinning labels

/**
 * A drawn graticule line: its projected polyline runs (split where the
 * projection returned nothing) and the floating edge label that names it.
 */
interface GridLine {
  axis: "meridian" | "parallel";
  /** Projected (viewBox-space) polyline runs, before the pan/zoom transform. */
  runs: [number, number][][];
  /** The label pinned to the frame edge where this line crosses it. */
  labelEl: SVGTextElement;
  /** Knockout rect (in the grid mask) that clears the line behind the label. */
  maskRect: SVGRectElement;
  /** The label's tight bounds (local px) relative to its anchor, measured once. */
  box: { x: number; y: number; w: number; h: number };
}

/**
 * Draws and maintains the map's graticule: faint meridians/parallels that live
 * in the (pan/zoom) viewport, plus floating edge labels pinned to the frame and
 * re-placed on every transform. Owned by the MapRenderer.
 */
export class GridRenderer {
  private readonly lines: GridLine[] = [];
  private labelsLayer: SVGGElement | null = null;

  /**
   * Projects a whole-globe graticule into `gridLayer` (faint meridians and
   * parallels that scale and pan with the land) and creates one floating edge
   * label per line in `labelsLayer`. Lines outside the mapped region are simply
   * clipped to the frame; their labels stay hidden until a line crosses an edge.
   */
  build(
    svg: SVGSVGElement,
    gridLayer: SVGGElement,
    labelsLayer: SVGGElement,
    projection: GeoProjection
  ): void {
    this.labelsLayer = labelsLayer;
    const project = (p: [number, number]): [number, number] | null => {
      const xy = projection(p);
      return xy && Number.isFinite(xy[0]) && Number.isFinite(xy[1])
        ? [xy[0], xy[1]]
        : null;
    };
    // Centre the parallels' longitude window on the projection so they don't
    // straddle the antimeridian. albersUsa (a composite) has no .rotate.
    const rotate = projection.rotate?.();
    const centerLon = rotate ? -rotate[0] : 0;
    const { meridians, parallels } = buildGraticule(centerLon);

    // A mask that clears the lines behind each label, so the tiny type never
    // has a line drawn through it. White shows the lines; a black knockout rect
    // per label (positioned each transform) hides the line under that label.
    // It rides in the grid's (viewport-local) space, like the line paths.
    const mask = document.createElementNS(SVG_NS, "mask");
    mask.setAttribute("id", "tc-grid-mask");
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    mask.setAttribute("maskContentUnits", "userSpaceOnUse");
    spanEverything(mask); // a region big enough to never clip the lines
    const bg = spanEverything(document.createElementNS(SVG_NS, "rect"));
    bg.setAttribute("fill", "white"); // white = lines shown; knockouts come later
    mask.appendChild(bg);
    gridLayer.setAttribute("mask", "url(#tc-grid-mask)");
    svg.appendChild(mask);

    const add = (line: GraticuleLine, axis: GridLine["axis"], label: string) => {
      const runs = projectRuns(line.points, project);
      if (runs.length === 0) return;
      for (const run of runs) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("class", "map__grid-line");
        path.setAttribute("d", polyline(run));
        gridLayer.appendChild(path);
      }
      const labelEl = document.createElementNS(SVG_NS, "text");
      labelEl.setAttribute("class", "map__grid-label");
      if (axis === "meridian") {
        labelEl.setAttribute("text-anchor", "middle");
      } else {
        labelEl.setAttribute("text-anchor", "start");
        labelEl.setAttribute("dominant-baseline", "middle");
      }
      labelEl.textContent = label;
      labelsLayer.appendChild(labelEl);

      const maskRect = document.createElementNS(SVG_NS, "rect");
      maskRect.setAttribute("fill", "black");
      mask.appendChild(maskRect);
      this.lines.push({ axis, runs, labelEl, maskRect, box: labelBox(labelEl, label) });
    };

    for (const m of meridians) add(m, "meridian", formatMeridian(m.value));
    for (const p of parallels) add(p, "parallel", formatParallel(p.value));
  }

  /**
   * Re-pins each graticule label to the frame: meridians along the top edge,
   * parallels down the left edge, each tracking its line. The label sits at the
   * line's topmost (meridian) / leftmost (parallel) point currently inside the
   * frame, clamped to the edge strip; a line panned fully off-frame hides its
   * label until it slides back in. With `thin` set (a phone's tall frame, where
   * a whole world's meridians can meet the top edge in a huddle), a label that
   * would overprint one already placed on its edge is hidden too.
   */
  updateLabels(
    scale: number,
    tx: number,
    ty: number,
    width: number,
    height: number,
    inset: number,
    thin = false
  ): void {
    if (!this.labelsLayer) return;
    const loX = inset;
    const hiX = width - inset;
    const loY = inset;
    const hiY = height - inset;
    /** Spans (along each edge) already taken by a label this pass. */
    const taken: Record<GridLine["axis"], [number, number][]> = { meridian: [], parallel: [] };
    for (const line of this.lines) {
      const top = line.axis === "meridian";
      let along = anchorAlongEdge(line.runs, scale, tx, ty, top, loX, hiX, loY, hiY);
      if (thin && along !== null) {
        const from = along + (top ? line.box.x : line.box.y) - GRID_LABEL_GAP;
        const to = from + (top ? line.box.w : line.box.h) + GRID_LABEL_GAP * 2;
        if (taken[line.axis].some(([a, b]) => from < b && to > a)) along = null;
        else taken[line.axis].push([from, to]);
      }
      if (along === null) {
        line.labelEl.classList.add("map__grid-label--hidden");
        line.maskRect.setAttribute("width", "0"); // clear no line while hidden
        continue;
      }
      const x = top ? along : inset + GRID_LABEL_LEFT_DX;
      const y = top ? inset + GRID_LABEL_TOP_DY : along;
      line.labelEl.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      line.labelEl.classList.remove("map__grid-label--hidden");

      // Knock the label's footprint out of the lines. The box is in screen space
      // (constant size); the mask lives in viewport-local space, so divide out
      // the scale and undo the pan to place it.
      const b = line.box;
      const pad = GRID_LABEL_CLEAR;
      line.maskRect.setAttribute("x", ((x + b.x - pad - tx) / scale).toFixed(2));
      line.maskRect.setAttribute("y", ((y + b.y - pad - ty) / scale).toFixed(2));
      line.maskRect.setAttribute("width", ((b.w + 2 * pad) / scale).toFixed(2));
      line.maskRect.setAttribute("height", ((b.h + 2 * pad) / scale).toFixed(2));
    }
  }

  /** Forgets all drawn lines/labels (the layers themselves are cleared by the renderer). */
  clear(): void {
    this.lines.length = 0;
    this.labelsLayer = null;
  }
}
