/** Рисует карту в PNG без браузера: npm run preview:png -- путь.png [масштаб] */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { geoPath } from "d3-geo";
import { buildMap, countryLabels, type MapConfig, type Province, type World } from "../src/map";
import { drawMap } from "../src/render";

const dataDir = fileURLToPath(new URL("../../data/map/", import.meta.url));
const config = JSON.parse(readFileSync(dataDir + "map.json", "utf8")) as MapConfig;
const provinces = JSON.parse(readFileSync(dataDir + "provinces.json", "utf8")) as Province[];

const world = JSON.parse(readFileSync(dataDir + "countries.json", "utf8")) as World;

const out = process.argv[2] ?? "preview.png";
const k = Number(process.argv[3] ?? config.detailZoom);

const map = buildMap(config, provinces, world);
const landPath = new Path2D();
geoPath(map.projection, landPath as never)(map.land);

const canvas = createCanvas(map.width, map.height);
drawMap(
  canvas.getContext("2d") as never,
  map,
  landPath as never,
  countryLabels(map),
  // Масштаб k с центром в середине карты.
  { k, x: (map.width * (1 - k)) / 2, y: (map.height * (1 - k)) / 2, dpr: 1, width: map.width, height: map.height },
  { hover: null, selected: null },
);
writeFileSync(out, canvas.toBuffer("image/png"));
console.log(`${out}: ${map.width}×${map.height}, провинций ${provinces.length}`);
