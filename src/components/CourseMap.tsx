"use client";

import { Fragment, useEffect, useMemo } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import {
  hasGps,
  routeLengthM,
  type Coordinate,
  type CourseSection,
  type DrivingSample,
} from "@/lib/driving";
import { filterGpsOutliers } from "@/lib/gps-filter";
import type { DetailZone } from "@/lib/global-risk-analysis";

const INITIAL_CENTER: [number, number] = [37.2312, 126.7798];

const TRACK_COLORS = [
  "#f97316",
  "#2563eb",
  "#059669",
  "#7c3aed",
  "#db2777",
  "#0891b2",
];

export type MapSampleTrack = {
  id: string;
  label: string;
  color?: string;
  samples: DrivingSample[];
};

type Props = {
  sections: CourseSection[];
  zones?: DetailZone[];
  draftZone?: {
    shape?: "circle" | "line";
    lat?: number;
    lng?: number;
    radiusM: number;
    points?: Coordinate[];
  } | null;
  draft: Coordinate[];
  drawing: boolean;
  samples: DrivingSample[];
  sampleTracks?: MapSampleTrack[];
  filterGpsSpikes?: boolean;
  fitRequest: number;
  onMapClick: (point: Coordinate) => void;

  riskMarkers?: {
    id: string;
    lat: number;
    lng: number;
    title: string;
    description: string;
    color?: string;
  }[];

  riskSegments?: {
    id: string;
    points: Coordinate[];
    title: string;
    description: string;
    color?: string;
  }[];

  focusPoint?: Coordinate | null;
};

function FocusPoint({ point }: { point?: Coordinate | null }) {
  const map = useMap();

  useEffect(() => {
    if (!point) return;

    map.flyTo([point.lat, point.lng], 18, {
      duration: 0.6,
    });
  }, [map, point]);

  return null;
}

function ClickHandler({
  onMapClick,
}: {
  onMapClick: Props["onMapClick"];
}) {
  useMapEvents({
    click(event) {
      onMapClick({
        lat: event.latlng.lat,
        lng: event.latlng.lng,
      });
    },
  });

  return null;
}

function FitMeasurement({
  points,
  fitRequest,
}: {
  points: [number, number][];
  fitRequest: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (fitRequest === 0) return;

    if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), {
        padding: [35, 35],
        maxZoom: 18,
      });
    }
  }, [map, points, fitRequest]);

  return null;
}

function buildRawSegments(samples: DrivingSample[]): DrivingSample[][] {
  const segments: DrivingSample[][] = [];
  let current: DrivingSample[] = [];
  for (const sample of samples) {
    if (hasGps(sample)) {
      current.push(sample);
    } else if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

export default function CourseMap({
  sections,
  zones = [],
  draftZone = null,
  draft,
  drawing,
  samples,
  sampleTracks,
  filterGpsSpikes = true,
  fitRequest,
  onMapClick,
  riskMarkers = [],
  riskSegments = [],
  focusPoint,
}: Props) {
  const processedTracks = useMemo(() => {
    const sourceTracks: MapSampleTrack[] =
      sampleTracks && sampleTracks.length > 0
        ? sampleTracks
        : samples.length > 0
          ? [{ id: "default-track", label: "주행 경로", color: "#f97316", samples }]
          : [];

    return sourceTracks.map((track, idx) => {
      const color = track.color ?? TRACK_COLORS[idx % TRACK_COLORS.length];
      if (filterGpsSpikes) {
        const filtered = filterGpsOutliers(track.samples);
        return {
          id: track.id,
          label: track.label,
          color,
          segments: filtered.segments,
          cleanSamples: filtered.cleanSamples,
        };
      }
      const segments = buildRawSegments(track.samples);
      return {
        id: track.id,
        label: track.label,
        color,
        segments,
        cleanSamples: track.samples.filter(hasGps),
      };
    });
  }, [sampleTracks, samples, filterGpsSpikes]);

  const fitPoints = useMemo<[number, number][]>(() => {
    const pts: [number, number][] = [];
    for (const track of processedTracks) {
      for (const s of track.cleanSamples) {
        if (hasGps(s)) pts.push([s.lat, s.lng]);
      }
    }
    return pts;
  }, [processedTracks]);

  return (
    <div className={`course-map ${drawing ? "drawing" : ""}`}>
      <MapContainer
        center={INITIAL_CENTER}
        zoom={16}
        scrollWheelZoom
        className="leaflet-canvas"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <ClickHandler onMapClick={onMapClick} />
        <FitMeasurement points={fitPoints} fitRequest={fitRequest} />
        <FocusPoint point={focusPoint} />

        {zones.map((zone) => {
          const strokeColor = zone.stopRequired ? "#d97706" : "#2563eb";
          const fillColor = zone.stopRequired ? "#f59e0b" : "#3b82f6";

          if (zone.shape === "line" && zone.points && zone.points.length >= 2) {
            const positions = zone.points.map(
              (pt): [number, number] => [pt.lat, pt.lng],
            );
            const corridorWeight = Math.max(10, Math.min(28, zone.radiusM * 0.8));
            const lenM = Math.round(routeLengthM(zone.points));

            return (
              <Fragment key={zone.id}>
                <Polyline
                  positions={positions}
                  pathOptions={{
                    color: fillColor,
                    weight: corridorWeight,
                    opacity: 0.24,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                />
                <Polyline
                  positions={positions}
                  pathOptions={{
                    color: strokeColor,
                    weight: 4,
                    opacity: 0.95,
                    dashArray: zone.stopRequired ? "7 5" : undefined,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                >
                  <Popup>
                    <strong>{zone.name}</strong> (직선 구간)
                    <br />
                    길이: 약 {lenM}m · 허용 반경: {zone.radiusM}m
                    {zone.speedLimitKph !== null
                      ? ` · 제한 ${zone.speedLimitKph}km/h`
                      : ""}
                    {zone.stopRequired ? " · 정지 확인 구역" : ""}
                    {zone.note ? (
                      <>
                        <br />
                        {zone.note}
                      </>
                    ) : null}
                  </Popup>
                </Polyline>
              </Fragment>
            );
          }

          return (
            <Circle
              key={zone.id}
              center={[zone.lat, zone.lng]}
              radius={zone.radiusM}
              pathOptions={{
                color: strokeColor,
                fillColor,
                fillOpacity: 0.16,
                weight: 2,
              }}
            >
              <Popup>
                <strong>{zone.name}</strong> (원형 구역)
                <br />
                반경: {zone.radiusM}m
                {zone.speedLimitKph !== null
                  ? ` · 제한 ${zone.speedLimitKph}km/h`
                  : ""}
                {zone.stopRequired ? " · 정지 확인 구역" : ""}
                {zone.note ? (
                  <>
                    <br />
                    {zone.note}
                  </>
                ) : null}
              </Popup>
            </Circle>
          );
        })}

        {draftZone && draftZone.shape === "line" && draftZone.points && draftZone.points.length > 0 && (
          <>
            {draftZone.points.length >= 2 && (
              <Polyline
                positions={draftZone.points.map((pt) => [pt.lat, pt.lng])}
                pathOptions={{
                  color: "#0891b2",
                  weight: Math.max(10, Math.min(26, draftZone.radiusM * 0.7)),
                  opacity: 0.22,
                  lineCap: "round",
                }}
              />
            )}
            <Polyline
              positions={draftZone.points.map((pt) => [pt.lat, pt.lng])}
              pathOptions={{
                color: "#0891b2",
                weight: 4,
                dashArray: "7 5",
              }}
            />
            {draftZone.points.map((pt, idx) => (
              <CircleMarker
                key={`zone-draft-${idx}`}
                center={[pt.lat, pt.lng]}
                radius={5}
                pathOptions={{ color: "#0891b2", fillOpacity: 1 }}
              >
                <Popup>주의시설 기준점 {idx + 1}</Popup>
              </CircleMarker>
            ))}
          </>
        )}

        {draftZone &&
          draftZone.shape !== "line" &&
          typeof draftZone.lat === "number" &&
          typeof draftZone.lng === "number" && (
            <Circle
              center={[draftZone.lat, draftZone.lng]}
              radius={draftZone.radiusM}
              pathOptions={{
                color: "#0891b2",
                fillColor: "#06b6d4",
                fillOpacity: 0.2,
                dashArray: "6 4",
                weight: 2,
              }}
            />
          )}

        {sections.map((section) => (
          <Polyline
            key={section.id}
            positions={section.points.map((point) => [point.lat, point.lng])}
            pathOptions={{
              color: section.enabled ? "#6336ef" : "#94a3b8",
              weight: 6,
              opacity: 0.8,
            }}
          >
            <Popup>
              <strong>{section.name}</strong>
              <br />
              전체 폭: {section.widthM}m
              <br />
              속도 참고값: {section.speedReferenceKph}km/h
            </Popup>
          </Polyline>
        ))}

        {processedTracks.map((track) => {
          const first = track.cleanSamples.find(hasGps);
          const last = [...track.cleanSamples].reverse().find(hasGps);
          return (
            <Fragment key={track.id}>
              {track.segments.map((seg, segIdx) => (
                <Polyline
                  key={`${track.id}-seg-${segIdx}`}
                  positions={seg.filter(hasGps).map((s) => [s.lat, s.lng])}
                  pathOptions={{
                    color: track.color,
                    weight: 4,
                    opacity: 0.85,
                  }}
                >
                  <Popup>{track.label}</Popup>
                </Polyline>
              ))}

              {first && (
                <CircleMarker
                  center={[first.lat, first.lng]}
                  radius={6}
                  pathOptions={{ color: "#15803d", fillOpacity: 1 }}
                >
                  <Popup>{track.label} · 출발</Popup>
                </CircleMarker>
              )}

              {last && (
                <CircleMarker
                  center={[last.lat, last.lng]}
                  radius={6}
                  pathOptions={{ color: "#2563eb", fillOpacity: 1 }}
                >
                  <Popup>{track.label} · 도착</Popup>
                </CircleMarker>
              )}
            </Fragment>
          );
        })}

        <Polyline
          positions={draft.map((point) => [point.lat, point.lng])}
          pathOptions={{
            color: "#0891b2",
            weight: 4,
            dashArray: "8 6",
          }}
        />

        {draft.map((point, index) => (
          <CircleMarker
            key={index}
            center={[point.lat, point.lng]}
            radius={5}
            pathOptions={{ color: "#0891b2", fillOpacity: 1 }}
          >
            <Popup>구간 기준점 {index + 1}</Popup>
          </CircleMarker>
        ))}

        {riskSegments.map((segment) => (
          <Polyline
            key={segment.id}
            positions={segment.points.map((point) => [point.lat, point.lng])}
            pathOptions={{
              color: segment.color ?? "#2563eb",
              weight: 8,
              opacity: 0.9,
            }}
          >
            <Popup>
              <strong>{segment.title}</strong>
              <br />
              {segment.description}
            </Popup>
          </Polyline>
        ))}

        {riskMarkers.map((marker) => (
          <CircleMarker
            key={marker.id}
            center={[marker.lat, marker.lng]}
            radius={9}
            pathOptions={{
              color: marker.color ?? "#b91c1c",
              fillColor: marker.color ?? "#ef4444",
              fillOpacity: 0.9,
              weight: 2,
            }}
          >
            <Popup>
              <strong>{marker.title}</strong>
              <br />
              {marker.description}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}