import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import territories from "@/data/territory-outlines.json";
import atlas from "world-atlas/countries-50m.json";

export type Country = {
  code: string; alpha3: string; numeric: string; name: string; region: string; location: [number, number];
};
export type CountryDetail = Country & { capital: string[]; borders: string[] };
type Shape = Feature<Geometry, { name: string }>;
const world = atlas as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
export const shapes = [...feature(world, world.objects.countries).features, ...(territories as Shape[])];
const shapeById = new Map(shapes.filter(shape => shape.id).map(shape => [shape.id, shape]));
export const outline = (country: Country): Shape | undefined => shapeById.get(country.code) || shapeById.get(country.numeric) ||
  (country.code === "XK" ? shapes.find(shape => shape.properties.name === "Kosovo") : undefined);

export const width = 940;
export const height = 460;
export const projection = geoNaturalEarth1().fitExtent([[8, 8], [width - 8, height - 8]], { type: "Sphere" });
export const worldPath = geoPath(projection);
export const coordinates = (country: Country) => projection([country.location[1], country.location[0]]) || [0, 0];

export function regionTransform(countries: Country[]) {
  const bounds = countries.map(country => {
    const shape = outline(country);
    const point = coordinates(country);
    return shape ? worldPath.bounds(shape) : [point, point];
  });
  const left = Math.min(...bounds.map(item => item[0][0]));
  const right = Math.max(...bounds.map(item => item[1][0]));
  const top = Math.min(...bounds.map(item => item[0][1]));
  const bottom = Math.max(...bounds.map(item => item[1][1]));
  const scale = Math.max(1.12, Math.min(8, width * 0.83 / (right - left || 1), height * 0.85 / (bottom - top || 1)));
  return `translate(${width / 2 - scale * (right + left) / 2}px, ${height / 2 - scale * (bottom + top) / 2}px) scale(${scale})`;
}

export function flag(code: string) {
  return String.fromCodePoint(...Array.from(code).map(letter => 127397 + letter.charCodeAt(0)));
}
