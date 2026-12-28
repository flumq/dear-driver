import {
  distanceToRoute,
  hasGps,
  type Coordinate,
  type CourseSection,
  type DrivingSample,
  type Measurement,
} from "@/lib/driving";

export type GlobalRiskType =
  | "speeding"
  | "longSpeeding"
  | "rapidAcceleration"
  | "rapidStart"
  | "rapidDeceleration"
  | "rapidStop"
  | "rapidLeftTurn"
  | "rapidRightTurn"
  | "rapidUTurn"
  | "rapidLaneChange"
  | "comfortBrake"
  | "comfortAccel"
  | "comfortCorner";

export type Risk10Type =
  | "speeding"
  | "longSpeeding"
  | "rapidAcceleration"
  | "rapidStart"
  | "rapidDeceleration"
  | "rapidStop"
  | "rapidLeftTurn"
  | "rapidRightTurn"
  | "rapidUTurn"
  | "rapidLaneChange";

export type RiskCategory = "risk10" | "comfort";
export type RiskSeverity = "danger" | "caution";

export type DetailZone = {
  id: string;
  name: string;

  type:
    | "bus-stop"
    | "stop-line"
    | "school-zone"
    | "roundabout"
    | "construction"
    | "other";

  shape?: "circle" | "line";
  points?: Coordinate[];

  lat: number;
  lng: number;
  radiusM: number;

  speedLimitKph: number | null;

  stopRequired: boolean;
  stopSpeedThresholdKph: number;
  minimumStopSeconds: number;

  note: string;
};

export function isPointInDetailZone(
  point: Coordinate,
  zone: DetailZone,
): boolean {
  if (zone.shape === "line" && Array.isArray(zone.points) && zone.points.length >= 2) {
    return distanceToRoute(point, zone.points) <= zone.radiusM;
  }
  return distanceM(point, zone) <= zone.radiusM;
}

export type GlobalRiskEvent = {
  id: string;
  type: GlobalRiskType;
  category: RiskCategory;
  severity: RiskSeverity;
  name: string;

  startedAt: string;
  endedAt: string;
  offsetStartSec: number;
  offsetEndSec: number;
  durationSeconds: number;

  peakValue: number;
  unit: string;

  startSpeedKph: number | null;
  endSpeedKph: number | null;
  minSpeedKph: number | null;
  maxSpeedKph: number | null;
  speedDeltaKph: number | null;
  speedDeltaPct: number | null;
  maxAccelKphPerSec: number | null;
  maxDecelKphPerSec: number | null;
  headingChangeDeg: number | null;
  speedLimitAtPeakKph: number | null;
  headingSource: "measured" | "gps-derived" | "none";

  // GPS가 없어도 이벤트는 생성됩니다.
  position: Coordinate | null;

  relatedPlaces: string[];
  description: string;
};

export type Risk10SummaryItem = {
  type: Risk10Type;
  label: string;
  criterion: string;
  count: number;
  maxMeasuredLabel: string;
  status: "검출" | "미검출" | "판단보류";
  basisNote: string;
};

export type DrivingMetrics = {
  sampleCount: number;
  validGpsCount: number;
  durationSeconds: number;
  movingDurationSeconds: number;
  totalDistanceM: number;
  stopCount: number;
  avgMovingSpeedKph: number | null;
  maxSpeedKph: number | null;
  maxAccelKphPerSec: number | null;
  maxDecelKphPerSec: number | null;
  harshRatioPct: number;
  smoothnessScore: number | null;
  headingSource: "measured" | "gps-derived" | "none";
};

export type StopObservation = {
  id: string;
  zoneName: string;

  startedAt: string;
  endedAt: string;

  status:
    | "설정상 정지 관측"
    | "정지 미확인"
    | "데이터 부족";

  note: string;
  position: Coordinate;
};

export type AnalysisSettings = {
  defaultSpeedLimitKph: number | null;
  maxGapSeconds: number;
  maxGpsAccuracyM: number;

  // 속도 구간 설정은 선택 사항
  sectionSpeedLimits: Record<string, number | null>;
};

export type GlobalAnalysisResult = {
  events: GlobalRiskEvent[];
  comfortEvents: GlobalRiskEvent[];
  risk10Summary: Risk10SummaryItem[];
  metrics: DrivingMetrics;
  stopObservations: StopObservation[];
  notes: string[];
};

const names: Record<GlobalRiskType, string> = {
  speeding: "과속",
  longSpeeding: "장기과속",
  rapidAcceleration: "급가속",
  rapidStart: "급출발",
  rapidDeceleration: "급감속",
  rapidStop: "급정지",
  rapidLeftTurn: "급좌회전",
  rapidRightTurn: "급우회전",
  rapidUTurn: "급U턴",
  rapidLaneChange: "급진로변경",
  comfortBrake: "강한 감속·제동 주의",
  comfortAccel: "강한 가속·출발 주의",
  comfortCorner: "선회 중 속도 조절 주의",
};

const risk10Order: {
  type: Risk10Type;
  label: string;
  criterion: string;
}[] = [
  { type: "speeding", label: "과속", criterion: "제한속도 +20km/h 초과" },
  { type: "longSpeeding", label: "장기과속", criterion: "제한속도 +20km/h 초과 180초 이상" },
  { type: "rapidAcceleration", label: "급가속", criterion: "6km/h 이상에서 +6(km/h)/s 이상" },
  { type: "rapidStart", label: "급출발", criterion: "5km/h 이하에서 +8(km/h)/s 이상" },
  { type: "rapidDeceleration", label: "급감속", criterion: "감속 후 6km/h 이상, -9(km/h)/s 이하" },
  { type: "rapidStop", label: "급정지", criterion: "감속 후 5km/h 이하, -9(km/h)/s 이하" },
  { type: "rapidLeftTurn", label: "급좌회전", criterion: "4초 내 좌회전 60~120° (25km/h↑)" },
  { type: "rapidRightTurn", label: "급우회전", criterion: "4초 내 우회전 60~120° (25km/h↑)" },
  { type: "rapidUTurn", label: "급U턴", criterion: "8초 내 회전 160~180° (20km/h↑)" },
  { type: "rapidLaneChange", label: "급진로변경", criterion: "5초 내 S자 방위각 변화 (30km/h↑·추정)" },
];

function seconds(a: DrivingSample, b: DrivingSample) {
  return (Date.parse(b.timestamp) - Date.parse(a.timestamp)) / 1000;
}

function distanceM(a: Coordinate, b: Coordinate) {
  const rad = Math.PI / 180;

  return (
    Math.hypot(
      (b.lng - a.lng) *
        rad *
        Math.cos(((a.lat + b.lat) / 2) * rad),
      (b.lat - a.lat) * rad,
    ) * 6371000
  );
}

function bearingDeg(from: Coordinate, to: Coordinate) {
  const rad = Math.PI / 180;
  const lat1 = from.lat * rad;
  const lat2 = to.lat * rad;
  const dLon = (to.lng - from.lng) * rad;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function angleDifference(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

function validHeadingValue(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 360;
}

function usablePosition(
  sample: DrivingSample,
  maxAccuracyM: number,
): Coordinate | null {
  if (!hasGps(sample)) return null;

  // 정확도가 명시되어 있고 임계값을 초과하면 상세구역·방위각 산출에서 제외
  if (
    typeof sample.gpsAccuracyM === "number" &&
    Number.isFinite(sample.gpsAccuracyM) &&
    (sample.gpsAccuracyM > maxAccuracyM || sample.gpsAccuracyM < 0)
  ) {
    return null;
  }

  return { lat: sample.lat, lng: sample.lng };
}

/**
 * 실제 방위각(headingDeg)이 없는 스마트폰 GPS 기록의 경우,
 * 연속된 유효 좌표(최소 2m 이동, 정확도 양호, 속도 >= 5km/h)에서 진행 방위각을 계산합니다.
 */
function resolveHeadings(
  samples: DrivingSample[],
  positions: (Coordinate | null)[],
  maxGapSeconds: number,
): {
  headings: (number | null)[];
  source: "measured" | "gps-derived" | "none";
} {
  const hasMeasured = samples.some((sample) => validHeadingValue(sample.headingDeg));
  if (hasMeasured) {
    return {
      headings: samples.map((sample) =>
        validHeadingValue(sample.headingDeg) ? sample.headingDeg : null,
      ),
      source: "measured",
    };
  }

  const derived: (number | null)[] = samples.map(() => null);
  let lastValidAnchorIndex = -1;
  let derivedCount = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const pos = positions[i];
    const speed = samples[i].speedKph;

    if (!pos || (speed !== null && speed < 4)) {
      lastValidAnchorIndex = -1;
      continue;
    }

    if (lastValidAnchorIndex >= 0) {
      const gap = seconds(samples[lastValidAnchorIndex], samples[i]);
      const prevPos = positions[lastValidAnchorIndex];

      if (gap > maxGapSeconds * 2 || !prevPos) {
        lastValidAnchorIndex = i;
        continue;
      }

      const d = distanceM(prevPos, pos);
      if (d >= 2.0) {
        derived[i] = bearingDeg(prevPos, pos);
        derivedCount += 1;
        lastValidAnchorIndex = i;
      }
    } else {
      lastValidAnchorIndex = i;
    }
  }

  return {
    headings: derived,
    source: derivedCount > 0 ? "gps-derived" : "none",
  };
}

function computeDrivingMetrics(
  samples: DrivingSample[],
  positions: (Coordinate | null)[],
  accelerations: (number | null)[],
  headingSource: "measured" | "gps-derived" | "none",
  maxGapSeconds: number,
): DrivingMetrics {
  const firstTime = samples[0] ? Date.parse(samples[0].timestamp) : 0;
  const lastTime = samples[samples.length - 1]
    ? Date.parse(samples[samples.length - 1].timestamp)
    : 0;

  let totalDistanceM = 0;
  let movingDurationSeconds = 0;
  let movingSpeedWeighted = 0;
  let maxSpeedKph: number | null = null;
  let maxAccelKphPerSec: number | null = null;
  let maxDecelKphPerSec: number | null = null;
  let harshSeconds = 0;
  let validAccelSeconds = 0;

  let stopCount = 0;
  let inStop = false;
  let stopStartSec = 0;
  let hasMoved = false;

  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    const speed = sample.speedKph;

    if (speed !== null) {
      maxSpeedKph = maxSpeedKph === null ? speed : Math.max(maxSpeedKph, speed);
      if (speed >= 3) hasMoved = true;

      if (hasMoved && speed <= 1.0) {
        if (!inStop) {
          inStop = true;
          stopStartSec = Date.parse(sample.timestamp) / 1000;
        }
      } else if (inStop && speed > 2.0) {
        const stopDur = Date.parse(sample.timestamp) / 1000 - stopStartSec;
        if (stopDur >= 2) stopCount += 1;
        inStop = false;
      }
    }

    if (i > 0) {
      const dt = seconds(samples[i - 1], sample);
      if (dt > 0 && dt <= maxGapSeconds) {
        const prevPos = positions[i - 1];
        const currPos = positions[i];
        if (prevPos && currPos) {
          const d = distanceM(prevPos, currPos);
          // GPS 튀는 값 필터 (1초당 45m = 162km/h 이상 제외)
          if (d / dt <= 45) {
            totalDistanceM += d;
          }
        }

        if (speed !== null && speed >= 2) {
          movingDurationSeconds += dt;
          movingSpeedWeighted += speed * dt;
        }

        const acc = accelerations[i];
        if (acc !== null && speed !== null && (speed >= 2 || (samples[i - 1].speedKph ?? 0) >= 2)) {
          maxAccelKphPerSec =
            maxAccelKphPerSec === null ? acc : Math.max(maxAccelKphPerSec, acc);
          maxDecelKphPerSec =
            maxDecelKphPerSec === null ? acc : Math.min(maxDecelKphPerSec, acc);

          validAccelSeconds += dt;
          if (Math.abs(acc) >= 4.5) {
            harshSeconds += dt;
          }
        }
      }
    }
  }

  if (inStop && samples.length > 0) {
    const endDur = Date.parse(samples[samples.length - 1].timestamp) / 1000 - stopStartSec;
    if (endDur >= 2) stopCount += 1;
  }

  const harshRatioPct =
    validAccelSeconds > 0 ? Number(((harshSeconds / validAccelSeconds) * 100).toFixed(1)) : 0;

  // 교육 참고용 가감속 완만성 (100 - 큰 속도변화 비율 * 3, 범위 0~100)
  const smoothnessScore =
    validAccelSeconds > 0
      ? Math.max(0, Math.min(100, Math.round(100 - harshRatioPct * 2.5)))
      : null;

  return {
    sampleCount: samples.length,
    validGpsCount: positions.filter(Boolean).length,
    durationSeconds: Math.max(0, Number(((lastTime - firstTime) / 1000).toFixed(1))),
    movingDurationSeconds: Number(movingDurationSeconds.toFixed(1)),
    totalDistanceM: Number(totalDistanceM.toFixed(1)),
    stopCount,
    avgMovingSpeedKph:
      movingDurationSeconds > 0
        ? Number((movingSpeedWeighted / movingDurationSeconds).toFixed(1))
        : null,
    maxSpeedKph: maxSpeedKph !== null ? Number(maxSpeedKph.toFixed(1)) : null,
    maxAccelKphPerSec:
      maxAccelKphPerSec !== null ? Number(maxAccelKphPerSec.toFixed(2)) : null,
    maxDecelKphPerSec:
      maxDecelKphPerSec !== null ? Number(maxDecelKphPerSec.toFixed(2)) : null,
    harshRatioPct,
    smoothnessScore,
    headingSource,
  };
}

export function analyzeGlobalDriving(
  measurement: Measurement,
  sections: CourseSection[],
  zones: DetailZone[],
  settings: AnalysisSettings,
): GlobalAnalysisResult {
  const samples = measurement.samples;
  const sessionStartMs = samples[0] ? Date.parse(samples[0].timestamp) : 0;

  const events: GlobalRiskEvent[] = [];
  const comfortEvents: GlobalRiskEvent[] = [];
  const stopObservations: StopObservation[] = [];
  const notes = new Set<string>();

  const positions = samples.map((sample) =>
    usablePosition(sample, settings.maxGpsAccuracyM),
  );

  const { headings, source: headingSource } = resolveHeadings(
    samples,
    positions,
    settings.maxGapSeconds,
  );

  const contexts = positions.map((position) => {
    if (!position) {
      return {
        sections: [] as CourseSection[],
        zones: [] as DetailZone[],
      };
    }

    return {
      sections: sections.filter(
        (section) =>
          section.enabled &&
          section.points.length >= 2 &&
          distanceToRoute(position, section.points) <= section.widthM / 2,
      ),

      zones: zones.filter((zone) => isPointInDetailZone(position, zone)),
    };
  });

  const limits = contexts.map((context) => {
    const zoneLimits = context.zones
      .map((zone) => zone.speedLimitKph)
      .filter((value): value is number => value !== null);

    const sectionLimits = context.sections
      .map((section) => settings.sectionSpeedLimits[section.id])
      .filter(
        (value): value is number =>
          typeof value === "number" &&
          Number.isFinite(value) &&
          value > 0,
      );

    const candidates =
      zoneLimits.length > 0
        ? zoneLimits
        : sectionLimits.length > 0
          ? sectionLimits
          : settings.defaultSpeedLimitKph === null
            ? []
            : [settings.defaultSpeedLimitKph];

    const unique = [...new Set(candidates)];

    if (unique.length > 1) {
      notes.add("서로 다른 제한속도가 겹친 위치는 과속 판정을 보류했습니다.");
      return null;
    }

    return unique[0] ?? null;
  });

  function connected(index: number) {
    if (index < 1) return false;
    const gap = seconds(samples[index - 1], samples[index]);
    return gap > 0 && gap <= settings.maxGapSeconds;
  }

  const accelerations = samples.map((sample, index) => {
    if (
      !connected(index) ||
      sample.speedKph === null ||
      samples[index - 1].speedKph === null
    ) {
      return null;
    }

    return (
      (sample.speedKph - samples[index - 1].speedKph!) /
      seconds(samples[index - 1], sample)
    );
  });

  const metrics = computeDrivingMetrics(
    samples,
    positions,
    accelerations,
    headingSource,
    settings.maxGapSeconds,
  );

  function buildEvent(
    type: GlobalRiskType,
    category: RiskCategory,
    severity: RiskSeverity,
    startIndex: number,
    firstFlagIndex: number,
    lastIndex: number,
    values: number[],
    unit: string,
    description: string,
    headingChangeDeg: number | null = null,
  ): GlobalRiskEvent {
    const relatedPlaces = new Set<string>();
    let position: Coordinate | null = null;
    let peakValue = 0;
    let peakIndex = firstFlagIndex;

    const speedsInClip: number[] = [];
    let maxAcc: number | null = null;
    let maxDec: number | null = null;
    let limitAtPeak: number | null = null;

    for (let idx = startIndex; idx <= lastIndex; idx += 1) {
      for (const section of contexts[idx].sections) {
        relatedPlaces.add(section.name);
      }
      for (const zone of contexts[idx].zones) {
        relatedPlaces.add(zone.name);
      }
      if (positions[idx]) {
        if (!position || idx >= firstFlagIndex) position = positions[idx];
      }

      const spd = samples[idx].speedKph;
      if (spd !== null) speedsInClip.push(spd);

      const acc = accelerations[idx];
      if (acc !== null) {
        maxAcc = maxAcc === null ? acc : Math.max(maxAcc, acc);
        maxDec = maxDec === null ? acc : Math.min(maxDec, acc);
      }

      if (idx >= firstFlagIndex) {
        const val = Math.abs(values[idx] ?? 0);
        if (val >= peakValue) {
          peakValue = val;
          peakIndex = idx;
          limitAtPeak = limits[idx] ?? null;
          if (positions[idx]) position = positions[idx];
        }
      }
    }

    const startSpeed = samples[startIndex].speedKph;
    const endSpeed = samples[lastIndex].speedKph;
    const minSpeed = speedsInClip.length > 0 ? Math.min(...speedsInClip) : null;
    const maxSpeed = speedsInClip.length > 0 ? Math.max(...speedsInClip) : null;
    const speedDelta =
      startSpeed !== null && endSpeed !== null
        ? Number((endSpeed - startSpeed).toFixed(1))
        : null;
    const speedDeltaPct =
      speedDelta !== null && startSpeed !== null && startSpeed >= 1
        ? Number(((speedDelta / startSpeed) * 100).toFixed(1))
        : null;

    const startMs = Date.parse(samples[startIndex].timestamp);
    const endMs = Date.parse(samples[lastIndex].timestamp);

    return {
      id: `${type}-${firstFlagIndex}-${lastIndex}`,
      type,
      category,
      severity,
      name: names[type],
      startedAt: samples[startIndex].timestamp,
      endedAt: samples[lastIndex].timestamp,
      offsetStartSec: Math.max(0, Number(((startMs - sessionStartMs) / 1000).toFixed(1))),
      offsetEndSec: Math.max(0, Number(((endMs - sessionStartMs) / 1000).toFixed(1))),
      durationSeconds: Math.max(0, Number(((endMs - startMs) / 1000).toFixed(1))),
      peakValue: Number(peakValue.toFixed(2)),
      unit,
      startSpeedKph: startSpeed !== null ? Number(startSpeed.toFixed(1)) : null,
      endSpeedKph: endSpeed !== null ? Number(endSpeed.toFixed(1)) : null,
      minSpeedKph: minSpeed !== null ? Number(minSpeed.toFixed(1)) : null,
      maxSpeedKph: maxSpeed !== null ? Number(maxSpeed.toFixed(1)) : null,
      speedDeltaKph: speedDelta,
      speedDeltaPct,
      maxAccelKphPerSec: maxAcc !== null ? Number(maxAcc.toFixed(2)) : null,
      maxDecelKphPerSec: maxDec !== null ? Number(maxDec.toFixed(2)) : null,
      headingChangeDeg:
        headingChangeDeg !== null ? Number(headingChangeDeg.toFixed(1)) : null,
      speedLimitAtPeakKph: limitAtPeak,
      headingSource,
      position,
      relatedPlaces: [...relatedPlaces],
      description:
        peakIndex >= 0 && relatedPlaces.size > 0
          ? `${description} (${[...relatedPlaces].join(", ")})`
          : description,
    };
  }

  function emitGroups(
    target: GlobalRiskEvent[],
    type: GlobalRiskType,
    category: RiskCategory,
    severity: RiskSeverity,
    flags: boolean[],
    values: number[],
    unit: string,
    description: string,
    includePrevious = false,
    minimumSeconds = 0,
    headingByIndex?: (number | null)[],
  ) {
    let first = -1;
    let last = -1;

    function flush() {
      if (first < 0) return;

      const startIndex = includePrevious ? Math.max(0, first - 1) : first;
      const duration = seconds(samples[startIndex], samples[last]);

      if (duration >= minimumSeconds) {
        let bestHeading: number | null = null;
        if (headingByIndex) {
          for (let i = first; i <= last; i += 1) {
            const h = headingByIndex[i];
            if (h !== null && h !== undefined) {
              if (bestHeading === null || Math.abs(h) > Math.abs(bestHeading)) {
                bestHeading = h;
              }
            }
          }
        }

        target.push(
          buildEvent(
            type,
            category,
            severity,
            startIndex,
            first,
            last,
            values,
            unit,
            description,
            bestHeading,
          ),
        );
      }

      first = -1;
      last = -1;
    }

    for (let index = 0; index < flags.length; index += 1) {
      if (!flags[index]) {
        flush();
        continue;
      }

      if (first >= 0 && !connected(index)) {
        flush();
      }

      if (first < 0) first = index;
      last = index;
    }

    flush();
  }

  // ── 1 & 2. 과속 / 장기과속 ──
  const speeding = samples.map(
    (sample, index) =>
      limits[index] !== null &&
      sample.speedKph !== null &&
      sample.speedKph > limits[index]! + 20,
  );
  const speeds = samples.map((sample) => sample.speedKph ?? 0);

  emitGroups(
    events,
    "speeding",
    "risk10",
    "danger",
    speeding,
    speeds,
    "km/h",
    "적용 제한속도보다 20km/h 이상 초과한 주행 구간",
  );

  emitGroups(
    events,
    "longSpeeding",
    "risk10",
    "danger",
    speeding,
    speeds,
    "km/h",
    "적용 제한속도보다 20km/h 초과한 상태가 180초 이상 지속",
    false,
    180,
  );

  const accelValues = accelerations.map((value) => value ?? 0);

  // ── 3. 급가속 ──
  emitGroups(
    events,
    "rapidAcceleration",
    "risk10",
    "danger",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index - 1].speedKph! >= 6 &&
        value >= 6,
    ),
    accelValues,
    "(km/h)/s",
    "가속 직전 차속 6km/h 이상에서 초당 6km/h 이상 급가속",
    true,
  );

  // ── 4. 급출발 ──
  emitGroups(
    events,
    "rapidStart",
    "risk10",
    "danger",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index - 1].speedKph! <= 5 &&
        value >= 8,
    ),
    accelValues,
    "(km/h)/s",
    "정차/저속(5km/h 이하)에서 초당 8km/h 이상 급출발",
    true,
  );

  // ── 5. 급감속 ──
  emitGroups(
    events,
    "rapidDeceleration",
    "risk10",
    "danger",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index].speedKph! >= 6 &&
        value <= -9,
    ),
    accelValues,
    "(km/h)/s",
    "감속 후 차속 6km/h 이상에서 초당 9km/h 이상 급감속",
    true,
  );

  // ── 6. 급정지 ──
  emitGroups(
    events,
    "rapidStop",
    "risk10",
    "danger",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index].speedKph! <= 5 &&
        value <= -9,
    ),
    accelValues,
    "(km/h)/s",
    "감속 후 차속 5km/h 이하로 초당 9km/h 이상 급정지",
    true,
  );

  // ── 7 & 8 & 9. 급좌회전 / 급우회전 / 급U턴 ──
  function detectDirectionalTurn(
    type: "rapidLeftTurn" | "rapidRightTurn" | "rapidUTurn" | "comfortCorner",
    target: GlobalRiskEvent[],
    category: RiskCategory,
    severity: RiskSeverity,
    windowSeconds: number,
    minSpeed: number,
    minAngle: number,
    maxAngle: number,
    signFilter: "left" | "right" | "any",
    description: string,
  ) {
    const flags = samples.map(() => false);
    const angles = samples.map(() => 0);
    const signedAngles: (number | null)[] = samples.map(() => null);

    for (let end = 1; end < samples.length; end += 1) {
      if (
        headings[end] === null ||
        samples[end].speedKph === null ||
        samples[end].speedKph! < minSpeed
      ) {
        continue;
      }

      let accumulated = 0;
      let prevHeading = headings[end]!;
      let prevIdx = end;

      for (let start = end - 1; start >= 0; start -= 1) {
        if (seconds(samples[start], samples[end]) > windowSeconds) break;
        if (
          samples[start].speedKph === null ||
          samples[start].speedKph! < minSpeed
        ) {
          break;
        }
        if (headings[start] === null) continue;

        const stepDelta = angleDifference(headings[start]!, prevHeading);
        // 단일 스텝 120° 초과 GPS 튀는 값은 무시
        if (Math.abs(stepDelta) > 120) break;

        accumulated += stepDelta;
        prevHeading = headings[start]!;
        prevIdx = start;

        const absAngle = Math.abs(accumulated);
        const matchesSign =
          signFilter === "any" ||
          (signFilter === "left" && accumulated < 0) ||
          (signFilter === "right" && accumulated > 0);

        if (matchesSign && absAngle >= minAngle && absAngle <= maxAngle) {
          flags[end] = true;
          angles[end] = absAngle;
          signedAngles[end] = accumulated;
          break;
        }
      }

      void prevIdx;
    }

    emitGroups(
      target,
      type,
      category,
      severity,
      flags,
      angles,
      "°",
      description,
      true,
      0,
      signedAngles,
    );
  }

  detectDirectionalTurn(
    "rapidLeftTurn",
    events,
    "risk10",
    "danger",
    4,
    25,
    60,
    120,
    "left",
    headingSource === "gps-derived"
      ? "4초 내 좌회전 60~120° (25km/h 이상, GPS 궤적 방위각 기반)"
      : "4초 내 좌회전 60~120° (25km/h 이상)",
  );

  detectDirectionalTurn(
    "rapidRightTurn",
    events,
    "risk10",
    "danger",
    4,
    25,
    60,
    120,
    "right",
    headingSource === "gps-derived"
      ? "4초 내 우회전 60~120° (25km/h 이상, GPS 궤적 방위각 기반)"
      : "4초 내 우회전 60~120° (25km/h 이상)",
  );

  detectDirectionalTurn(
    "rapidUTurn",
    events,
    "risk10",
    "danger",
    8,
    20,
    160,
    180,
    "any",
    headingSource === "gps-derived"
      ? "8초 내 회전 160~180° (20km/h 이상, GPS 궤적 방위각 기반)"
      : "8초 내 회전 160~180° (20km/h 이상)",
  );

  // ── 10. 급진로변경 (S자 방위각 변화 추정) ──
  {
    const flags = samples.map(() => false);
    const angles = samples.map(() => 0);
    const signedAngles: (number | null)[] = samples.map(() => null);

    for (let end = 2; end < samples.length; end += 1) {
      if (
        headings[end] === null ||
        samples[end].speedKph === null ||
        samples[end].speedKph! < 30
      ) {
        continue;
      }

      const steps: number[] = [];
      let prevH = headings[end]!;
      let ok = true;

      for (let start = end - 1; start >= 0; start -= 1) {
        if (seconds(samples[start], samples[end]) > 5) break;
        if (samples[start].speedKph === null || samples[start].speedKph! < 30) {
          ok = false;
          break;
        }
        if (headings[start] === null) continue;
        const delta = angleDifference(headings[start]!, prevH);
        if (Math.abs(delta) > 60) {
          ok = false;
          break;
        }
        steps.unshift(delta);
        prevH = headings[start]!;
      }

      if (!ok || steps.length < 2) continue;

      let posSum = 0;
      let negSum = 0;
      let netSum = 0;
      for (const s of steps) {
        netSum += s;
        if (s > 0) posSum += s;
        if (s < 0) negSum += Math.abs(s);
      }

      // 좌→우 또는 우→좌로 흔들리며(각 10° 이상) 최종 방향은 원래 차로와 유사(|net| <= 20°)한 경우
      if (posSum >= 10 && negSum >= 10 && Math.abs(netSum) <= 20 && posSum + negSum >= 24) {
        flags[end] = true;
        angles[end] = posSum + negSum;
        signedAngles[end] = netSum;
      }
    }

    emitGroups(
      events,
      "rapidLaneChange",
      "risk10",
      "danger",
      flags,
      angles,
      "°",
      "5초 내 30km/h 이상 주행 중 S자 방위각 변화(GPS 추정치)",
      true,
      0,
      signedAngles,
    );
  }

  // ── 승객 배려 주의 구간 (교육장 저속 주행에서도 실질적인 코칭 제공) ──
  emitGroups(
    comfortEvents,
    "comfortBrake",
    "comfort",
    "caution",
    accelerations.map(
      (value, index) =>
        value !== null &&
        value <= -5.5 &&
        value > -9 &&
        (samples[index - 1].speedKph ?? 0) >= 8,
    ),
    accelValues,
    "(km/h)/s",
    "승객 쏠림이 느껴질 수 있는 강한 감속(-5.5~-8.9 km/h/s)",
    true,
  );

  emitGroups(
    comfortEvents,
    "comfortAccel",
    "comfort",
    "caution",
    accelerations.map(
      (value, index) =>
        value !== null &&
        value >= 4.8 &&
        value < 6 &&
        (samples[index - 1].speedKph ?? 0) >= 0,
    ),
    accelValues,
    "(km/h)/s",
    "입석 승객이 흔들릴 수 있는 강한 가속(+4.8~+5.9 km/h/s)",
    true,
  );

  detectDirectionalTurn(
    "comfortCorner",
    comfortEvents,
    "comfort",
    "caution",
    4,
    12,
    55,
    140,
    "any",
    "저속 선회 중 55° 이상 방향 전환 관측(승객 횡방향 쏠림 주의)",
  );

  // 선택적 상세 분석: 정지 요구 구역에서 정지가 관측됐는지 확인
  for (const zone of zones.filter((item) => item.stopRequired)) {
    let visitStart = -1;
    let visitEnd = -1;
    let lowSpeedStart = -1;
    let maxLowSpeedSeconds = 0;
    let missingSpeed = false;

    function finishVisit() {
      if (visitStart < 0) return;

      const enoughSamples = visitEnd > visitStart;

      stopObservations.push({
        id: `${zone.id}-${visitStart}`,
        zoneName: zone.name,
        startedAt: samples[visitStart].timestamp,
        endedAt: samples[visitEnd].timestamp,
        status:
          maxLowSpeedSeconds >= zone.minimumStopSeconds
            ? "설정상 정지 관측"
            : !enoughSamples || missingSpeed
              ? "데이터 부족"
              : "정지 미확인",
        note:
          "영역 안에서 관측된 저속 유지 상태입니다. 정지선 준수 또는 완전 정지를 확정하지 않습니다.",
        position: { lat: zone.lat, lng: zone.lng },
      });

      visitStart = -1;
      visitEnd = -1;
      lowSpeedStart = -1;
      maxLowSpeedSeconds = 0;
      missingSpeed = false;
    }

    for (let index = 0; index < samples.length; index += 1) {
      const inside = contexts[index].zones.some(
        (item) => item.id === zone.id,
      );

      if (!inside) {
        finishVisit();
        continue;
      }

      if (visitStart >= 0 && !connected(index)) {
        finishVisit();
      }

      if (visitStart < 0) visitStart = index;
      visitEnd = index;

      const speed = samples[index].speedKph;

      if (speed === null) {
        missingSpeed = true;
        lowSpeedStart = -1;
      } else if (speed <= zone.stopSpeedThresholdKph) {
        if (lowSpeedStart < 0) lowSpeedStart = index;

        maxLowSpeedSeconds = Math.max(
          maxLowSpeedSeconds,
          seconds(samples[lowSpeedStart], samples[index]),
        );
      } else {
        lowSpeedStart = -1;
      }
    }

    finishVisit();
  }

  // 10대 위험행동요인 종합 요약표
  const hasAnySpeedLimit = limits.some((limit) => limit !== null);
  const risk10Summary: Risk10SummaryItem[] = risk10Order.map((entry) => {
    const matched = events.filter((e) => e.type === entry.type);
    let status: Risk10SummaryItem["status"] = matched.length > 0 ? "검출" : "미검출";
    let basisNote =
      headingSource === "gps-derived" &&
      (entry.type === "rapidLeftTurn" ||
        entry.type === "rapidRightTurn" ||
        entry.type === "rapidUTurn" ||
        entry.type === "rapidLaneChange")
        ? "GPS 궤적 방위각 추정"
        : headingSource === "none" &&
            (entry.type === "rapidLeftTurn" ||
              entry.type === "rapidRightTurn" ||
              entry.type === "rapidUTurn" ||
              entry.type === "rapidLaneChange")
          ? "위치·방위각 부족"
          : entry.type === "rapidLaneChange"
            ? "GPS 방위각 S자 추정"
            : "속도 변화 분석";

    if ((entry.type === "speeding" || entry.type === "longSpeeding") && !hasAnySpeedLimit) {
      status = "판단보류";
      basisNote = "제한속도 미설정";
    } else if (
      headingSource === "none" &&
      (entry.type === "rapidLeftTurn" ||
        entry.type === "rapidRightTurn" ||
        entry.type === "rapidUTurn" ||
        entry.type === "rapidLaneChange")
    ) {
      status = "판단보류";
    }

    const maxPeak =
      matched.length > 0
        ? matched.reduce((acc, cur) => (cur.peakValue > acc.peakValue ? cur : acc))
        : null;

    return {
      type: entry.type,
      label: entry.label,
      criterion: entry.criterion,
      count: matched.length,
      maxMeasuredLabel: maxPeak ? `${maxPeak.peakValue}${maxPeak.unit}` : "-",
      status,
      basisNote,
    };
  });

  if (limits.some((limit) => limit === null)) {
    notes.add(
      "적용 제한속도가 없는 구간은 과속·장기과속 검사에서 제외했습니다. 기본 제한속도 입력 시 전체 구간을 점검합니다.",
    );
  }

  if (headingSource === "gps-derived") {
    notes.add(
      "원본 JSON에 방위각(headingDeg)이 없어 연속 GPS 좌표에서 진행 방향을 산출해 급좌우회전·급U턴·급진로변경을 분석했습니다.",
    );
  } else if (headingSource === "none") {
    notes.add("유효한 위치 이동 및 방위각이 부족하여 회전·진로변경 항목은 판정을 보류했습니다.");
  }

  if (measurement.metadata?.speedSource === "gps") {
    notes.add(
      "스마트폰 GPS 차속 기반 분석입니다. 실제 차량 OBD·운행기록장치(DTG) 결과와 차이가 있을 수 있습니다.",
    );
  }

  notes.add(
    "급진로변경은 스마트폰 GPS 기반 방위각 S자 변화로 추정한 결과이며, 차로선 침범 여부를 직접 확정하지 않습니다.",
  );

  notes.add(
    "과속과 장기과속, 10대 위험행동과 승객 배려 주의 구간은 교육 참고용 지표이며 법규 위반 확정 자료가 아닙니다.",
  );

  events.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  comfortEvents.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

  return {
    events,
    comfortEvents,
    risk10Summary,
    metrics,
    stopObservations,
    notes: [...notes],
  };
}