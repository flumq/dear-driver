import type {
  DrivingSample,
  Measurement,
} from "@/lib/driving";

import {
  analyzeGlobalDriving,
  type DetailZone,
  type DrivingMetrics,
  type GlobalRiskEvent,
  type Risk10SummaryItem,
} from "@/lib/global-risk-analysis";

export type RiskClipSample = {
  timestamp: string;
  lat: number | null;
  lng: number | null;
  speedKph: number | null;
  isFocus?: boolean;
};

export type ReportEvent = GlobalRiskEvent & {
  sessionName: string;
  clipSamples: RiskClipSample[];
  featureSummary: string;
  speedFlowLabel: string;
  feedbackText: string;
  actionSteps: string;
  improvementAdvice: string;
  mapDataUrl?: string;
};

export type ZoneReview = {
  sessionName: string;
  zoneName: string;

  sampleCount: number;
  maxSpeedKph: number | null;
  meanSpeedKph: number | null;

  strengths: string[];
  improvements: string[];
  recommendedAction: string;
};

export type DomainScore = {
  id: string;
  label: string;
  weightLabel: string;
  score: number | null;
  grade: "우수" | "양호" | "보통" | "미흡" | "미평가";
  observation: string;
  action: string;
};

export type CoachingCard = {
  id: string;
  title: string;
  iconType: "brake" | "accel" | "turn" | "speed" | "stop" | "indicator" | "gaze" | "door";
  evidence: string;
  nextAction: string;
};

export type PassengerPersonaFeedback = {
  persona: "고령자" | "일반인" | "어린이";
  headline: string;
  trait: string;
  drivingPoint: string;
  requestQuote: string;
};

export type DrivingReportData = {
  version: "REPORT-02";

  educationNumber: string;
  studentName: string;
  issuedAt: string;
  defaultSpeedLimitKph: number | null;

  cohortLabel?: string;
  studentNumber?: string;
  instructorComment?: string;
  evaluatorName?: string | null;

  recordCount: number;
  sampleCount: number;

  metrics: DrivingMetrics;
  risk10Summary: Risk10SummaryItem[];
  domainScores: DomainScore[];
  coachingCards: CoachingCard[];
  passengerPersonas: PassengerPersonaFeedback[];

  summary: string;
  keyInsights: string[];
  drivingType: {
    label: string;
    strength: string;
    improve: string;
  };

  events: ReportEvent[];
  comfortEvents: ReportEvent[];
  allRoutePoints: { lat: number; lng: number }[];
  zoneReviews: ZoneReview[];

  passengerAdvice: string[];
  limitations: string[];
};

function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  const radians = Math.PI / 180;

  return (
    Math.hypot(
      (b.lng - a.lng) *
        radians *
        Math.cos(((a.lat + b.lat) / 2) * radians),
      (b.lat - a.lat) * radians,
    ) * 6371000
  );
}

function positionUsable(sample: DrivingSample) {
  return (
    sample.lat !== null &&
    sample.lng !== null &&
    (sample.gpsAccuracyM === null ||
      sample.gpsAccuracyM === undefined ||
      (typeof sample.gpsAccuracyM === "number" &&
        Number.isFinite(sample.gpsAccuracyM) &&
        sample.gpsAccuracyM >= 0 &&
        sample.gpsAccuracyM <= 15))
  );
}

function formatClock(sec: number) {
  const whole = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function gradeFromScore(score: number | null): DomainScore["grade"] {
  if (score === null) return "미평가";
  if (score >= 90) return "우수";
  if (score >= 80) return "양호";
  if (score >= 70) return "보통";
  return "미흡";
}

function buildEventCoaching(event: GlobalRiskEvent): {
  featureSummary: string;
  speedFlowLabel: string;
  feedbackText: string;
  actionSteps: string;
  improvementAdvice: string;
} {
  const s0 = event.startSpeedKph !== null ? event.startSpeedKph.toFixed(1) : "-";
  const s1 = event.endSpeedKph !== null ? event.endSpeedKph.toFixed(1) : "-";
  const sMin = event.minSpeedKph !== null ? event.minSpeedKph.toFixed(1) : "-";
  const sMax = event.maxSpeedKph !== null ? event.maxSpeedKph.toFixed(1) : "-";

  const deltaText =
    event.speedDeltaKph !== null
      ? `속도 변화 ${event.speedDeltaKph > 0 ? "+" : ""}${event.speedDeltaKph.toFixed(1)}km/h${
          event.speedDeltaPct !== null
            ? ` (${event.speedDeltaPct > 0 ? "+" : ""}${event.speedDeltaPct.toFixed(1)}%)`
            : ""
        }`
      : "";

  const speedFlowLabel = `${s0} → ${s1} km/h (관측 범위 ${sMin}~${sMax}km/h)`;
  const durLabel =
    event.durationSeconds > 0 ? `약 ${event.durationSeconds.toFixed(1)}초 동안` : "순간";

  let featureSummary = "";
  let feedbackText = "";
  let actionSteps = "";

  switch (event.type) {
    case "speeding":
    case "longSpeeding":
      featureSummary =
        `${durLabel} 최고 ${event.peakValue.toFixed(1)}km/h를 기록` +
        (event.speedLimitAtPeakKph ? ` (기준 제한속도 ${event.speedLimitAtPeakKph}km/h)` : "") +
        `했습니다. ${deltaText}.`;
      feedbackText =
        "제한속도를 초과하면 전방 돌발 상황에서의 정지 거리가 길어지고, 급제동으로 이어져 입석 승객의 넘어짐 위험이 커집니다.";
      actionSteps = "속도 표지 미리 확인 → 진입 전 가속 페달 해제 → 일정 속도 유지";
      break;

    case "rapidAcceleration":
      featureSummary =
        `약 ${s0} → ${s1}km/h로 가속하며 최대 +${event.peakValue.toFixed(1)}(km/h)/s의 가속도가 기록되었습니다. ${deltaText}.`;
      feedbackText =
        "갑작스러운 가속은 서 있는 승객과 노약자가 뒤로 쏠려 손잡이를 놓치게 만들 수 있습니다. 특히 정류장 출발 직후에는 좌석 착석을 확인하세요.";
      actionSteps = "출발 전 실내·문 닫힘 확인 → 페달 2단계 분할 가속 → 목표 속도 완만 진입";
      break;

    case "rapidStart":
      featureSummary =
        `정차·저속(${s0}km/h)에서 출발하며 최대 +${event.peakValue.toFixed(1)}(km/h)/s의 급출발이 관측되었습니다. ${deltaText}.`;
      feedbackText =
        "승객이 착석하거나 손잡이를 잡기 전에 강하게 출발하면 넘어짐 사고의 주요 원인이 됩니다. 차량이 완전히 구르기 시작한 뒤 힘을 더하세요.";
      actionSteps = "승객 안전 확인 → 브레이크 해제 후 관성 출발 → 천천히 가속 페달 압력 증가";
      break;

    case "rapidDeceleration":
    case "rapidStop":
      featureSummary =
        `${durLabel} 약 ${s0} → ${s1}km/h로 감속하며 최대 ${event.maxDecelKphPerSec?.toFixed(1) ?? (-event.peakValue).toFixed(1)}(km/h)/s의 제동이 관측되었습니다. ${deltaText}.`;
      feedbackText =
        "정지선·코너·앞차에 가까워진 뒤 한 번에 브레이크를 밟으면 승객이 앞으로 강하게 쏠립니다. 전방 흐름을 미리 읽고 두 단계로 나눠 감속하세요(긴급 회피 상황은 즉시 제동 우선).";
      actionSteps = "전방 정지 지점 조기 인지 → 가속 해제·엔진브레이크 활용 → 분할 제동으로 정차";
      break;

    case "rapidLeftTurn":
    case "rapidRightTurn":
    case "rapidUTurn":
      featureSummary =
        `${durLabel} ${s0} → ${s1}km/h 주행 중 약 ${Math.abs(event.headingChangeDeg ?? event.peakValue).toFixed(0)}° 방향 전환이 관측되었습니다. ${deltaText}.`;
      feedbackText =
        "충분히 감속하지 않고 회전하거나 회전 도중 제동하면 원심력과 앞 쏠림이 겹쳐 서 있는 승객이 옆으로 흔들립니다. 버스 뒷바퀴 내륜차와 보행자 사각지대도 함께 확인하세요.";
      actionSteps = "직선에서 충분히 감속 → 보행자·내륜차 확인 → 일정 속도로 부드럽게 선회 → 정렬 후 가속";
      break;

    case "rapidLaneChange":
      featureSummary =
        `${durLabel} ${s0} → ${s1}km/h 주행 중 S자 방향 변화(누적 ${event.peakValue.toFixed(0)}°)가 추정되었습니다.`;
      feedbackText =
        "빠른 속도로 차로를 급하게 변경하면 승객이 좌우로 크게 흔들리며, 옆 차로 차량과의 추돌·사각지대 위험이 커집니다.";
      actionSteps = "방향지시등 조기 점등 → 거울·사각지대 확인 → 완만한 각도로 천천히 차로 이동";
      break;

    case "comfortBrake":
      featureSummary =
        `승객 배려 기준: ${durLabel} ${s0} → ${s1}km/h로 감속 (최대 ${event.maxDecelKphPerSec?.toFixed(1) ?? (-event.peakValue).toFixed(1)}(km/h)/s). ${deltaText}.`;
      feedbackText =
        "법규상 급제동 임계치(-9 km/h/s)에는 미치지 않지만, 입석 승객이나 짐을 든 승객이 앞으로 쏠릴 수 있는 제동입니다. 브레이크 시작 시점을 1~2초 앞당겨 보세요.";
      actionSteps = "정차·감속 구간 조기 예측 → 1차 부드러운 예비 제동 → 속도 줄인 뒤 부드러운 정지";
      break;

    case "comfortAccel":
      featureSummary =
        `승객 배려 기준: ${durLabel} ${s0} → ${s1}km/h로 가속 (최대 +${event.peakValue.toFixed(1)}(km/h)/s). ${deltaText}.`;
      feedbackText =
        "공식 급가속 기준 미만이지만 정차·저속 구간에서 가속이 다소 빠릅니다. 출발 후 2~3초간 여유 있게 페달을 밟아 승객의 균형 유지를 도우세요.";
      actionSteps = "출발 직후 페달 급답 금지 → 차체 안정 확인 → 점진적 가속";
      break;

    case "comfortCorner":
      featureSummary =
        `승객 배려 기준: ${durLabel} ${s0} → ${s1}km/h 선회 구간에서 약 ${Math.abs(event.headingChangeDeg ?? event.peakValue).toFixed(0)}° 방향 변화 (${formatClock(event.offsetStartSec)}~${formatClock(event.offsetEndSec)}).`;
      feedbackText =
        "저속 구간이라도 방향 전환 중에 브레이크·재가속이 겹치면 서 있는 승객과 어린이가 옆으로 쏠립니다. 코너 진입 전에 속도를 맞추고 회전 중에는 페달 조작을 최소화하세요.";
      actionSteps = "코너 진입 전 감속 → 주변·사각지대 확인 → 일정 속도로 회전 → 차체 정렬 후 가속";
      break;
  }

  return {
    featureSummary,
    speedFlowLabel,
    feedbackText,
    actionSteps,
    improvementAdvice: `${feedbackText} 실천 방법: ${actionSteps}`,
  };
}

function zoneInstruction(zone: DetailZone) {
  switch (zone.type) {
    case "bus-stop":
      return "정류장 진입 전 충분히 감속하고, 승하차 공간과 보행자를 확인하세요. 출발 전 승객의 탑승 상태와 문 닫힘을 확인하세요.";
    case "stop-line":
      return "정지선에 접근하기 전에 속도를 줄이고, 정지 위치와 주변 시야를 확인한 뒤 출발하세요.";
    case "school-zone":
      return "적용 제한속도와 보행자 움직임을 확인하고, 가려진 공간에서 어린이가 나올 가능성에 대비하세요.";
    case "construction":
      return "임시 차로와 작업자 위치를 확인하고, 안내 표지에 맞춰 여유 있게 감속하세요.";
    case "roundabout":
      return "진입 전에 속도를 조절하고 회전 차량과 보행자를 확인하세요. 회전 중에는 급한 가감속을 줄이세요.";
    default:
      return zone.note || "진입 전에 주변 상황을 확인하고 속도를 여유 있게 조절하세요.";
  }
}

function mergeMetrics(list: DrivingMetrics[]): DrivingMetrics {
  if (list.length === 0) {
    return {
      sampleCount: 0,
      validGpsCount: 0,
      durationSeconds: 0,
      movingDurationSeconds: 0,
      totalDistanceM: 0,
      stopCount: 0,
      avgMovingSpeedKph: null,
      maxSpeedKph: null,
      maxAccelKphPerSec: null,
      maxDecelKphPerSec: null,
      harshRatioPct: 0,
      smoothnessScore: null,
      headingSource: "none",
    };
  }

  if (list.length === 1) return list[0];

  const movingDur = list.reduce((s, m) => s + m.movingDurationSeconds, 0);
  const weightedSpeed = list.reduce(
    (s, m) => s + (m.avgMovingSpeedKph ?? 0) * m.movingDurationSeconds,
    0,
  );
  const maxSpeeds = list.map((m) => m.maxSpeedKph).filter((v): v is number => v !== null);
  const maxAccs = list.map((m) => m.maxAccelKphPerSec).filter((v): v is number => v !== null);
  const maxDecs = list.map((m) => m.maxDecelKphPerSec).filter((v): v is number => v !== null);
  const smoothScores = list.map((m) => m.smoothnessScore).filter((v): v is number => v !== null);
  const weightedHarsh = list.reduce((s, m) => s + m.harshRatioPct * m.movingDurationSeconds, 0);

  return {
    sampleCount: list.reduce((s, m) => s + m.sampleCount, 0),
    validGpsCount: list.reduce((s, m) => s + m.validGpsCount, 0),
    durationSeconds: Number(list.reduce((s, m) => s + m.durationSeconds, 0).toFixed(1)),
    movingDurationSeconds: Number(movingDur.toFixed(1)),
    totalDistanceM: Number(list.reduce((s, m) => s + m.totalDistanceM, 0).toFixed(1)),
    stopCount: list.reduce((s, m) => s + m.stopCount, 0),
    avgMovingSpeedKph: movingDur > 0 ? Number((weightedSpeed / movingDur).toFixed(1)) : null,
    maxSpeedKph: maxSpeeds.length > 0 ? Math.max(...maxSpeeds) : null,
    maxAccelKphPerSec: maxAccs.length > 0 ? Math.max(...maxAccs) : null,
    maxDecelKphPerSec: maxDecs.length > 0 ? Math.min(...maxDecs) : null,
    harshRatioPct: movingDur > 0 ? Number((weightedHarsh / movingDur).toFixed(1)) : 0,
    smoothnessScore:
      smoothScores.length > 0
        ? Math.round(smoothScores.reduce((a, b) => a + b, 0) / smoothScores.length)
        : null,
    headingSource: list.some((m) => m.headingSource === "measured")
      ? "measured"
      : list.some((m) => m.headingSource === "gps-derived")
        ? "gps-derived"
        : "none",
  };
}

function buildContextClip(
  samples: DrivingSample[],
  startedAt: string,
  endedAt: string,
  padSeconds = 4,
): RiskClipSample[] {
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(endedAt);

  return samples
    .filter((sample) => {
      const t = Date.parse(sample.timestamp);
      return t >= startMs - padSeconds * 1000 && t <= endMs + padSeconds * 1000;
    })
    .slice(0, 30)
    .map((sample) => {
      const t = Date.parse(sample.timestamp);
      return {
        timestamp: sample.timestamp,
        lat: sample.lat,
        lng: sample.lng,
        speedKph: sample.speedKph,
        isFocus: t >= startMs && t <= endMs,
      };
    });
}

function buildPassengerPersonas(
  events: GlobalRiskEvent[],
  comfortEvents: GlobalRiskEvent[],
): PassengerPersonaFeedback[] {
  const all = [...events, ...comfortEvents];
  const hasBrake = all.some(
    (e) =>
      e.type === "rapidDeceleration" ||
      e.type === "rapidStop" ||
      e.type === "comfortBrake",
  );
  const hasTurn = all.some(
    (e) =>
      e.type === "rapidLeftTurn" ||
      e.type === "rapidRightTurn" ||
      e.type === "rapidUTurn" ||
      e.type === "comfortCorner",
  );
  const hasAccel = all.some(
    (e) =>
      e.type === "rapidAcceleration" ||
      e.type === "rapidStart" ||
      e.type === "comfortAccel",
  );
  const hasSpeed = all.some((e) => e.type === "speeding" || e.type === "longSpeeding");

  const focusTopic = hasBrake
    ? {
        elderHead: "앞으로 쏠리지 않도록 정지 전 감속 여유가 더 필요합니다.",
        adultHead: "서 있을 때 균형을 유지할 수 있게 부드러운 제동을 부탁드립니다.",
        childHead: "정지할 때 앞좌석에 부딪히지 않도록 천천히 멈춰 주세요.",
        point: "주행 중 제동 감속도가 크게 올라간 구간이 확인되었습니다.",
        quote: "정지선이나 정류장이 가까워지면 미리 속도를 줄여 주세요. 한 번에 강하게 브레이크를 밟으면 몸이 앞으로 크게 쏠립니다.",
      }
    : hasTurn
      ? {
          elderHead: "옆으로 쏠리지 않도록 회전의 여유가 더 필요합니다.",
          adultHead: "짐을 들고 서 있을 때 옆 쏠림이 부담될 수 있습니다.",
          childHead: "주변에 부딪히지 않도록 회전 진입 전 속도를 더 낮춰 주세요.",
          point: "회전 구간에 들어가기 전에 속도를 더 낮춰 접근할 필요가 있는 부분이 있습니다.",
          quote: "저는 일어서거나 자리를 옮길 때 손잡이를 다시 잡는 데 시간이 걸립니다. 굽은 길에 들어가기 전에 충분히 감속해 주세요.",
        }
      : hasAccel
        ? {
            elderHead: "출발 직후 균형을 잡을 수 있도록 천천히 가속해 주세요.",
            adultHead: "입석 상태에서 뒤로 쏠리지 않게 점진적 가속이 필요합니다.",
            childHead: "자리에 앉을 시간을 주고 부드럽게 출발해 주세요.",
            point: "출발 및 가속 구간에서 속도 증가율이 다소 높은 장면이 관측되었습니다.",
            quote: "버스가 움직이기 시작할 때 손잡이를 잡지 못하면 중심을 잃기 쉽습니다. 조금만 천천히 속도를 올려 주세요.",
          }
        : hasSpeed
          ? {
              elderHead: "갑작스러운 정차에 대비할 수 있도록 속도를 낮춰 주세요.",
              adultHead: "제한속도를 지키면 돌발 상황에서도 안정감이 커집니다.",
              childHead: "안전한 속도로 이동해 주변 위험을 미리 피할 수 있게 해 주세요.",
              point: "제한속도를 크게 초과한 구간이 관측되었습니다.",
              quote: "속도가 높으면 작은 정체나 신호 변화에도 급브레이크로 이어지기 쉽습니다. 여유 있는 속도로 운행해 주세요.",
            }
          : {
              elderHead: "지금처럼 여유 있는 승하차와 부드러운 정차를 유지해 주세요.",
              adultHead: "안정적인 속도 흐름이 유지되고 있습니다.",
              childHead: "급한 움직임 없이 편안하게 이동할 수 있었습니다.",
              point: "측정 구간에서 큰 위험운전 후보는 확인되지 않았습니다.",
              quote: "계속해서 출발 전 승객 확인과 회전 전 감속 습관을 지켜 주세요. 작은 배려가 안전한 이동을 만듭니다.",
            };

  return [
    {
      persona: "고령자",
      headline: focusTopic.elderHead,
      trait:
        "승하차·자세 전환에 여유가 필요한 승객입니다. 일어서거나 지지물을 다시 잡는 데 시간이 걸리며, 갑작스러운 쏠림이 발생하면 자세를 회복하기 어렵습니다.",
      drivingPoint: focusTopic.point,
      requestQuote: focusTopic.quote,
    },
    {
      persona: "일반인",
      headline: focusTopic.adultHead,
      trait:
        "입석·짐 소지·통로 이동에 따라 안정성이 달라지는 승객입니다. 가방이나 휴대전화로 한 손만 사용하거나 하차 준비 중에는 순간 균형이 흔들리기 쉽습니다.",
      drivingPoint: focusTopic.point,
      requestQuote: focusTopic.quote,
    },
    {
      persona: "어린이",
      headline: focusTopic.childHead,
      trait:
        "키에 맞는 손잡이에 닿기 어렵고 시야가 가려지는 승객입니다. 작은 가감속에도 몸의 흔들림 폭이 커서 보호자 곁에서 이동하는 동안 더욱 세심한 운행이 필요합니다.",
      drivingPoint: focusTopic.point,
      requestQuote: focusTopic.quote,
    },
  ];
}

function buildCoachingCards(
  events: GlobalRiskEvent[],
  comfortEvents: GlobalRiskEvent[],
): CoachingCard[] {
  const cards: CoachingCard[] = [];
  const all = [...events, ...comfortEvents];

  const brakeEvents = all.filter(
    (e) =>
      e.type === "rapidDeceleration" ||
      e.type === "rapidStop" ||
      e.type === "comfortBrake",
  );
  if (brakeEvents.length > 0) {
    const worst = brakeEvents.reduce((a, b) => (b.peakValue > a.peakValue ? b : a));
    cards.push({
      id: "coach-brake",
      title: "정차·감속 구간을 미리 읽고 두 단계로 나눠 브레이크를 밟으세요",
      iconType: "brake",
      evidence: `감속 주의·급감속 ${brakeEvents.length}건이 확인되었습니다(최대 감속도 ${worst.maxDecelKphPerSec?.toFixed(1) ?? (-worst.peakValue).toFixed(1)} km/h/s).`,
      nextAction:
        "정지선·앞차·정류장이 보이면 가속 페달에서 발을 1~2초 먼저 떼고, 가벼운 예비 제동으로 속도를 줄인 뒤 완전히 멈추세요. 긴급 위험 회피 시에는 즉시 제동이 우선입니다.",
    });
  }

  const turnEvents = all.filter(
    (e) =>
      e.type === "rapidLeftTurn" ||
      e.type === "rapidRightTurn" ||
      e.type === "rapidUTurn" ||
      e.type === "comfortCorner",
  );
  if (turnEvents.length > 0) {
    cards.push({
      id: "coach-turn",
      title: "굽은 길과 교차로 진입 전에 감속하고 뒷바퀴 경로를 확인하세요",
      iconType: "turn",
      evidence: `회전·선회 주의 ${turnEvents.length}건이 관측되었습니다.`,
      nextAction:
        "회전할 길에 들어가기 전 직선 구간에서 감속을 마치고, 차체 옆 공간과 뒷바퀴가 지나갈 내륜차·보행자를 함께 확인하세요. 회전 중에는 페달 변화를 줄이고 차체가 정렬된 뒤 완만하게 가속하세요.",
    });
  }

  const accelEvents = all.filter(
    (e) =>
      e.type === "rapidAcceleration" ||
      e.type === "rapidStart" ||
      e.type === "comfortAccel",
  );
  if (accelEvents.length > 0) {
    cards.push({
      id: "coach-accel",
      title: "정류장 출발 시 승객이 균형을 잡을 2초의 여유를 두세요",
      iconType: "accel",
      evidence: `가속·출발 주의 ${accelEvents.length}건이 관측되었습니다.`,
      nextAction:
        "문 닫힘과 좌석·손잡이 상태를 확인한 뒤, 브레이크를 떼고 차량이 자연스럽게 움직이면 가속 페달을 서서히 밟으세요. 특히 0→15km/h 저속 구간의 가속 기울기를 부드럽게 유지하면 승차감이 크게 좋아집니다.",
    });
  }

  const speedEvents = events.filter((e) => e.type === "speeding" || e.type === "longSpeeding");
  if (speedEvents.length > 0) {
    cards.push({
      id: "coach-speed",
      title: "도로 제한속도보다 한 단계 여유 있게 속도를 관리하세요",
      iconType: "speed",
      evidence: `제한속도 초과 후보 ${speedEvents.length}건이 확인되었습니다.`,
      nextAction:
        "제한속도 표지판과 어린이보호구역·정류장 진입 안내를 미리 살피고, 기준 속도에 도달하기 전 가속을 줄이세요. 속도계 확인은 짧게 하고 전방 시야를 넓게 유지하세요.",
    });
  }

  // 기본 핵심 코칭 카드 (항상 실용적 정보 제공)
  if (cards.length < 3) {
    cards.push({
      id: "coach-indicator",
      title: "방향지시등을 켠 뒤 들어갈 자리를 확인하고 움직이세요",
      iconType: "indicator",
      evidence: "버스 정류장 합류 및 차로 변경 시 기본 안전 점검 항목입니다.",
      nextAction:
        "진로를 바꾸기 최소 3초 전에 방향지시등으로 먼저 알리고, 사이드미러와 사각지대의 이륜차·보행자를 확인한 뒤 천천히 이동하세요.",
    });
  }

  if (cards.length < 4) {
    cards.push({
      id: "coach-stop",
      title: "정지선·횡단보도 앞에서는 완전히 멈춘 뒤 주변을 살피세요",
      iconType: "stop",
      evidence: "대형차 사각지대 사고 예방을 위한 핵심 실천 수칙입니다.",
      nextAction:
        "정지 위치에서 바퀴가 완전히 멈춘 것을 확인하고, 우회전·출발 전에는 A필러와 우측 거울에 가려진 보행자·자전거를 고개를 움직여 재확인하세요.",
    });
  }

  return cards.slice(0, 4);
}

export function buildDrivingReport(input: {
  educationNumber: string;
  studentName: string;
  measurements: Measurement[];
  zones: DetailZone[];
  defaultSpeedLimitKph: number | null;
}): DrivingReportData {
  const events: ReportEvent[] = [];
  const comfortEvents: ReportEvent[] = [];
  const zoneReviews: ZoneReview[] = [];
  const limitations = new Set<string>();
  const metricsList: DrivingMetrics[] = [];
  const risk10Agg = new Map<string, Risk10SummaryItem>();
  const allRoutePoints: { lat: number; lng: number }[] = [];

  for (const measurement of input.measurements) {
    const result = analyzeGlobalDriving(
      measurement,
      [],
      input.zones,
      {
        defaultSpeedLimitKph: input.defaultSpeedLimitKph,
        maxGapSeconds: 2,
        maxGpsAccuracyM: 15,
        sectionSpeedLimits: {},
      },
    );

    metricsList.push(result.metrics);

    for (const sample of measurement.samples) {
      if (positionUsable(sample)) {
        allRoutePoints.push({ lat: sample.lat!, lng: sample.lng! });
      }
    }

    for (const item of result.risk10Summary) {
      const prev = risk10Agg.get(item.type);
      if (!prev) {
        risk10Agg.set(item.type, { ...item });
      } else {
        const count = prev.count + item.count;
        const status =
          count > 0
            ? "검출"
            : prev.status === "미검출" || item.status === "미검출"
              ? "미검출"
              : "판단보류";
        risk10Agg.set(item.type, {
          ...prev,
          count,
          status,
          maxMeasuredLabel:
            item.maxMeasuredLabel !== "-" ? item.maxMeasuredLabel : prev.maxMeasuredLabel,
        });
      }
    }

    const sessionName = measurement.name ?? measurement.sessionId;

    for (const event of result.events) {
      const coaching = buildEventCoaching(event);
      events.push({
        ...event,
        sessionName,
        clipSamples: buildContextClip(measurement.samples, event.startedAt, event.endedAt, 4),
        ...coaching,
      });
    }

    for (const event of result.comfortEvents) {
      const coaching = buildEventCoaching(event);
      comfortEvents.push({
        ...event,
        sessionName,
        clipSamples: buildContextClip(measurement.samples, event.startedAt, event.endedAt, 4),
        ...coaching,
      });
    }

    for (const note of result.notes) {
      limitations.add(note);
    }

    for (const zone of input.zones) {
      const inside = measurement.samples.filter(
        (sample) =>
          positionUsable(sample) &&
          distanceM({ lat: sample.lat!, lng: sample.lng! }, zone) <= zone.radiusM,
      );

      if (inside.length === 0) continue;

      const speeds = inside
        .map((sample) => sample.speedKph)
        .filter((value): value is number => value !== null);

      const strengths: string[] = [];
      const improvements: string[] = [];

      const maxSpeed = speeds.length > 0 ? Math.max(...speeds) : null;
      const meanSpeed =
        speeds.length > 0 ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length : null;

      if (zone.speedLimitKph !== null && maxSpeed !== null) {
        if (maxSpeed <= zone.speedLimitKph) {
          strengths.push(`관측된 차속은 설정 제한속도 ${zone.speedLimitKph}km/h 이하였습니다.`);
        } else {
          improvements.push(
            `설정 제한속도 ${zone.speedLimitKph}km/h를 초과했습니다(최대 ${maxSpeed.toFixed(1)}km/h).`,
          );
        }
      }

      const stops = result.stopObservations.filter((observation) =>
        observation.id.startsWith(`${zone.id}-`),
      );

      if (zone.stopRequired) {
        if (stops.length > 0 && stops.every((obs) => obs.status === "설정상 정지 관측")) {
          strengths.push("각 관측 구간에서 설정한 저속 유지·정지 조건이 관측되었습니다.");
        } else if (stops.some((obs) => obs.status === "정지 미확인")) {
          improvements.push("일부 통과에서 정지 유지 조건을 확인하지 못했습니다.");
        } else {
          improvements.push("정지 여부를 판단하기에 기록이 부족합니다.");
        }
      }

      const relatedEvents = result.events.filter(
        (event) =>
          event.position !== null && distanceM(event.position, zone) <= zone.radiusM,
      );

      if (relatedEvents.length > 0) {
        improvements.push(
          `구역 주변에서 ${[...new Set(relatedEvents.map((e) => e.name))].join(", ")} 후보가 검출됐습니다.`,
        );
      }

      if (strengths.length === 0) {
        strengths.push("이번 기록만으로 별도의 긍정 평가를 확정하지 않았습니다.");
      }

      if (improvements.length === 0) {
        improvements.push("검사 가능한 범위에서 별도 개선 후보가 확인되지 않았습니다.");
      }

      zoneReviews.push({
        sessionName,
        zoneName: zone.name,
        sampleCount: inside.length,
        maxSpeedKph: maxSpeed,
        meanSpeedKph: meanSpeed,
        strengths,
        improvements,
        recommendedAction: [zoneInstruction(zone), zone.note].filter(Boolean).join(" "),
      });
    }
  }

  // 전체 경로 포인트가 너무 많으면 균일 샘플링하여 지도 배경 크기를 적정 유지
  const thinnedRoute =
    allRoutePoints.length > 260
      ? allRoutePoints.filter(
          (_, idx) => idx % Math.ceil(allRoutePoints.length / 260) === 0,
        )
      : allRoutePoints;

  const metrics = mergeMetrics(metricsList);
  const risk10Summary = [...risk10Agg.values()];

  // 핵심 영역별 교육 참고 점수 산출 (투명한 단순 감점 기준 명시)
  const speedCount = events.filter((e) => e.type === "speeding" || e.type === "longSpeeding").length;
  const accelBrakeCount = events.filter(
    (e) =>
      e.type === "rapidAcceleration" ||
      e.type === "rapidStart" ||
      e.type === "rapidDeceleration" ||
      e.type === "rapidStop",
  ).length;
  const turnCount = events.filter(
    (e) =>
      e.type === "rapidLeftTurn" ||
      e.type === "rapidRightTurn" ||
      e.type === "rapidUTurn" ||
      e.type === "rapidLaneChange",
  ).length;
  const comfortBrakeCount = comfortEvents.filter((e) => e.type === "comfortBrake").length;
  const comfortCornerCount = comfortEvents.filter((e) => e.type === "comfortCorner").length;

  const speedScore =
    input.defaultSpeedLimitKph === null && input.zones.every((z) => z.speedLimitKph === null)
      ? null
      : Math.max(40, 100 - speedCount * 15);
  const controlScore = Math.max(
    40,
    Math.min(100, 100 - accelBrakeCount * 15 - Math.min(20, comfortBrakeCount * 4)),
  );
  const turnScore =
    metrics.headingSource === "none"
      ? null
      : Math.max(40, Math.min(100, 100 - turnCount * 15 - Math.min(18, comfortCornerCount * 3)));

  const domainScores: DomainScore[] = [
    {
      id: "speed",
      label: "속도 준수",
      weightLabel: "10대 위험행동",
      score: speedScore,
      grade: gradeFromScore(speedScore),
      observation:
        speedScore === null
          ? "제한속도가 설정되지 않아 판단 보류되었습니다. 기본 제한속도 입력 시 점검됩니다."
          : speedCount === 0
            ? `적용 제한속도 대비 과속·장기과속 후보가 없습니다(최고 ${metrics.maxSpeedKph ?? 0}km/h).`
            : `제한속도 +20km/h 초과 후보 ${speedCount}건이 검출되었습니다.`,
      action:
        speedScore === null
          ? "기본 제한속도 또는 구간별 제한속도를 설정해 재분석하세요."
          : "구간 진입 전 속도 표지를 미리 확인하고 여유 있게 감속하세요.",
    },
    {
      id: "control",
      label: "가감속 제어",
      weightLabel: "급출발·급감속",
      score: controlScore,
      grade: gradeFromScore(controlScore),
      observation:
        accelBrakeCount > 0
          ? `10대 위험행동(급가감속·급정지) ${accelBrakeCount}건, 배려 감속 주의 ${comfortBrakeCount}건이 확인되었습니다.`
          : comfortBrakeCount > 0
            ? `공식 급가감속은 없으나 승객이 쏠릴 수 있는 강한 감속이 ${comfortBrakeCount}건 관측되었습니다.`
            : "주행 전반에 걸쳐 급가속·급감속 없이 안정적으로 제어되었습니다.",
      action: "정지선·앞차 인지 후 가속 해제 → 분할 제동 순서로 부드럽게 멈추세요.",
    },
    {
      id: "steering",
      label: "선회·진로변경",
      weightLabel: "회전·차로유지",
      score: turnScore,
      grade: gradeFromScore(turnScore),
      observation:
        turnScore === null
          ? "유효 GPS 이동 또는 방위각이 부족하여 판단 보류되었습니다."
          : turnCount > 0
            ? `급좌우회전·급U턴·급진로변경 후보 ${turnCount}건이 검출되었습니다.`
            : comfortCornerCount > 0
              ? `공식 급회전은 없으나 저속 선회 중 55° 이상 방향 전환 주의 ${comfortCornerCount}건이 관측되었습니다.`
              : "선회와 진로변경 구간에서 큰 급회전 후보가 확인되지 않았습니다.",
      action: "코너 진입 전 직선에서 충분히 감속하고, 회전 중에는 일정 속도를 유지하세요.",
    },
    {
      id: "comfort",
      label: "가감속 완만성",
      weightLabel: "승차감 지표",
      score: metrics.smoothnessScore,
      grade: gradeFromScore(metrics.smoothnessScore),
      observation: `유효 이동 시간 중 큰 속도 변화(|a|≥4.5 km/h/s) 비율은 ${metrics.harshRatioPct}%입니다.`,
      action: "승객이 서 있을 수 있으므로 출발·정차 직전 2초의 페달 조작을 더욱 부드럽게 유지하세요.",
    },
  ];

  const passengerAdvice = new Set<string>();
  for (const event of [...events, ...comfortEvents]) {
    if (event.type === "rapidAcceleration" || event.type === "rapidStart" || event.type === "comfortAccel") {
      passengerAdvice.add(
        "급한 출발·가속은 서 있는 승객의 균형 유지에 부담을 줄 수 있습니다. 출발 전 승하차 상태를 확인하고 가속을 점진적으로 높이세요.",
      );
    } else if (event.type === "rapidDeceleration" || event.type === "rapidStop" || event.type === "comfortBrake") {
      passengerAdvice.add(
        "강한 감속은 승객이 앞으로 쏠리는 원인이 됩니다. 전방 상황을 일찍 확인해 여유 있게 감속하되, 긴급 상황에서는 사고 회피 제동이 우선입니다.",
      );
    } else if (
      event.type === "rapidLeftTurn" ||
      event.type === "rapidRightTurn" ||
      event.type === "rapidUTurn" ||
      event.type === "comfortCorner"
    ) {
      passengerAdvice.add(
        "회전 중에는 승객이 옆으로 쏠릴 수 있습니다. 진입 전에 속도를 조절하고 회전 중 급한 가감속을 줄이세요.",
      );
    } else {
      passengerAdvice.add(
        "높은 속도는 돌발 상황에서 감속 여유를 줄일 수 있습니다. 위치별 제한속도를 확인하고 충분한 안전 여유를 확보하세요.",
      );
    }
  }

  if (passengerAdvice.size === 0) {
    passengerAdvice.add(
      "검출된 위험운전 후보가 없더라도 승객의 편안함이 완전히 보장되는 것은 아닙니다. 점진적 가감속과 승하차 확인을 기본 원칙으로 유지하세요.",
    );
  }

  const keyInsights: string[] = [];
  if (events.length > 0) {
    const namesSummary = [...new Set(events.map((e) => e.name))].join(", ");
    keyInsights.push(
      `10대 위험운전행동 중 총 ${events.length}건(${namesSummary})이 검출되었습니다. 지도에서 해당 위치의 속도와 제동·회전 타이밍을 먼저 점검하세요.`,
    );
  } else {
    keyInsights.push(
      "10대 위험운전행동 공식 임계치에 해당하는 항목은 검출되지 않았습니다.",
    );
  }

  if (comfortEvents.length > 0) {
    const brakeC = comfortEvents.filter((e) => e.type === "comfortBrake").length;
    const cornerC = comfortEvents.filter((e) => e.type === "comfortCorner").length;
    const parts = [
      brakeC > 0 ? `강한 감속 ${brakeC}건` : "",
      cornerC > 0 ? `선회 주의 ${cornerC}건` : "",
    ].filter(Boolean);
    keyInsights.push(
      `공식 위험 임계치 미만이지만 승객 배려가 필요한 장면 ${comfortEvents.length}건${parts.length ? `(${parts.join(", ")})` : ""}이 관측되었습니다. 교육장 저속 주행에서도 승차감을 더 높일 수 있습니다.`,
    );
  } else if (events.length === 0) {
    keyInsights.push(
      `가감속 완만성 비율(큰 속도변화 ${metrics.harshRatioPct}%)이 안정적입니다. 정차 시 승객 확인과 방향지시등 습관을 함께 유지하세요.`,
    );
  }

  const drivingType = {
    label:
      events.length >= 2
        ? "우선 보완 필요"
        : events.length === 1
          ? "부분 보완 권장"
          : comfortEvents.length >= 3
            ? "승차감 세밀화 권장"
            : "안정 주행형",
    strength:
      speedCount === 0 && input.defaultSpeedLimitKph !== null
        ? "제한속도 준수 양호"
        : accelBrakeCount === 0
          ? "급가감속 미검출"
          : "주행 기록 정상 확보",
    improve:
      events.length > 0
        ? events[0].name
        : comfortBrakeCount > 0
          ? "정차 전 감속 여유"
          : comfortCornerCount > 0
            ? "회전 진입 전 감속"
            : "사각지대·승객 확인 유지",
  };

  limitations.add(
    "승객 관점 안내는 측정 결과에 기초한 교육 참고 정보이며 실제 승객 진술이나 부상 위험의 개별 진단이 아닙니다.",
  );
  limitations.add(
    "핵심 영역별 참고 점수(GPS 기반)는 공식 합격/불합격 점수가 아니며, 교육생의 개선 우선순위 안내를 돕기 위한 지표입니다.",
  );

  return {
    version: "REPORT-02",
    educationNumber: input.educationNumber,
    studentName: input.studentName,
    issuedAt: new Date().toISOString(),
    defaultSpeedLimitKph: input.defaultSpeedLimitKph,

    recordCount: input.measurements.length,
    sampleCount: input.measurements.reduce(
      (sum, measurement) => sum + measurement.samples.length,
      0,
    ),

    metrics,
    risk10Summary,
    domainScores,
    coachingCards: buildCoachingCards(events, comfortEvents),
    passengerPersonas: buildPassengerPersonas(events, comfortEvents),

    summary:
      `전체 주행 ${(metrics.totalDistanceM / 1000).toFixed(2)}km (${formatClock(metrics.durationSeconds)})에서 ` +
      `10대 위험운전행동 ${events.length}건, 승객 배려 주의 ${comfortEvents.length}건을 확인했습니다.`,
    keyInsights,
    drivingType,

    events,
    comfortEvents,
    allRoutePoints: thinnedRoute,
    zoneReviews,
    passengerAdvice: [...passengerAdvice],
    limitations: [...limitations],
  };
}