import type { GameMap } from "./map";

export interface View {
  /** Масштаб и сдвиг в CSS-пикселях. */
  k: number;
  x: number;
  y: number;
  dpr: number;
  /** Размер канваса в CSS-пикселях. */
  width: number;
  height: number;
}

export interface UiState {
  hover: number | null;
  selected: number | null;
}

const SEA = "#22343f";
const LAND = "#8d8468";
const COAST = "#1a2227";
const BORDER = "rgba(26, 34, 39, 0.55)";

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Цвет провинции: по владельцу, если он задан, иначе нейтральная суша с лёгким разбросом. */
function provinceColor(id: string, owner: string | undefined, detailed: boolean): string {
  if (owner) return `hsl(${hash(owner) % 360} 35% 42%)`;
  if (!detailed) return LAND;
  const shift = (hash(id) % 9) - 4;
  return `hsl(46 16% ${48 + shift}%)`;
}

export function drawMap(
  ctx: CanvasRenderingContext2D,
  map: GameMap,
  landPath: Path2D,
  view: View,
  ui: UiState,
): void {
  const { voronoi, delaunay, provinces } = map;
  const detailed = view.k >= map.config.detailZoom;

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, view.width, view.height);

  ctx.setTransform(view.dpr * view.k, 0, 0, view.dpr * view.k, view.dpr * view.x, view.dpr * view.y);

  ctx.save();
  ctx.clip(landPath);

  for (let i = 0; i < provinces.length; i++) {
    ctx.beginPath();
    voronoi.renderCell(i, ctx);
    ctx.fillStyle = provinceColor(provinces[i].id, provinces[i].owner, detailed);
    ctx.fill();
  }

  if (detailed) {
    ctx.beginPath();
    voronoi.render(ctx);
    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 0.8 / view.k;
    ctx.stroke();
  }

  // Границы между разными владельцами видны на любом приближении.
  const { halfedges, triangles } = delaunay;
  const centers = voronoi.circumcenters;
  ctx.beginPath();
  for (let e = 0; e < halfedges.length; e++) {
    const opposite = halfedges[e];
    if (opposite < e) continue;
    const a = provinces[triangles[e]].owner;
    const b = provinces[triangles[opposite]].owner;
    if (a === b) continue;
    const t1 = Math.floor(e / 3) * 2;
    const t2 = Math.floor(opposite / 3) * 2;
    ctx.moveTo(centers[t1], centers[t1 + 1]);
    ctx.lineTo(centers[t2], centers[t2 + 1]);
  }
  ctx.strokeStyle = COAST;
  ctx.lineWidth = 2.5 / view.k;
  ctx.stroke();

  for (const [index, fill] of [
    [ui.selected, "rgba(255, 236, 170, 0.45)"],
    [ui.hover, "rgba(255, 255, 255, 0.22)"],
  ] as const) {
    if (index === null) continue;
    ctx.beginPath();
    voronoi.renderCell(index, ctx);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  ctx.restore();

  ctx.strokeStyle = COAST;
  ctx.lineWidth = 1.2 / view.k;
  ctx.stroke(landPath);
}
