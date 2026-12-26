/** Считает свойства земли: плодородие, руду, берег и соседей по суше. Пишет data/map/land.json. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { geoPath } from "d3-geo";
import { buildMap, type MapConfig, type Province, type World } from "../src/map";

const dir = fileURLToPath(new URL("../../data/map/", import.meta.url));
const read = (file: string) => JSON.parse(readFileSync(dir + file, "utf8"));
const map = buildMap(read("map.json") as MapConfig, read("provinces.json") as Province[], read("countries.json") as World);

const ctx = createCanvas(map.width, map.height).getContext("2d");
const path = new Path2D();
geoPath(map.projection, path as never)(map.land);
ctx.fill(path);
const pixels = ctx.getImageData(0, 0, map.width, map.height).data;
const isLand = (x: number, y: number) => pixels[(Math.floor(y) * map.width + Math.floor(x)) * 4 + 3] > 127;
const inside = (x: number, y: number) => x > 1 && y > 1 && x < map.width - 1 && y < map.height - 1;

const n = map.provinces.length;
const coast = new Array<boolean>(n).fill(false);
const neighbors = Array.from({ length: n }, () => new Set<number>());
const { halfedges, triangles } = map.delaunay;
const c = map.voronoi.circumcenters;
for (let e = 0; e < halfedges.length; e++) {
  const o = halfedges[e];
  if (o < e) continue;
  const a = triangles[e];
  const b = triangles[o];
  const t = Math.floor(e / 3) * 2;
  const u = Math.floor(o / 3) * 2;
  for (let i = 0; i <= 20; i++) {
    const x = c[t] + ((c[u] - c[t]) * i) / 20;
    const y = c[t + 1] + ((c[u + 1] - c[t + 1]) * i) / 20;
    if (!inside(x, y)) continue;
    if (isLand(x, y)) {
      neighbors[a].add(b);
      neighbors[b].add(a);
    } else coast[a] = coast[b] = true;
  }
}

/** Плавный шум: соседние провинции похожи друг на друга. */
const wave = (x: number, y: number, s: number) =>
  (Math.sin(x * 0.9 + s) + Math.sin(y * 1.3 + s * 2) + Math.sin((x + y) * 0.6 + s * 3)) / 3;
const land = map.provinces.map((p, i) => ({
  id: p.id,
  fertility: Math.round((1 + wave(p.lon, p.lat, 1) * 0.4) * 100) / 100,
  ore: wave(p.lon * 1.7, p.lat * 1.7, 5) > 0.35,
  coast: coast[i],
  neighbors: [...neighbors[i]].sort((a, b) => a - b).map((j) => map.provinces[j].id),
}));
writeFileSync(dir + "land.json", `[\n${land.map((l) => "  " + JSON.stringify(l)).join(",\n")}\n]\n`);
console.log(`Берег: ${land.filter((l) => l.coast).length}, руда: ${land.filter((l) => l.ore).length}`);
