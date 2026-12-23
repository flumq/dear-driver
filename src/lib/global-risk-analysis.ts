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
  | "rapidTurn"
  | "rapidUTurn";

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

  lat: number;
  lng: number;
  radiusM: number;

  speedLimitKph: number | null;

  stopRequired: boolean;
  stopSpeedThresholdKph: number;
  minimumStopSeconds: number;

  note: string;
};

export type GlobalRiskEvent = {
  id: string;
  type: GlobalRiskType;
  name: string;

  startedAt: string;
  endedAt: string;

  peakValue: number;
  unit: string;

  // GPS가 없어도 이벤트는 생성됩니다.
  position: Coordinate | null;

  relatedPlaces: string[];
  description: string;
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
  rapidTurn: "급좌우회전",
  rapidUTurn: "급U턴",
};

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

function angleDifference(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

function validHeading(sample: DrivingSample) {
  return (
    typeof sample.headingDeg === "number" &&
    Number.isFinite(sample.headingDeg) &&
    sample.headingDeg >= 0 &&
    sample.headingDeg < 360
  );
}

function usablePosition(
  sample: DrivingSample,
  maxAccuracyM: number,
): Coordinate | null {
  if (!hasGps(sample)) return null;

  // 정확도 미제공 시 상세구역 판정에는 사용하지 않습니다.
  if (
    typeof sample.gpsAccuracyM !== "number" ||
    !Number.isFinite(sample.gpsAccuracyM) ||
    sample.gpsAccuracyM > maxAccuracyM ||
    sample.gpsAccuracyM < 0
  ) {
    return null;
  }

  return { lat: sample.lat, lng: sample.lng };
}

export function analyzeGlobalDriving(
  measurement: Measurement,
  sections: CourseSection[],
  zones: DetailZone[],
  settings: AnalysisSettings,
): GlobalAnalysisResult {
  const samples = measurement.samples;

  const events: GlobalRiskEvent[] = [];
  const stopObservations: StopObservation[] = [];
  const notes = new Set<string>();

  const positions = samples.map((sample) =>
    usablePosition(sample, settings.maxGpsAccuracyM),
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

      zones: zones.filter(
        (zone) => distanceM(position, zone) <= zone.radiusM,
      ),
    };
  });

  /**
   * 우선순위:
   * 상세구역 제한속도 > 코스 구간 제한속도 > 기본 제한속도
   *
   * 같은 우선순위의 구역이 겹치며 값이 다르면 판정 보류합니다.
   */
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
      notes.add(
        "서로 다른 제한속도가 겹친 위치는 과속 판정을 보류했습니다.",
      );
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

  function emitGroups(
    type: GlobalRiskType,
    flags: boolean[],
    values: number[],
    unit: string,
    description: string,
    includePrevious = false,
    minimumSeconds = 0,
  ) {
    let first = -1;
    let last = -1;

    function flush() {
      if (first < 0) return;

      const startIndex = includePrevious ? Math.max(0, first - 1) : first;
      const duration = seconds(samples[startIndex], samples[last]);

      if (duration >= minimumSeconds) {
        const relatedPlaces = new Set<string>();
        let position: Coordinate | null = null;
        let peakValue = 0;

        for (let index = startIndex; index <= last; index += 1) {
          for (const section of contexts[index].sections) {
            relatedPlaces.add(section.name);
          }

          for (const zone of contexts[index].zones) {
            relatedPlaces.add(zone.name);
          }

          if (positions[index]) position = positions[index];

          if (index >= first) {
            peakValue = Math.max(
              peakValue,
              Math.abs(values[index] ?? 0),
            );
          }
        }

        events.push({
          id: `${type}-${first}-${last}`,
          type,
          name: names[type],
          startedAt: samples[startIndex].timestamp,
          endedAt: samples[last].timestamp,
          peakValue: Number(peakValue.toFixed(2)),
          unit,
          position,
          relatedPlaces: [...relatedPlaces],
          description,
        });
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

  const speeding = samples.map(
    (sample, index) =>
      limits[index] !== null &&
      sample.speedKph !== null &&
      sample.speedKph > limits[index]! + 20,
  );

  const speeds = samples.map((sample) => sample.speedKph ?? 0);

  emitGroups(
    "speeding",
    speeding,
    speeds,
    "km/h",
    "적용 제한속도보다 20km/h 초과한 관측 샘플",
  );

  emitGroups(
    "longSpeeding",
    speeding,
    speeds,
    "km/h",
    "각 위치의 적용 제한속도보다 20km/h 초과한 상태가 표본상 180초 이상 연속",
    false,
    180,
  );

  const values = accelerations.map((value) => value ?? 0);

  emitGroups(
    "rapidAcceleration",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index - 1].speedKph! >= 6 &&
        value >= 6,
    ),
    values,
    "(km/h)/s",
    "가속 직전 차속 6km/h 이상, 초당 6km/h 이상 가속",
    true,
  );

  emitGroups(
    "rapidStart",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index - 1].speedKph! <= 5 &&
        value >= 8,
    ),
    values,
    "(km/h)/s",
    "가속 직전 차속 5km/h 이하, 초당 8km/h 이상 가속",
    true,
  );

  emitGroups(
    "rapidDeceleration",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index].speedKph! >= 6 &&
        value <= -9,
    ),
    values,
    "(km/h)/s",
    "감속 후 차속 6km/h 이상, 초당 9km/h 이상 감속",
    true,
  );

  emitGroups(
    "rapidStop",
    accelerations.map(
      (value, index) =>
        value !== null &&
        samples[index].speedKph! <= 5 &&
        value <= -9,
    ),
    values,
    "(km/h)/s",
    "감속 후 차속 5km/h 이하, 초당 9km/h 이상 감속",
    true,
  );

  function detectTurn(
    type: "rapidTurn" | "rapidUTurn",
    windowSeconds: number,
    minSpeed: number,
    minAngle: number,
    maxAngle: number,
  ) {
    const flags = samples.map(() => false);
    const angles = samples.map(() => 0);

    for (let end = 1; end < samples.length; end += 1) {
      if (
        !validHeading(samples[end]) ||
        samples[end].speedKph === null ||
        samples[end].speedKph! < minSpeed
      ) {
        continue;
      }

      let accumulated = 0;

      for (let start = end - 1; start >= 0; start -= 1) {
        if (
          seconds(samples[start], samples[end]) > windowSeconds ||
          !connected(start + 1) ||
          !validHeading(samples[start]) ||
          !validHeading(samples[start + 1]) ||
          samples[start].speedKph === null ||
          samples[start].speedKph! < minSpeed
        ) {
          break;
        }

        accumulated += angleDifference(
          samples[start].headingDeg!,
          samples[start + 1].headingDeg!,
        );

        const angle = Math.abs(accumulated);

        if (angle >= minAngle && angle <= maxAngle) {
          flags[end] = true;
          angles[end] = angle;
          break;
        }
      }
    }

    emitGroups(
      type,
      flags,
      angles,
      "°",
      `${windowSeconds}초 이내 누적 방위각 ${minAngle}~${maxAngle}°, 검사창 내 차속 ${minSpeed}km/h 이상`,
    );
  }

  detectTurn("rapidTurn", 4, 25, 60, 120);
  detectTurn("rapidUTurn", 8, 20, 160, 180);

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

  if (limits.some((limit) => limit === null)) {
    notes.add(
      "적용 제한속도가 없는 샘플은 과속·장기과속 검사에서 제외했습니다.",
    );
  }

  if (!samples.some(validHeading)) {
    notes.add("방위각이 없어 급좌우회전·급U턴은 검사하지 못했습니다.");
  }

  if (positions.some((position) => position === null)) {
    notes.add(
      "유효한 위치가 없는 샘플도 차속 분석에는 사용합니다. 해당 위치의 상세구역 조건은 적용하지 않습니다.",
    );
  }

  if (measurement.metadata?.speedSource === "gps") {
    notes.add(
      "GPS 차속 기반 후보입니다. 저속 오차와 속도 갱신 특성을 고려하여 실제 기록으로 검증해야 합니다.",
    );
  }

  notes.add(
    "급진로변경·급앞지르기는 판정 사양 미확정으로 검사하지 않습니다.",
  );

  notes.add(
    "과속과 장기과속은 중첩될 수 있습니다. 표시 건수를 전체 위반 횟수로 단순 합산하지 마세요.",
  );

  notes.add(
    "회전 이벤트의 시각은 검출 시각 구간이며, 실제 회전 기동 전체의 시작·종료와 다를 수 있습니다.",
  );

  events.sort(
    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
  );

  return {
    events,
    stopObservations,
    notes: [...notes],
  };
}