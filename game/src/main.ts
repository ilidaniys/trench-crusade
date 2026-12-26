import { geoPath } from "d3-geo";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomTransform } from "d3-zoom";
import mapConfig from "../../data/map/map.json";
import provinceData from "../../data/map/provinces.json";
import worldData from "../../data/map/countries.json";
import { buildMap, countryLabels, type MapConfig, type Province, type World } from "./map";
import { drawMap, type UiState } from "./render";

const canvas = document.getElementById("map") as HTMLCanvasElement;
const panel = document.getElementById("panel") as HTMLDivElement;
const ctx = canvas.getContext("2d")!;

const map = buildMap(mapConfig as MapConfig, provinceData as Province[], worldData as unknown as World);
const labels = countryLabels(map);
const owned = new Map<string, number>();
for (const { owner } of map.provinces) if (owner) owned.set(owner, (owned.get(owner) ?? 0) + 1);

const landPath = new Path2D();
geoPath(map.projection, landPath as unknown as CanvasRenderingContext2D)(map.land);

// Отдельный контекст без трансформаций — только для проверки «точка на суше».
const hitCtx = document.createElement("canvas").getContext("2d")!;

const ui: UiState = { hover: null, selected: null };
let transform: ZoomTransform = zoomIdentity;
let frame = 0;

function draw(): void {
  frame = 0;
  drawMap(
    ctx,
    map,
    landPath,
    labels,
    {
      k: transform.k,
      x: transform.x,
      y: transform.y,
      dpr: window.devicePixelRatio || 1,
      width: canvas.clientWidth,
      height: canvas.clientHeight,
    },
    ui,
  );
  renderPanel();
}

function requestDraw(): void {
  if (!frame) frame = requestAnimationFrame(draw);
}

/** Индекс провинции под точкой экрана или null, если там море. */
function provinceAt(clientX: number, clientY: number): number | null {
  const rect = canvas.getBoundingClientRect();
  const [x, y] = transform.invert([clientX - rect.left, clientY - rect.top]);
  if (!hitCtx.isPointInPath(landPath, x, y)) return null;
  return map.delaunay.find(x, y);
}

function landNeighbors(index: number): number {
  let count = 0;
  for (const neighbor of map.voronoi.neighbors(index)) {
    const a = map.provinces[index];
    const b = map.provinces[neighbor];
    const mid = map.projection([(a.lon + b.lon) / 2, (a.lat + b.lat) / 2]);
    if (mid && hitCtx.isPointInPath(landPath, mid[0], mid[1])) count++;
  }
  return count;
}

function renderPanel(): void {
  const level = transform.k >= map.config.detailZoom ? "провинции" : "общий вид";
  const lines = [`${worldData.year} год, государств: ${owned.size}`, `Провинций: ${map.provinces.length}`, `Масштаб: ${transform.k.toFixed(2)} (${level})`];
  const index = ui.selected ?? ui.hover;
  if (index !== null) {
    const p = map.provinces[index];
    lines.push(
      "",
      `${p.id}${ui.selected === index ? " (выбрана)" : ""}`,
      `${p.lat.toFixed(2)}° с. ш., ${p.lon.toFixed(2)}° в. д.`,
      p.owner
        ? `${map.countries.get(p.owner)?.name ?? p.owner} (провинций: ${owned.get(p.owner)})`
        : "Ничья земля",
      `Соседей по суше: ${landNeighbors(index)}`,
    );
  }
  panel.textContent = lines.join("\n");
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  requestDraw();
}

const fitScale = () => Math.min(canvas.clientWidth / map.width, canvas.clientHeight / map.height);

const zoomBehavior = zoom<HTMLCanvasElement, unknown>()
  .scaleExtent([fitScale() * 0.9, 14])
  .on("zoom", (event) => {
    transform = event.transform;
    requestDraw();
  });

const selection = select(canvas);
selection.call(zoomBehavior);

const k = fitScale();
selection.call(
  zoomBehavior.transform,
  zoomIdentity
    .translate((canvas.clientWidth - map.width * k) / 2, (canvas.clientHeight - map.height * k) / 2)
    .scale(k),
);

canvas.addEventListener("pointermove", (event) => {
  const index = provinceAt(event.clientX, event.clientY);
  if (index !== ui.hover) {
    ui.hover = index;
    requestDraw();
  }
});

canvas.addEventListener("click", (event) => {
  const index = provinceAt(event.clientX, event.clientY);
  ui.selected = index === ui.selected ? null : index;
  requestDraw();
});

window.addEventListener("resize", resize);
resize();
