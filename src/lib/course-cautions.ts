import {
  distanceToRoute,
  hasGps,
  type Coordinate,
  type CourseSection,
  type Measurement,
} from "@/lib/driving";

export const CAUTION_TYPES = [
  { id: "roundabout", label: "회전교차로" },
  { id: "stop-line", label: "정지선" },
  { id: "bus-stop", label: "버스정류장" },
  { id: "construction", label: "공사구간" },
  { id: "other", label: "기타" },
] as const;

export type CautionType = (typeof CAUTION_TYPES)[number]["id"];

export type CourseCaution = {
  id: string;
  sectionId: string;
  type: CautionType;
  name: string;

  lat: number;
  lng: number;
  points?: Coordinate[];
  radiusM: number;

  // 법정 제한속도와 별개인 교육용 참고값
  advisorySpeedKph: number | null;
  note: string;

  speedLimitKph?: number | null;
  stopRequired?: boolean;
  stopSpeedThresholdKph?: number;
  minimumStopSeconds?: number;
};

export type CautionVisit = {
  id: string;
  cautionId: string;
  cautionName: string;
  sectionName: string;

  firstObservedAt: string;
  lastObservedAt: string;
  sampleCount: number;

  maxRecordedSpeedKph: number | null;
  aboveAdvisorySampleCount: number;

  lat: number;
  lng: number;
};

export function cautionTypeLabel(type: CautionType) {
  return CAUTION_TYPES.find((item) => item.id === type)?.label ?? "기타";
}

export function isCourseCaution(value: unknown): value is CourseCaution {
  if (typeof value !== "object" || value === null) return false;

  const item = value as Partial<CourseCaution>;

  return (
    typeof item.id === "string" &&
    typeof item.sectionId === "string" &&
    CAUTION_TYPES.some((type) => type.id === item.type) &&
    typeof item.name === "string" &&
    item.name.trim().length > 0 &&
    typeof item.note === "string" &&
    typeof item.lat === "number" &&
    Number.isFinite(item.lat) &&
    Math.abs(item.lat) <= 90 &&
    typeof item.lng === "number" &&
    Number.isFinite(item.lng) &&
    Math.abs(item.lng) <= 180 &&
    typeof item.radiusM === "number" &&
    Number.isFinite(item.radiusM) &&
    item.radiusM > 0 &&
    (item.points === undefined ||
      (Array.isArray(item.points) &&
        item.points.length >= 2 &&
        item.points.every((point) =>
          typeof point.lat === "number" &&
          typeof point.lng === "number" &&
          Number.isFinite(point.lat) &&
          Number.isFinite(point.lng)))) &&
    (item.advisorySpeedKph === null ||
      (typeof item.advisorySpeedKph === "number" &&
        Number.isFinite(item.advisorySpeedKph) &&
        item.advisorySpeedKph > 0))
  );
}

function distanceM(a: Coordinate, b: Coordinate) {
  const radians = Math.PI / 180;
  const radius = 6371000;

  const x =
    (b.lng - a.lng) *
    radians *
    Math.cos(((a.lat + b.lat) / 2) * radians);

  const y = (b.lat - a.lat) * radians;

  return Math.hypot(x, y) * radius;
}

function distanceToSegmentM(point: Coordinate, start: Coordinate, end: Coordinate) {
  const dx = end.lng - start.lng;
  const dy = end.lat - start.lat;

  if (dx === 0 && dy === 0) return distanceM(point, start);

  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.lng - start.lng) * dx + (point.lat - start.lat) * dy) /
        (dx * dx + dy * dy),
    ),
  );

  return distanceM(point, {
    lat: start.lat + t * dy,
    lng: start.lng + t * dx,
  });
}

export function analyzeCautionVisits(
  measurement: Measurement,
  sections: CourseSection[],
  cautions: CourseCaution[],
  options: {
    maxGapSeconds: number;
    maxGpsAccuracyM: number;
    requireGpsAccuracy: boolean;
  },
): CautionVisit[] {
  const visits: CautionVisit[] = [];

  for (const caution of cautions) {
    const section = sections.find(
      (item) => item.id === caution.sectionId && item.enabled,
    );

    if (!section || section.points.length < 2) continue;

    let current: CautionVisit | null = null;
    let previousIndex = -1;

    function finish() {
      if (current) visits.push(current);
      current = null;
      previousIndex = -1;
    }

    measurement.samples.forEach((sample, index) => {
      const accuracy = sample.gpsAccuracyM;

      const accuracyValid =
        accuracy === undefined || accuracy === null
          ? !options.requireGpsAccuracy
          : Number.isFinite(accuracy) &&
            accuracy >= 0 &&
            accuracy <= options.maxGpsAccuracyM;

      const cautionDistance =
        caution.points?.length === 2
          ? distanceToSegmentM(
              { lat: sample.lat!, lng: sample.lng! },
              caution.points[0],
              caution.points[1],
            )
          : distanceM(
              { lat: sample.lat!, lng: sample.lng! },
              caution,
            );

      const eligible =
        hasGps(sample) &&
        accuracyValid &&
        distanceToRoute(sample, section.points) <= section.widthM / 2 &&
        cautionDistance <= caution.radiusM;

      if (!eligible) {
        finish();
        return;
      }

      const gap =
        current === null
          ? 0
          : (Date.parse(sample.timestamp) -
              Date.parse(current.lastObservedAt)) /
            1000;

      if (
        current &&
        (previousIndex !== index - 1 ||
          gap <= 0 ||
          gap > options.maxGapSeconds)
      ) {
        finish();
      }

      if (!current) {
        current = {
          id: `${caution.id}-${index}`,
          cautionId: caution.id,
          cautionName: caution.name,
          sectionName: section.name,
          firstObservedAt: sample.timestamp,
          lastObservedAt: sample.timestamp,
          sampleCount: 0,
          maxRecordedSpeedKph: null,
          aboveAdvisorySampleCount: 0,
          lat: sample.lat!,
          lng: sample.lng!,
        };
      }

      current.lastObservedAt = sample.timestamp;
      current.sampleCount += 1;

      if (sample.speedKph !== null) {
        current.maxRecordedSpeedKph =
          current.maxRecordedSpeedKph === null
            ? sample.speedKph
            : Math.max(current.maxRecordedSpeedKph, sample.speedKph);

        if (
          caution.advisorySpeedKph !== null &&
          sample.speedKph > caution.advisorySpeedKph
        ) {
          current.aboveAdvisorySampleCount += 1;
        }
      }

      previousIndex = index;
    });

    finish();
  }

  return visits.sort(
    (a, b) =>
      Date.parse(a.firstObservedAt) - Date.parse(b.firstObservedAt),
  );
}