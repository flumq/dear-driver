import type { CourseSection, Measurement } from "@/lib/driving";
import {
  analyzeGlobalDriving,
  type DetailZone,
  type DrivingMetrics,
  type Risk10SummaryItem,
  type Risk10Type,
} from "@/lib/global-risk-analysis";

export type ChangeStatus = "improved" | "worsened" | "unchanged" | "unavailable";

export type RunSnapshot = {
  runIndex: number; // 1-based chronological index
  sessionId: string;
  sessionName: string;
  cohortId: string | null;
  studentNumber: string | null;
  startedAt: string | null;
  endedAt: string | null;
  startedAtMs: number;
  metrics: DrivingMetrics;
  eventsCount: number;
  eventsPerKm: number | null;
  risk10Summary: Risk10SummaryItem[];
};

export type MetricDeltaItem = {
  id:
    | "eventsCount"
    | "eventsPerKm"
    | "smoothnessScore"
    | "harshRatioPct"
    | "maxDecelMagnitude"
    | "maxAccelKphPerSec"
    | "maxSpeedKph";
  label: string;
  unit: string;
  directionHint: string;
  baselineLabel: string;
  targetLabel: string;
  deltaLabel: string;
  status: ChangeStatus;
};

export type Risk10DeltaItem = {
  type: Risk10Type;
  label: string;
  criterion: string;
  baselineCount: number;
  targetCount: number;
  delta: number;
  baselineStatus: Risk10SummaryItem["status"];
  targetStatus: Risk10SummaryItem["status"];
  baselineMaxLabel: string;
  targetMaxLabel: string;
  status: ChangeStatus;
};

export type RunComparison = {
  baseline: RunSnapshot;
  target: RunSnapshot;
  overallVerdict: "개선" | "혼재" | "악화" | "유지";
  headline: string;
  insights: string[];
  metricDeltas: MetricDeltaItem[];
  risk10Deltas: Risk10DeltaItem[];
  improvedCount: number;
  worsenedCount: number;
  unchangedCount: number;
};

export type ProgressionAnalysis = {
  runs: RunSnapshot[];
  defaultComparison: RunComparison | null;
};

function firstTimestampMs(measurement: Measurement, fallbackIndex: number): number {
  const raw = measurement.samples[0]?.timestamp;
  if (raw) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return fallbackIndex;
}

function roundTo(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatSigned(value: number, digits = 1, unit = ""): string {
  const rounded = roundTo(value, digits);
  if (rounded === 0) return `변동 없음`;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(digits)}${unit}`;
}

export function sortMeasurementsChronologically(
  measurements: Measurement[],
): Measurement[] {
  return measurements
    .map((measurement, idx) => ({
      measurement,
      idx,
      ms: firstTimestampMs(measurement, idx),
    }))
    .sort((a, b) => (a.ms !== b.ms ? a.ms - b.ms : a.idx - b.idx))
    .map((entry) => entry.measurement);
}

export function analyzeSingleRun(
  measurement: Measurement,
  runIndex: number,
  sections: CourseSection[],
  zones: DetailZone[],
  defaultSpeedLimitKph: number | null,
): RunSnapshot {
  const result = analyzeGlobalDriving(measurement, sections, zones, {
    defaultSpeedLimitKph,
    maxGapSeconds: 2,
    maxGpsAccuracyM: 15,
    sectionSpeedLimits: {},
  });

  const startedAt = measurement.samples[0]?.timestamp ?? null;
  const endedAt =
    measurement.samples[measurement.samples.length - 1]?.timestamp ?? null;
  const startedAtMs = startedAt ? Date.parse(startedAt) : runIndex;
  const distanceKm = result.metrics.totalDistanceM / 1000;
  const eventsCount = result.events.length;
  const eventsPerKm =
    distanceKm >= 0.05 ? roundTo(eventsCount / distanceKm, 2) : null;

  return {
    runIndex,
    sessionId: measurement.sessionId,
    sessionName: measurement.name ?? measurement.sessionId,
    cohortId: measurement.cohortId ?? null,
    studentNumber: measurement.studentNumber ?? null,
    startedAt,
    endedAt,
    startedAtMs: Number.isFinite(startedAtMs) ? startedAtMs : runIndex,
    metrics: result.metrics,
    eventsCount,
    eventsPerKm,
    risk10Summary: result.risk10Summary,
  };
}

function compareLowerBetter(
  id: MetricDeltaItem["id"],
  label: string,
  unit: string,
  base: number | null,
  target: number | null,
  digits = 1,
  epsilon = 0.05,
): MetricDeltaItem {
  if (base === null || target === null) {
    return {
      id,
      label,
      unit,
      directionHint: "낮을수록 좋음",
      baselineLabel: base !== null ? `${roundTo(base, digits)}${unit}` : "-",
      targetLabel: target !== null ? `${roundTo(target, digits)}${unit}` : "-",
      deltaLabel: "비교 불가",
      status: "unavailable",
    };
  }
  const diff = target - base;
  const status: ChangeStatus =
    Math.abs(diff) <= epsilon ? "unchanged" : diff < 0 ? "improved" : "worsened";

  return {
    id,
    label,
    unit,
    directionHint: "낮을수록 좋음",
    baselineLabel: `${roundTo(base, digits)}${unit}`,
    targetLabel: `${roundTo(target, digits)}${unit}`,
    deltaLabel: formatSigned(diff, digits, unit),
    status,
  };
}

function compareHigherBetter(
  id: MetricDeltaItem["id"],
  label: string,
  unit: string,
  base: number | null,
  target: number | null,
  digits = 1,
  epsilon = 0.1,
): MetricDeltaItem {
  if (base === null || target === null) {
    return {
      id,
      label,
      unit,
      directionHint: "높을수록 좋음",
      baselineLabel: base !== null ? `${roundTo(base, digits)}${unit}` : "-",
      targetLabel: target !== null ? `${roundTo(target, digits)}${unit}` : "-",
      deltaLabel: "비교 불가",
      status: "unavailable",
    };
  }
  const diff = target - base;
  const status: ChangeStatus =
    Math.abs(diff) <= epsilon ? "unchanged" : diff > 0 ? "improved" : "worsened";

  return {
    id,
    label,
    unit,
    directionHint: "높을수록 좋음",
    baselineLabel: `${roundTo(base, digits)}${unit}`,
    targetLabel: `${roundTo(target, digits)}${unit}`,
    deltaLabel: formatSigned(diff, digits, unit),
    status,
  };
}

export function compareRuns(
  baseline: RunSnapshot,
  target: RunSnapshot,
): RunComparison {
  const baseDecelMag =
    baseline.metrics.maxDecelKphPerSec !== null
      ? Math.abs(baseline.metrics.maxDecelKphPerSec)
      : null;
  const targetDecelMag =
    target.metrics.maxDecelKphPerSec !== null
      ? Math.abs(target.metrics.maxDecelKphPerSec)
      : null;

  const metricDeltas: MetricDeltaItem[] = [
    compareLowerBetter(
      "eventsCount",
      "10대 위험행동 합계",
      "건",
      baseline.eventsCount,
      target.eventsCount,
      0,
      0,
    ),
    compareLowerBetter(
      "eventsPerKm",
      "1km당 위험 빈도",
      "건/km",
      baseline.eventsPerKm,
      target.eventsPerKm,
      2,
      0.05,
    ),
    compareHigherBetter(
      "smoothnessScore",
      "가감속 부드러움",
      "점",
      baseline.metrics.smoothnessScore,
      target.metrics.smoothnessScore,
      1,
      0.5,
    ),
    compareLowerBetter(
      "harshRatioPct",
      "급가감속 비율",
      "%",
      baseline.metrics.harshRatioPct,
      target.metrics.harshRatioPct,
      1,
      0.2,
    ),
    compareLowerBetter(
      "maxDecelMagnitude",
      "최대 감속 강도",
      " (km/h)/s",
      baseDecelMag,
      targetDecelMag,
      2,
      0.2,
    ),
    compareLowerBetter(
      "maxAccelKphPerSec",
      "최대 가속 강도",
      " (km/h)/s",
      baseline.metrics.maxAccelKphPerSec,
      target.metrics.maxAccelKphPerSec,
      2,
      0.2,
    ),
    compareLowerBetter(
      "maxSpeedKph",
      "최고 속도",
      " km/h",
      baseline.metrics.maxSpeedKph,
      target.metrics.maxSpeedKph,
      1,
      0.5,
    ),
  ];

  const baseRiskMap = new Map(baseline.risk10Summary.map((i) => [i.type, i]));
  const risk10Deltas: Risk10DeltaItem[] = target.risk10Summary.map((tItem) => {
    const bItem = baseRiskMap.get(tItem.type);
    const baselineCount = bItem?.count ?? 0;
    const targetCount = tItem.count;
    const delta = targetCount - baselineCount;
    const unavailable =
      (bItem?.status === "판단보류") && tItem.status === "판단보류";

    const status: ChangeStatus = unavailable
      ? "unavailable"
      : delta < 0
        ? "improved"
        : delta > 0
          ? "worsened"
          : "unchanged";

    return {
      type: tItem.type,
      label: tItem.label,
      criterion: tItem.criterion,
      baselineCount,
      targetCount,
      delta,
      baselineStatus: bItem?.status ?? "판단보류",
      targetStatus: tItem.status,
      baselineMaxLabel: bItem?.maxMeasuredLabel ?? "-",
      targetMaxLabel: tItem.maxMeasuredLabel,
      status,
    };
  });

  const improvedRisks = risk10Deltas
    .filter((d) => d.status === "improved")
    .sort((a, b) => a.delta - b.delta);
  const worsenedRisks = risk10Deltas
    .filter((d) => d.status === "worsened")
    .sort((a, b) => b.delta - a.delta);

  const improvedCount = metricDeltas.filter((m) => m.status === "improved").length;
  const worsenedCount = metricDeltas.filter((m) => m.status === "worsened").length;
  const unchangedCount = metricDeltas.filter((m) => m.status === "unchanged").length;

  let overallVerdict: RunComparison["overallVerdict"] = "유지";
  if (improvedCount > 0 && worsenedCount === 0) {
    overallVerdict = "개선";
  } else if (worsenedCount > 0 && improvedCount === 0) {
    overallVerdict = "악화";
  } else if (improvedCount > 0 && worsenedCount > 0) {
    // 총 위험건수와 부드러움 점수가 둘 다 개선 쪽이면 개선 우세지만 혼재로 표기해 정확히 전달
    overallVerdict = "혼재";
  }

  const insights: string[] = [];
  const totalRiskDiff = target.eventsCount - baseline.eventsCount;
  if (totalRiskDiff < 0) {
    insights.push(
      `10대 위험행동이 ${baseline.eventsCount}건에서 ${target.eventsCount}건으로 ${Math.abs(totalRiskDiff)}건 감소했습니다.`,
    );
  } else if (totalRiskDiff > 0) {
    insights.push(
      `10대 위험행동이 ${baseline.eventsCount}건에서 ${target.eventsCount}건으로 ${totalRiskDiff}건 증가했습니다.`,
    );
  } else {
    insights.push(
      `10대 위험행동 총 건수는 ${target.eventsCount}건으로 동일합니다.`,
    );
  }

  if (improvedRisks.length > 0) {
    const summary = improvedRisks
      .slice(0, 3)
      .map((r) => `${r.label}(${r.baselineCount}→${r.targetCount}건)`)
      .join(", ");
    insights.push(`개선된 위험행동: ${summary}`);
  }

  if (worsenedRisks.length > 0) {
    const summary = worsenedRisks
      .slice(0, 3)
      .map((r) => `${r.label}(${r.baselineCount}→${r.targetCount}건)`)
      .join(", ");
    insights.push(`증가·신규 발생 위험행동: ${summary} — 다음 주행에서 우선 점검하세요.`);
  }

  if (
    baseline.metrics.smoothnessScore !== null &&
    target.metrics.smoothnessScore !== null
  ) {
    const scoreDiff = roundTo(
      target.metrics.smoothnessScore - baseline.metrics.smoothnessScore,
      1,
    );
    if (scoreDiff >= 1) {
      insights.push(
        `가감속 부드러움 점수가 ${baseline.metrics.smoothnessScore}점에서 ${target.metrics.smoothnessScore}점으로 ${scoreDiff}점 상승했습니다.`,
      );
    } else if (scoreDiff <= -1) {
      insights.push(
        `가감속 부드러움 점수가 ${baseline.metrics.smoothnessScore}점에서 ${target.metrics.smoothnessScore}점으로 ${Math.abs(scoreDiff)}점 하락했습니다.`,
      );
    }
  }

  if (baseDecelMag !== null && targetDecelMag !== null) {
    const decelDiff = roundTo(targetDecelMag - baseDecelMag, 2);
    if (decelDiff <= -0.5) {
      insights.push(
        `최대 감속 강도가 ${baseDecelMag.toFixed(2)} → ${targetDecelMag.toFixed(2)} (km/h)/s로 완화되어 제동 안정성이 좋아졌습니다.`,
      );
    } else if (decelDiff >= 0.5) {
      insights.push(
        `최대 감속 강도가 ${baseDecelMag.toFixed(2)} → ${targetDecelMag.toFixed(2)} (km/h)/s로 커져 정지·감속 구간 여유가 필요합니다.`,
      );
    }
  }

  const headline =
    overallVerdict === "개선"
      ? `${baseline.runIndex}회차 대비 ${target.runIndex}회차에서 주행 지표가 전반적으로 개선되었습니다.`
      : overallVerdict === "악화"
        ? `${baseline.runIndex}회차 대비 ${target.runIndex}회차에서 주의가 필요한 지표가 늘었습니다.`
        : overallVerdict === "혼재"
          ? `${baseline.runIndex}회차 대비 ${target.runIndex}회차에서 개선(${improvedCount})과 악화(${worsenedCount})가 함께 나타났습니다.`
          : `${baseline.runIndex}회차와 ${target.runIndex}회차의 주요 지표가 비슷한 수준으로 유지되었습니다.`;

  return {
    baseline,
    target,
    overallVerdict,
    headline,
    insights,
    metricDeltas,
    risk10Deltas,
    improvedCount,
    worsenedCount,
    unchangedCount,
  };
}

export function buildProgressionAnalysis(
  measurements: Measurement[],
  sections: CourseSection[],
  zones: DetailZone[],
  defaultSpeedLimitKph: number | null,
): ProgressionAnalysis {
  const ordered = sortMeasurementsChronologically(measurements);
  const runs = ordered.map((measurement, idx) =>
    analyzeSingleRun(measurement, idx + 1, sections, zones, defaultSpeedLimitKph),
  );

  const defaultComparison =
    runs.length >= 2 ? compareRuns(runs[0], runs[runs.length - 1]) : null;

  return { runs, defaultComparison };
}
