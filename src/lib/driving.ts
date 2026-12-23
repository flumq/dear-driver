import {
  readRecorderStudent,
  studentKey,
} from "@/lib/assessment/identity";

export type Coordinate = {
  lat: number;
  lng: number;
};

export type DrivingSample = {
  timestamp: string;

  speedKph: number | null;
  rpm: number | null;
  brakePressed: boolean | null;

  lat: number | null;
  lng: number | null;

  headingDeg?: number | null;
  gpsAccuracyM?: number | null;
};

export type Measurement = {
  schemaVersion: "1.0";
  sessionId: string;
  participantCode: string;

  // 주행 앱이 세션 시작 시 저장하는 교육생 식별. 별도 코드는 쓰지 않습니다.
  cohortId?: string;
  studentNumber?: string;

  samples: DrivingSample[];

  // 선택 메타데이터
  name?: string;

  metadata?: {
    source: "smartphone-gps" | "vehicle-device" | "simulation" | "unknown";
    speedSource: "gps" | "obd" | "unknown";
    headingSource: "measured" | "unknown";

    originalTimeZone: "explicit" | "assumed-Asia/Seoul" | "mixed";

    importedAt: string;
  };
};


export type CourseSection = {
  id: string;
  name: string;
  widthM: number;
  speedReferenceKph: number;
  enabled: boolean;
  points: Coordinate[];
};

export const observationItems = [
  { id: "stop", label: "원거리·근거리 정차 위치", max: 10 },
  { id: "parking", label: "기어 중립 및 주차브레이크 체결", max: 10 },
  { id: "indicator", label: "방향지시등 점등", max: 10 },
  { id: "door", label: "개문 정차·발차·승하차 개폐", max: 10 },
  { id: "gaze", label: "시선처리", max: 20 },
] as const;

export const defaultObservation = [10, 5, 10, 5, 15];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optionalNumber(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value === undefined || value === null) return null;

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${field} 값의 형식 또는 범위를 확인해주세요.`);
  }

  return value;
}

export function parseMeasurement(raw: unknown): Measurement {
  const recorder = readRecorderStudent(raw);
  const explicitCode =
    isObject(raw) && typeof raw.participantCode === "string"
      ? raw.participantCode.trim()
      : "";
  const linkedCode = recorder ? studentKey(recorder) : "";

  if (linkedCode && explicitCode && linkedCode !== explicitCode) {
    throw new Error(
      "파일의 교육기수·교육생번호와 기록된 식별값이 서로 다릅니다.",
    );
  }

  const participantCode = linkedCode || explicitCode;

  if (
    !isObject(raw) ||
    raw.schemaVersion !== "1.0" ||
    typeof raw.sessionId !== "string" ||
    !raw.sessionId.trim() ||
    !participantCode ||
    !Array.isArray(raw.samples) ||
    raw.samples.length === 0
  ) {
    throw new Error(
      "schemaVersion, 세션 정보, 교육기수, 교육생번호, samples 배열을 확인해주세요.",
    );
  }

  let previousTime = -Infinity;

  const samples = raw.samples.map((value, index): DrivingSample => {
    if (!isObject(value) || typeof value.timestamp !== "string") {
      throw new Error(`${index + 1}번째 샘플의 시각이 올바르지 않습니다.`);
    }

    const time = Date.parse(value.timestamp);

    if (!Number.isFinite(time) || time < previousTime) {
      throw new Error("측정 시각은 유효하며 시간순으로 정렬되어야 합니다.");
    }

    previousTime = time;

    const lat = optionalNumber(value.lat, "위도", -90, 90);
    const lng = optionalNumber(value.lng, "경도", -180, 180);

    if ((lat === null) !== (lng === null)) {
      throw new Error("위도와 경도는 함께 입력하거나 모두 null로 지정해주세요.");
    }

    if (
      value.brakePressed !== undefined &&
      value.brakePressed !== null &&
      typeof value.brakePressed !== "boolean"
    ) {
      throw new Error("brakePressed는 true, false 또는 null이어야 합니다.");
    }

    return {
  timestamp: value.timestamp,
  speedKph: optionalNumber(value.speedKph,"차속",0,Number.MAX_VALUE,),
  rpm: optionalNumber(value.rpm, "RPM", 0, Number.MAX_VALUE),
  brakePressed:
    typeof value.brakePressed === "boolean" ? value.brakePressed : null,lat,lng,
  // 추가
  headingDeg: optionalNumber(value.headingDeg, "방위각", 0, 359.999999),
  gpsAccuracyM: optionalNumber(
    value.gpsAccuracyM,
    "GPS 정확도",0,Number.MAX_VALUE,
  ),};});

  return {
    schemaVersion: "1.0",
    sessionId: raw.sessionId,
    participantCode,
    ...(recorder ?? {}),
    samples,
  };
}

export function hasGps(
  sample: DrivingSample,
): sample is DrivingSample & Coordinate {
  return sample.lat !== null && sample.lng !== null;
}

/**
 * 교육장처럼 좁은 지역에서 사용하는 평면 근사 계산입니다.
 * 기준점 주변의 위경도를 미터 단위로 변환합니다.
 */
function toLocalMeters(point: Coordinate, origin: Coordinate) {
  const radius = 6371000;
  const radians = Math.PI / 180;

  return {
    x:
      (point.lng - origin.lng) *
      radians *
      radius *
      Math.cos(origin.lat * radians),
    y: (point.lat - origin.lat) * radians * radius,
  };
}

function distanceToSegment(
  point: Coordinate,
  start: Coordinate,
  end: Coordinate,
) {
  const p = toLocalMeters(point, start);
  const b = toLocalMeters(end, start);
  const lengthSquared = b.x * b.x + b.y * b.y;

  if (lengthSquared === 0) return Math.hypot(p.x, p.y);

  const projection = Math.max(
    0,
    Math.min(1, (p.x * b.x + p.y * b.y) / lengthSquared),
  );

  return Math.hypot(
    p.x - projection * b.x,
    p.y - projection * b.y,
  );
}

export function distanceToRoute(
  point: Coordinate,
  route: Coordinate[],
): number {
  if (route.length < 2) return Infinity;

  let minimum = Infinity;

  for (let index = 1; index < route.length; index += 1) {
    minimum = Math.min(
      minimum,
      distanceToSegment(point, route[index - 1], route[index]),
    );
  }

  return minimum;
}

export function routeLengthM(points: Coordinate[]) {
  let length = 0;

  for (let index = 1; index < points.length; index += 1) {
    const vector = toLocalMeters(points[index], points[index - 1]);
    length += Math.hypot(vector.x, vector.y);
  }

  return length;
}

export function inspectGps(
  measurement: Measurement,
  sections: CourseSection[],
) {
  const enabledSections = sections.filter(
    (section) => section.enabled && section.points.length >= 2,
  );

  const gpsSamples = measurement.samples.filter(hasGps);

  let insideCount = 0;
  let aboveReferenceCount = 0;

  for (const sample of gpsSamples) {
    const matchingSections = enabledSections.filter(
      (section) =>
        distanceToRoute(sample, section.points) <= section.widthM / 2,
    );

    if (matchingSections.length > 0) {
      insideCount += 1;
    }

    // 겹치는 구간이 있다면, 해당 구간 중 가장 낮은 참고값을 사용합니다.
    if (
      matchingSections.length > 0 &&
      sample.speedKph !== null &&
      sample.speedKph >
        Math.min(
          ...matchingSections.map((section) => section.speedReferenceKph),
        )
    ) {
      aboveReferenceCount += 1;
    }
  }

  return {
    totalCount: measurement.samples.length,
    gpsCount: gpsSamples.length,
    missingGpsCount: measurement.samples.length - gpsSamples.length,
    enabledSectionCount: enabledSections.length,
    insideCount,
    outsideCount: gpsSamples.length - insideCount,
    aboveReferenceCount,
  };
}

export function downloadJson(filename: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], {
      type: "application/json",
    }),
  );

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}