import type { GameMap } from "./map";
import type { View } from "./render";
import type { Cell, Game, RoleId } from "./sim";

const ROLE_COLOR: Record<RoleId, string> = {
  port: "#3f87a6", manufactory: "#a85c3c", mine: "#6b6470", university: "#8a68a8", grain: "#c9a63f",
};
export const ROLE_SHORT: Record<RoleId, string> = {
  port: "порт", manufactory: "мануфактуры", mine: "рудники", university: "университет", grain: "зерно",
};

/** Силуэт поселения: у города три дома, у большого города стена и башни. */
function drawTown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, cell: Cell): void {
  const houses = cell.level === 2 ? [[-1.5, 1.1], [-0.6, 1.9], [0.3, 1.3], [1.1, 1.6]] : [[-1.1, 0.8], [-0.3, 1.2], [0.5, 0.8]];
  ctx.beginPath();
  for (const [dx, h] of houses) {
    const left = x + dx * s;
    ctx.moveTo(left, y);
    ctx.lineTo(left, y - h * s);
    ctx.lineTo(left + 0.35 * s, y - (h + 0.55) * s);
    ctx.lineTo(left + 0.7 * s, y - h * s);
    ctx.lineTo(left + 0.7 * s, y);
    ctx.closePath();
  }
  if (cell.level === 2) ctx.rect(x - 1.8 * s, y - 0.35 * s, 3.9 * s, 0.5 * s);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#1a2023";
  ctx.stroke();
  ctx.fillStyle = cell.capital ? "#f0c869" : "#efe6d0";
  ctx.fill();
}

/** Конгломераты, города и подписи поверх политической карты. */
export function drawDevelopment(ctx: CanvasRenderingContext2D, map: GameMap, landPath: Path2D, view: View, game: Game): void {
  const { cells } = game;
  const { halfedges, triangles } = map.delaunay;
  const c = map.voronoi.circumcenters;

  ctx.setTransform(view.dpr * view.k, 0, 0, view.dpr * view.k, view.dpr * view.x, view.dpr * view.y);
  ctx.save();
  ctx.clip(landPath);
  cells.forEach((cell, i) => {
    if (cell.core === null) return;
    ctx.beginPath();
    map.voronoi.renderCell(i, ctx);
    ctx.fillStyle = cell.role ? ROLE_COLOR[cell.role] : "#e0bd6c";
    ctx.globalAlpha = cell.role ? 0.8 : 0.6;
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.beginPath();
  for (let e = 0; e < halfedges.length; e++) {
    const o = halfedges[e];
    if (o < e || cells[triangles[e]].core === cells[triangles[o]].core) continue;
    const t = Math.floor(e / 3) * 2;
    const u = Math.floor(o / 3) * 2;
    ctx.moveTo(c[t], c[t + 1]);
    ctx.lineTo(c[u], c[u + 1]);
  }
  ctx.strokeStyle = "#f4d78c";
  ctx.lineWidth = 3 / view.k;
  ctx.stroke();
  ctx.restore();

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const size = Math.max(2.6, Math.min(9, 3.2 * Math.sqrt(view.k)));
  cells.forEach((cell, i) => {
    const names = view.k >= map.config.detailZoom;
    if (cell.level === 0 && !(cell.role && names)) return;
    const [px, py] = map.projection([map.provinces[i].lon, map.provinces[i].lat])!;
    const x = px * view.k + view.x;
    const y = py * view.k + view.y;
    if (x < -80 || y < -40 || x > view.width + 80 || y > view.height + 40) return;
    if (cell.level > 0) drawTown(ctx, x, y, cell.level === 2 ? size : size * 0.85, cell);
    if (!names) return;
    const lines = [cell.level > 0 ? cell.name : "", cell.role ? ROLE_SHORT[cell.role] : ""].filter(Boolean);
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(20, 24, 28, 0.85)";
    ctx.fillStyle = "#fbf6e8";
    lines.forEach((line, n) => {
      ctx.strokeText(line, x, y + 5 + n * 15);
      ctx.fillText(line, x, y + 5 + n * 15);
    });
  });
}
