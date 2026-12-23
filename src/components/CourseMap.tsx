"use client";

import { useEffect } from "react";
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
  type Coordinate,
  type CourseSection,
  type DrivingSample,
} from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";

// 첨부 화면에 표시된 좌표를 초기 중심으로 사용합니다.
// 실제 교육장 위치·경계·주행 코스는 현장 좌표와 대조해야 합니다.
const INITIAL_CENTER: [number, number] = [37.2312, 126.7798];

type Props = {
  sections: CourseSection[];
  zones?: DetailZone[];
  draftZone?: { lat: number; lng: number; radiusM: number } | null;
  draft: Coordinate[];
  drawing: boolean;
  samples: DrivingSample[];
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

function FocusPoint({
  point,
}: {
  point?: Coordinate | null;
}) {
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
  samples,
  fitRequest,
}: {
  samples: DrivingSample[];
  fitRequest: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (fitRequest === 0) return;

    const points = samples
      .filter(hasGps)
      .map((sample): [number, number] => [sample.lat, sample.lng]);

    if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), {
        padding: [35, 35],
        maxZoom: 18,
      });
    }
  }, [map, samples, fitRequest]);

  return null;
}

export default function CourseMap({
  sections,
  zones = [],
  draftZone = null,
  draft,
  drawing,
  samples,
  fitRequest,
  onMapClick,
  riskMarkers = [],
  riskSegments = [],
  focusPoint,
}: Props) {
  // GPS가 없는 지점에서 선을 끊어, 누락 구간을 실제 경로처럼 연결하지 않습니다.
  const tracks: [number, number][][] = [];
  let currentTrack: [number, number][] = [];

  for (const sample of samples) {
    if (hasGps(sample)) {
      currentTrack.push([sample.lat, sample.lng]);
    } else if (currentTrack.length > 0) {
      tracks.push(currentTrack);
      currentTrack = [];
    }
  }

  if (currentTrack.length > 0) tracks.push(currentTrack);

  const gpsSamples = samples.filter(hasGps);
  const first = gpsSamples[0];
  const last = gpsSamples[gpsSamples.length - 1];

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
        <FitMeasurement samples={samples} fitRequest={fitRequest} />
        <FocusPoint point={focusPoint} />

        {zones.map((zone) => (
          <Circle
            key={zone.id}
            center={[zone.lat, zone.lng]}
            radius={zone.radiusM}
            pathOptions={{
              color: zone.stopRequired ? "#d97706" : "#2563eb",
              fillColor: zone.stopRequired ? "#f59e0b" : "#3b82f6",
              fillOpacity: 0.16,
              weight: 2,
            }}
          >
            <Popup>
              <strong>{zone.name}</strong>
              <br />
              반경: {zone.radiusM}m
              {zone.speedLimitKph !== null ? ` · 제한 ${zone.speedLimitKph}km/h` : ""}
              {zone.stopRequired ? " · 정지 확인 구역" : ""}
              {zone.note ? <><br />{zone.note}</> : null}
            </Popup>
          </Circle>
        ))}

        {draftZone && (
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

        {tracks.map((track, index) => (
          <Polyline
            key={index}
            positions={track}
            pathOptions={{
              color: "#f97316",
              weight: 4,
              opacity: 0.85,
            }}
          />
        ))}

        {first && (
          <CircleMarker
            center={[first.lat, first.lng]}
            radius={7}
            pathOptions={{ color: "#15803d", fillOpacity: 1 }}
          >
            <Popup>첫 GPS 샘플</Popup>
          </CircleMarker>
        )}

        {last && (
          <CircleMarker
            center={[last.lat, last.lng]}
            radius={7}
            pathOptions={{ color: "#2563eb", fillOpacity: 1 }}
          >
            <Popup>마지막 GPS 샘플</Popup>
          </CircleMarker>
        )}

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
        <FocusPoint point={focusPoint} />
      </MapContainer>
    </div>
  );
}