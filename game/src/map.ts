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

export interface GameMap {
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

export function buildMap(config: MapConfig, provinces: Province[]): GameMap {
  const land = loadLand(config);
  const { projection, width, height } = makeProjection(config);
  const points = provinces.map((p) => projection([p.lon, p.lat]) as [number, number]);
  const delaunay = Delaunay.from(points);
  const voronoi = delaunay.voronoi([0, 0, width, height]);
  return { config, width, height, projection, land, provinces, delaunay, voronoi };
}
