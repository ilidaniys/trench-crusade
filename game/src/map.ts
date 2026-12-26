import { Delaunay, type Voronoi } from "d3-delaunay";
import { geoBounds, geoMercator, type GeoProjection } from "d3-geo";
import type { MultiPolygon, Polygon } from "geojson";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import landTopology from "world-atlas/land-50m.json";

export interface MapConfig {
  bounds: { west: number; east: number; south: number; north: number };
  baseWidth: number;
  provinceSpacing: number;
  jitter: number;
  seed: number;
  detailZoom: number;
}

export interface Province {
  id: string;
  lon: number;
  lat: number;
  owner?: string;
}

export interface Country {
  id: string;
  name: string;
  color: string;
  /** Опорные города [долгота, широта], по которым раздаются провинции. */
  anchors: [number, number][];
}

export interface World {
  year: number;
  maxDistanceKm: number;
  countries: Country[];
}

export interface Label {
  text: string;
  x: number;
  y: number;
  /** Число провинций в самом крупном цельном куске страны. */
  size: number;
}

export interface GameMap {
  countries: Map<string, Country>;
  config: MapConfig;
  width: number;
  height: number;
  projection: GeoProjection;
  land: MultiPolygon;
  provinces: Province[];
  delaunay: Delaunay<number[]>;
  voronoi: Voronoi<number[]>;
}

/** Суша из Natural Earth, обрезанная до полигонов, которые попадают в границы карты. */
export function loadLand(config: MapConfig): MultiPolygon {
  const topology = landTopology as unknown as Topology;
  const all = feature(topology, topology.objects.land) as unknown as {
    features?: { geometry: MultiPolygon | Polygon }[];
    geometry?: MultiPolygon | Polygon;
  };
  const geometries = all.features ? all.features.map((f) => f.geometry) : [all.geometry!];
  const polygons = geometries.flatMap((g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates));

  const { west, east, south, north } = config.bounds;
  const kept = polygons.filter((coordinates) => {
    const [[w, s], [e, n]] = geoBounds({ type: "Polygon", coordinates });
    // Полигон, пересекающий антимеридиан, даёт w > e; такой оставляем на всякий случай.
    if (w > e) return true;
    return e >= west && w <= east && n >= south && s <= north;
  });
  return { type: "MultiPolygon", coordinates: kept };
}

export function makeProjection(config: MapConfig): { projection: GeoProjection; width: number; height: number } {
  const { west, east, south, north } = config.bounds;
  const projection = geoMercator().fitWidth(config.baseWidth, {
    type: "MultiPoint",
    coordinates: [
      [west, south],
      [east, north],
    ],
  });
  const bottom = projection([west, south])![1];
  const top = projection([east, north])![1];
  const height = Math.ceil(bottom - top);
  projection.clipExtent([
    [0, 0],
    [config.baseWidth, height],
  ]);
  return { projection, width: config.baseWidth, height };
}

/** Место для названия страны: провинция, ближайшая к центру её самого крупного цельного куска. */
export function countryLabels(map: GameMap): Label[] {
  const { provinces, voronoi, projection, countries } = map;
  const at = provinces.map((p) => projection([p.lon, p.lat])!);
  const seen = new Set<number>();
  const largest = new Map<string, number[]>();
  for (let start = 0; start < provinces.length; start++) {
    const owner = provinces[start].owner;
    if (!owner || seen.has(start)) continue;
    const part = [start];
    seen.add(start);
    for (let i = 0; i < part.length; i++) {
      for (const n of voronoi.neighbors(part[i])) {
        if (seen.has(n) || provinces[n].owner !== owner) continue;
        seen.add(n);
        part.push(n);
      }
    }
    if (part.length > (largest.get(owner)?.length ?? 0)) largest.set(owner, part);
  }
  return [...largest]
    .map(([owner, part]) => {
      const cx = part.reduce((sum, i) => sum + at[i][0], 0) / part.length;
      const cy = part.reduce((sum, i) => sum + at[i][1], 0) / part.length;
      const distance = (i: number) => (at[i][0] - cx) ** 2 + (at[i][1] - cy) ** 2;
      const center = part.reduce((a, b) => (distance(b) < distance(a) ? b : a));
      return { text: countries.get(owner)?.name ?? owner, x: at[center][0], y: at[center][1], size: part.length };
    })
    .sort((a, b) => b.size - a.size);
}

export function buildMap(config: MapConfig, provinces: Province[], world: World): GameMap {
  const countries = new Map(world.countries.map((c) => [c.id, c]));
  const land = loadLand(config);
  const { projection, width, height } = makeProjection(config);
  const points = provinces.map((p) => projection([p.lon, p.lat]) as [number, number]);
  const delaunay = Delaunay.from(points);
  const voronoi = delaunay.voronoi([0, 0, width, height]);
  return { countries, config, width, height, projection, land, provinces, delaunay, voronoi };
}
