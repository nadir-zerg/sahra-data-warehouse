"use client";
import { useMemo } from "react";
import DeckGL from "@deck.gl/react";
import { AmbientLight, DirectionalLight, LightingEffect, MapView, type MapViewState, type PickingInfo } from "@deck.gl/core";
import { ColumnLayer, GeoJsonLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { MapCity, MapServer } from "@/lib/queries";

export type CountryProps = { code: string | null; name: string };
export type Hover =
  | { kind: "country"; code: string; x: number; y: number }
  | { kind: "city"; city: MapCity; x: number; y: number }
  | { kind: "server"; server: MapServer; x: number; y: number }
  | null;

const lighting = new LightingEffect({
  ambient: new AmbientLight({ color: [255, 255, 255], intensity: 1.15 }),
  key: new DirectionalLight({ color: [255, 236, 210], intensity: 1.6, direction: [-3, -6, -8] }),
});

/** Health of a server over a period: an outage (down minutes) or a high 5xx rate is critical. */
export function serverStatus(s: { errorRate: number; downMinutes: number; incidents: number }): { label: string; color: [number, number, number] } {
  if (s.downMinutes > 0 || s.errorRate >= 0.03) return { label: "Critical", color: [194, 58, 58] };
  if (s.incidents > 0 || s.errorRate >= 0.01) return { label: "Degraded", color: [217, 166, 42] };
  return { label: "Healthy", color: [29, 127, 58] };
}

export default function DeckMap({
  geo, viewState, onViewState, height, fill, selected, cities, servers, showCities, showServers, onHover, onSelect,
}: {
  geo: FeatureCollection<Geometry, CountryProps>;
  viewState: MapViewState;
  onViewState: (v: MapViewState) => void;
  height: (code: string) => number;            // metres
  fill: (code: string) => [number, number, number];
  selected: string | null;
  cities: MapCity[];
  servers: MapServer[];
  showCities: boolean;
  showServers: boolean;
  onHover: (h: Hover) => void;
  onSelect: (code: string | null) => void;
}) {
  const arab = useMemo(() => ({ ...geo, features: geo.features.filter((f) => f.properties.code) }), [geo]);
  const others = useMemo(() => ({ ...geo, features: geo.features.filter((f) => !f.properties.code) }), [geo]);
  const maxWatch = useMemo(() => Math.max(1, ...cities.map((c) => c.watch)), [cities]);

  const layers = [
    new GeoJsonLayer<CountryProps>({
      id: "neighbours",
      data: others,
      filled: true,
      stroked: true,
      getFillColor: [214, 224, 221],
      getLineColor: [196, 208, 205],
      lineWidthMinPixels: 0.6,
    }),
    new GeoJsonLayer<CountryProps>({
      id: "arab",
      data: arab,
      extruded: true,
      wireframe: false,
      filled: true,
      stroked: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 40],
      getElevation: (f: Feature<Geometry, CountryProps>) => height(f.properties.code!),
      getFillColor: (f: Feature<Geometry, CountryProps>) => {
        const [r, g, b] = fill(f.properties.code!);
        const dim = selected && selected !== f.properties.code;
        return [r, g, b, dim ? 120 : 245];
      },
      getLineColor: [255, 255, 255],
      lineWidthMinPixels: 0.8,
      material: { ambient: 0.55, diffuse: 0.6, shininess: 24, specularColor: [40, 40, 30] },
      updateTriggers: { getElevation: [height], getFillColor: [fill, selected] },
      transitions: { getElevation: { duration: 300 }, getFillColor: { duration: 300 } },
      onClick: (i: PickingInfo<Feature<Geometry, CountryProps>>) => onSelect(i.object?.properties.code ?? null),
      onHover: (i: PickingInfo<Feature<Geometry, CountryProps>>) =>
        onHover(i.object ? { kind: "country", code: i.object.properties.code!, x: i.x, y: i.y } : null),
    }),
    new ColumnLayer<MapCity>({
      id: "cities",
      data: cities,
      visible: showCities,
      diskResolution: 12,
      radius: 14000,
      extruded: true,
      pickable: true,
      // the pillar stands on the roof of its country, so it is never buried in the extrusion
      getPosition: (c) => [c.lon, c.lat, height(c.code)],
      getElevation: (c) => 40000 + Math.sqrt(c.watch / maxWatch) * 380000,
      getFillColor: [31, 54, 50, 225],
      material: { ambient: 0.9, diffuse: 0.2 },
      updateTriggers: { getPosition: [height] },
      transitions: { getPosition: { duration: 300 } },
      onHover: (i) => onHover(i.object ? { kind: "city", city: i.object, x: i.x, y: i.y } : null),
    }),
    new ScatterplotLayer<MapServer>({
      id: "servers",
      data: servers,
      visible: showServers,
      pickable: true,
      stroked: true,
      filled: true,
      radiusUnits: "pixels",
      lineWidthUnits: "pixels",
      getLineWidth: 2,
      getPosition: (s) => [s.lon, s.lat, height(s.code) + 8000],
      updateTriggers: { getPosition: [height], getFillColor: [servers], getRadius: [servers] },
      transitions: { getPosition: { duration: 300 } },
      getFillColor: (s) => [...serverStatus(s).color, 255] as [number, number, number, number],
      getRadius: (s) => (serverStatus(s).label === "Healthy" ? 4.5 : 7.5),
      getLineColor: [255, 255, 255, 255],
      parameters: { depthCompare: "always" },
      onHover: (i) => onHover(i.object ? { kind: "server", server: i.object, x: i.x, y: i.y } : null),
    }),
  ];

  return (
    <DeckGL
      views={new MapView({ repeat: false })}
      viewState={viewState}
      onViewStateChange={({ viewState: v }) => onViewState(v as MapViewState)}
      controller={{ dragRotate: true, touchRotate: true, scrollZoom: { smooth: true } }}
      effects={[lighting]}
      layers={layers}
      getCursor={({ isHovering, isDragging }) => (isDragging ? "grabbing" : isHovering ? "pointer" : "grab")}
      style={{ position: "absolute", inset: "0" }}
    />
  );
}
