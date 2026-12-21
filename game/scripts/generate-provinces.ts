/**
 * Генерирует data/map/provinces.json: точки-центры провинций на суше.
 * Сами границы провинций — ячейки Вороного вокруг этих точек, они считаются при запуске игры.
 * Скрипт перезаписывает файл целиком, включая ручные правки.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { geoContains } from "d3-geo";
import { loadLand, makeProjection, type MapConfig, type Province } from "../src/map";

const dataDir = fileURLToPath(new URL("../../data/map/", import.meta.url));
const config = JSON.parse(readFileSync(dataDir + "map.json", "utf8")) as MapConfig;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(config.seed);
const land = loadLand(config);
const { projection, width, height } = makeProjection(config);

const spacing = config.provinceSpacing;
const rowHeight = (spacing * Math.sqrt(3)) / 2;
const provinces: Province[] = [];

for (let row = 0, y = spacing / 2; y < height; row++, y += rowHeight) {
  for (let x = (row % 2 ? spacing : spacing / 2); x < width; x += spacing) {
    const px = x + (random() * 2 - 1) * config.jitter * spacing;
    const py = y + (random() * 2 - 1) * config.jitter * spacing;
    const lonLat = projection.invert!([px, py]);
    if (!lonLat || !geoContains(land, lonLat)) continue;
    provinces.push({
      id: "p" + String(provinces.length + 1).padStart(4, "0"),
      lon: Math.round(lonLat[0] * 1000) / 1000,
      lat: Math.round(lonLat[1] * 1000) / 1000,
    });
  }
}

const body = provinces.map((p) => "  " + JSON.stringify(p)).join(",\n");
writeFileSync(dataDir + "provinces.json", `[\n${body}\n]\n`);
console.log(`Провинций: ${provinces.length}, карта ${width}×${height}`);
