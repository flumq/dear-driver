import {
  distanceToRoute,
  hasGps,
  type CourseSection,
  type DrivingSample,
  type Measurement,
} from "@/lib/driving";

export const RISK_RULES = [
  { id: "speeding", label: "과속" },
  { id: "longSpeeding", label: "장기과속" },
  { id: "rapidAcceleration", label: "급가속" },
  { id: "rapidStart", label: "급출발" },
  { id: "rapidDeceleration", label: "급감속" },
  { id: "rapidStop", label: "급정지" },
  { id: "rapidTurn", label: "급좌우회전" },
  { id: "rapidUTurn", label: "급U턴" },
] as const;

export type RiskRuleId = (typeof RISK_RULES)[number]["id"];

export type SectionRiskSetting = {
  sectionId: string;

  // null이면 제한속도 미설정: 과속 분석 제외
  speedLimitKph: number | null;

  enabledRules: RiskRuleId[];
};

export type AnalysisOptions = {
  // 이보다 긴 데이터 간격은 연결해서 계산하지 않음
  maxGapSeconds: number;

  // 정확도 값이 있으면 이 기준으로 필터링
  maxGpsAccuracyM: number;

  // true이면 GPS 정확도 값이 없는 샘플도 판정에서 제외
  requireGpsAccuracy: boolean;
};

export type RiskEvent = {
  id: string;
  ruleId: RiskRuleId;
  ruleName: string;
  sectionId: string;
  sectionName: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;

  // 이벤트 마지막 판정 샘플의 좌표
  lat: number;
  lng: number;

  peakValue: number;
  unit: string;
  description: string;
};

export type RiskAnalysis = {
  events: RiskEvent[];
  notes: string[];
  eligibleGpsSamples: number;
  totalSamples: number;
};

export const DEFAULT_ANALYSIS_OPTIONS: AnalysisOptions = {
  maxGapSeconds: 2,
  maxGpsAccuracyM: 15,
  requireGpsAccuracy: true,
};

const ruleNames = Object.fromEntries(
  RISK_RULES.map((rule) => [rule.id, rule.label]),
) as Record<RiskRuleId, string>;

type Group = {
  first: number;
  last: number;
};

function elapsedSeconds(a: DrivingSample, b: DrivingSample) {
  return (Date.parse(b.timestamp) - Date.parse(a.timestamp)) / 1000;
}

function validSpeed(sample: DrivingSample) {
  return (
    sample.speedKph !== null &&
    Number.isFinite(sample.speedKph) &&
    sample.speedKph >= 0
  );
}

function validHeading(sample: DrivingSample) {
  return (
    typeof sample.headingDeg === "number" &&
    Number.isFinite(sample.headingDeg) &&
    sample.headingDeg >= 0 &&
    sample.headingDeg < 360
  );
}

function signedAngleDifference(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

function eligibleGps(
  sample: DrivingSample,
  options: AnalysisOptions,
) {
  if (!hasGps(sample)) return false;

  const accuracy = sample.gpsAccuracyM;

  if (accuracy === undefined || accuracy === null) {
    return !options.requireGpsAccuracy;
  }

  return (
    Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    accuracy <= options.maxGpsAccuracyM
  );
}

/**
 * 연속된 true 샘플을 하나의 후보 이벤트로 묶습니다.
 * 큰 시간 공백이나 중복 시각은 별도 그룹으로 분리합니다.
 */
function groupFlags(
  flags: boolean[],
  samples: DrivingSample[],
  maxGapSeconds: number,
): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;

  for (let index = 0; index < flags.length; index += 1) {
    if (!flags[index]) {
      if (current) groups.push(current);
      current = null;
      continue;
    }

    const gap =
      index > 0 ? elapsedSeconds(samples[index - 1], samples[index]) : 0;

    if (
      current &&
      gap > 0 &&
      gap <= maxGapSeconds &&
      current.last === index - 1
    ) {
      current.last = index;
    } else {
      if (current) groups.push(current);
      current = { first: index, last: index };
    }
  }

  if (current) groups.push(current);

  return groups;
}

export function analyzeRisks(
  measurement: Measurement,
  sections: CourseSection[],
  settings: SectionRiskSetting[],
  options: AnalysisOptions = DEFAULT_ANALYSIS_OPTIONS,
): RiskAnalysis {
  const samples = measurement.samples;
  const events: RiskEvent[] = [];
  const notes = new Set<string>();
  if (measurement.metadata?.speedSource === "gps") {
    notes.add(
      "스마트폰 GPS 차속으로 분석했습니다. 급가감속 후보는 GPS 갱신·필터링·저속 오차의 영향을 받을 수 있습니다.",
   );
  }

  if (!measurement.metadata || measurement.metadata.speedSource === "unknown") {
    notes.add(
     "차속 출처가 명확하지 않습니다. 실제 평가 전 GPS/OBD 여부를 확인해주세요.",
    );
  }
  const settingMap = new Map(
    settings.map((setting) => [setting.sectionId, setting]),
  );

  const eligibleGpsSamples = samples.filter((sample) =>
    eligibleGps(sample, options),
  ).length;

  const activeSections = sections.filter(
    (section) => section.enabled && section.points.length >= 2,
  );

  if (activeSections.length === 0) {
    notes.add("활성 구간이 없어 구간별 분석을 수행하지 않았습니다.");
  }

  if (samples.some((sample) => !eligibleGps(sample, options))) {
    notes.add(
      "GPS가 없거나 정확도 조건을 충족하지 못한 샘플은 구간 판정에서 제외했습니다.",
    );
  }

  if (!samples.some(validHeading)) {
    notes.add(
      "방위각이 없어 급좌우회전·급U턴을 검사할 수 없습니다.",
    );
  }

  notes.add(
    "급진로변경·급앞지르기는 각도 조건과 센서 사양 확정 전이므로 검사하지 않습니다.",
  );

  notes.add(
    "연속운전은 운행·휴식 세션 정의가 필요하여 이번 분석에 포함하지 않습니다.",
  );

  notes.add(
    "연속 검출 샘플은 하나의 후보 이벤트로 묶습니다. 실제 위반 횟수와 동일하다고 볼 수 없습니다.",
  );

  for (const section of activeSections) {
    const setting = settingMap.get(section.id);

    if (!setting) {
      notes.add(`${section.name}: 위험운전 검사 설정이 없습니다.`);
      continue;
    }

    const enabled = new Set(setting.enabledRules);

    const inside = samples.map(
      (sample) =>
        eligibleGps(sample, options) &&
        hasGps(sample) &&
        distanceToRoute(sample, section.points) <= section.widthM / 2,
    );

    /**
     * 가감속/회전은 두 샘플 모두 같은 구간 안에 있어야 계산합니다.
     * 구간 경계를 가로지르는 한 쌍은 보수적으로 제외합니다.
     */
    function validPair(index: number) {
      if (index < 1 || !inside[index - 1] || !inside[index]) return false;

      const gap = elapsedSeconds(samples[index - 1], samples[index]);

      return (
        gap > 0 &&
        gap <= options.maxGapSeconds &&
        validSpeed(samples[index - 1]) &&
        validSpeed(samples[index])
      );
    }

    const acceleration = samples.map((sample, index) => {
      if (!validPair(index)) return null;

      const previous = samples[index - 1];
      const gap = elapsedSeconds(previous, sample);

      // 단위: (km/h)/s
      return (sample.speedKph! - previous.speedKph!) / gap;
    });

    function addGroups(
      ruleId: RiskRuleId,
      flags: boolean[],
      values: number[],
      unit: string,
      description: string,
      includePreviousSample: boolean,
      minimumDuration = 0,
    ) {
      if (!enabled.has(ruleId)) return;

      const groups = groupFlags(flags, samples, options.maxGapSeconds);

      for (const group of groups) {
        const startIndex = includePreviousSample
          ? Math.max(0, group.first - 1)
          : group.first;

        const start = samples[startIndex];
        const end = samples[group.last];

        const duration = elapsedSeconds(start, end);

        if (duration < minimumDuration || !hasGps(end)) continue;

        let peak = 0;

        for (let index = group.first; index <= group.last; index += 1) {
          peak = Math.max(peak, Math.abs(values[index] ?? 0));
        }

        events.push({
          id: `${section.id}-${ruleId}-${group.first}-${group.last}`,
          ruleId,
          ruleName: ruleNames[ruleId],
          sectionId: section.id,
          sectionName: section.name,
          startedAt: start.timestamp,
          endedAt: end.timestamp,
          durationSeconds: Number(duration.toFixed(2)),
          lat: end.lat,
          lng: end.lng,
          peakValue: Number(peak.toFixed(2)),
          unit,
          description,
        });
      }
    }

    // 1. 과속 / 2. 장기과속
    const limit = setting.speedLimitKph;

    if (
      (enabled.has("speeding") || enabled.has("longSpeeding")) &&
      (limit === null || !Number.isFinite(limit) || limit <= 0)
    ) {
      notes.add(
        `${section.name}: 제한속도가 없어 과속·장기과속 검사를 제외했습니다.`,
      );
    } else if (limit !== null && limit > 0) {
      const speedingFlags = samples.map(
        (sample, index) =>
          inside[index] &&
          validSpeed(sample) &&
          sample.speedKph! > limit + 20,
      );

      const speeds = samples.map((sample) => sample.speedKph ?? 0);

      addGroups(
        "speeding",
        speedingFlags,
        speeds,
        "km/h",
        `설정 제한속도 ${limit}km/h보다 20km/h 초과`,
        false,
      );

      addGroups(
        "longSpeeding",
        speedingFlags,
        speeds,
        "km/h",
        `같은 구간에서 제한속도 +20km/h 초과 상태가 표본상 180초 이상 연속`,
        false,
        180,
      );
    }

    // 3. 급가속: 가속 직전 속도 6km/h 이상
    addGroups(
      "rapidAcceleration",
      acceleration.map(
        (value, index) =>
          value !== null &&
          samples[index - 1].speedKph! >= 6 &&
          value >= 6,
      ),
      acceleration.map((value) => value ?? 0),
      "(km/h)/s",
      "가속 직전 차속 6km/h 이상, 초당 6km/h 이상 가속",
      true,
    );

    // 4. 급출발: 가속 직전 속도 5km/h 이하
    addGroups(
      "rapidStart",
      acceleration.map(
        (value, index) =>
          value !== null &&
          samples[index - 1].speedKph! <= 5 &&
          value >= 8,
      ),
      acceleration.map((value) => value ?? 0),
      "(km/h)/s",
      "가속 직전 차속 5km/h 이하, 초당 8km/h 이상 가속",
      true,
    );

    // 5. 급감속: 감속 후 속도 6km/h 이상
    addGroups(
      "rapidDeceleration",
      acceleration.map(
        (value, index) =>
          value !== null &&
          samples[index].speedKph! >= 6 &&
          value <= -9,
      ),
      acceleration.map((value) => value ?? 0),
      "(km/h)/s",
      "감속 후 차속 6km/h 이상, 초당 9km/h 이상 감속",
      true,
    );

    // 6. 급정지: 감속 후 속도 5km/h 이하
    addGroups(
      "rapidStop",
      acceleration.map(
        (value, index) =>
          value !== null &&
          samples[index].speedKph! <= 5 &&
          value <= -9,
      ),
      acceleration.map((value) => value ?? 0),
      "(km/h)/s",
      "감속 후 차속 5km/h 이하, 초당 9km/h 이상 감속",
      true,
    );

    /**
     * 회전:
     * 시간창 안에서 방위각 변화량을 누적합니다.
     * 이번 초안은 창 안 모든 샘플이 속도 조건을 충족해야 합니다.
     */
    function detectTurn(
      windowSeconds: number,
      minimumSpeed: number,
      minimumAngle: number,
      maximumAngle: number,
    ) {
      const flags = samples.map(() => false);
      const angles = samples.map(() => 0);

      for (let end = 1; end < samples.length; end += 1) {
        if (
          !inside[end] ||
          !validHeading(samples[end]) ||
          !validSpeed(samples[end]) ||
          samples[end].speedKph! < minimumSpeed
        ) {
          continue;
        }

        let accumulated = 0;

        for (let start = end - 1; start >= 0; start -= 1) {
          const totalTime = elapsedSeconds(samples[start], samples[end]);

          if (totalTime > windowSeconds) break;

          if (
            !validPair(start + 1) ||
            !validHeading(samples[start]) ||
            !validHeading(samples[start + 1]) ||
            samples[start].speedKph! < minimumSpeed
          ) {
            break;
          }

          accumulated += signedAngleDifference(
            samples[start].headingDeg!,
            samples[start + 1].headingDeg!,
          );

          const angle = Math.abs(accumulated);

          if (angle >= minimumAngle && angle <= maximumAngle) {
            flags[end] = true;
            angles[end] = angle;
            break;
          }
        }
      }

      return { flags, angles };
    }

    // 7. 급좌우회전
    if (enabled.has("rapidTurn")) {
      const result = detectTurn(4, 25, 60, 120);

      addGroups(
        "rapidTurn",
        result.flags,
        result.angles,
        "°",
        "25km/h 이상인 샘플의 4초 이내 누적 방위각 변화 60~120°",
        false,
      );
    }

    // 8. 급U턴
    if (enabled.has("rapidUTurn")) {
      const result = detectTurn(8, 20, 160, 180);

      addGroups(
        "rapidUTurn",
        result.flags,
        result.angles,
        "°",
        "20km/h 이상인 샘플의 8초 이내 누적 방위각 변화 160~180°",
        false,
      );
    }

    if (
      enabled.has("rapidTurn") ||
      enabled.has("rapidUTurn")
    ) {
      notes.add(
        "회전 이벤트의 시작·종료는 연속 검출 시점입니다. 실제 회전 기동 전체 구간과 다를 수 있습니다.",
      );
    }
  }

  events.sort(
    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
  );

  return {
    events,
    notes: [...notes],
    eligibleGpsSamples,
    totalSamples: samples.length,
  };
}