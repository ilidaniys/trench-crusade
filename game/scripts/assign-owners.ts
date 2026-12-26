/**
 * Раздаёт провинции государствам: провинция достаётся тому, чей опорный город ближе.
 * Дальше maxDistanceKm от любого города земля остаётся ничьей.
 * Перезаписывает поле owner у всех провинций, включая ручные правки.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { geoDistance } from "d3-geo";
import type { Province, World } from "../src/map";

const EARTH_RADIUS_KM = 6371;
const dataDir = fileURLToPath(new URL("../../data/map/", import.meta.url));
const world = JSON.parse(readFileSync(dataDir + "countries.json", "utf8")) as World;
const provinces = JSON.parse(readFileSync(dataDir + "provinces.json", "utf8")) as Province[];

const count = new Map<string, number>(world.countries.map((c) => [c.id, 0]));
for (const province of provinces) {
  let best = world.maxDistanceKm;
  delete province.owner;
  for (const country of world.countries) {
    for (const anchor of country.anchors) {
      const km = geoDistance([province.lon, province.lat], anchor) * EARTH_RADIUS_KM;
      if (km < best) {
        best = km;
        province.owner = country.id;
      }
    }
  }
  if (province.owner) count.set(province.owner, count.get(province.owner)! + 1);
}

writeFileSync(dataDir + "provinces.json", `[\n${provinces.map((p) => "  " + JSON.stringify(p)).join(",\n")}\n]\n`);
console.log([...count].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(", "));
console.log(`Без владельца: ${provinces.filter((p) => !p.owner).length}`);
const empty = [...count].filter(([, n]) => n === 0).map(([id]) => id);
if (empty.length) console.warn(`Не досталось ни одной провинции: ${empty.join(", ")}`);
