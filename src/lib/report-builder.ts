import type {
  DrivingSample,
  Measurement,
} from "@/lib/driving";

import {
  analyzeGlobalDriving,
  type DetailZone,
  type GlobalRiskEvent,
} from "@/lib/global-risk-analysis";

export type RiskClipSample = {
  timestamp: string;
  lat: number | null;
  lng: number | null;
  speedKph: number | null;
};

export type ReportEvent = GlobalRiskEvent & {
  sessionName: string;
  clipSamples: RiskClipSample[];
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

export type DrivingReportData = {
  version: "REPORT-01";

  educationNumber: string;
  studentName: string;
  issuedAt: string;

  cohortLabel?: string;
  studentNumber?: string;
  instructorComment?: string;
  evaluatorName?: string | null;

  recordCount: number;
  sampleCount: number;

  summary: string;
  events: ReportEvent[];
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
    typeof sample.gpsAccuracyM === "number" &&
    Number.isFinite(sample.gpsAccuracyM) &&
    sample.gpsAccuracyM >= 0 &&
    sample.gpsAccuracyM <= 15
  );
}

function zoneInstruction(zone: DetailZone) {
  switch (zone.type) {
    case "bus-stop":
      return "정류장 진입 전 충분히 감속하고, 승하차 공간과 보행자를 확인하세요. 출발 전 승객의 탑승 상태와 문 닫힘을 별도로 확인하세요.";

    case "stop-line":
      return "정지선에 접근하기 전에 속도를 줄이고, 정지 위치와 주변 시야를 확인한 뒤 출발하세요.";

    case "school-zone":
      return "적용 제한속도와 보행자 움직임을 확인하고, 가려진 공간에서 사람이 나올 가능성에 대비하세요.";

    case "construction":
      return "임시 차로와 작업자 위치를 확인하고, 안내 표지에 맞춰 여유 있게 감속하세요.";

    case "roundabout":
      return "진입 전에 속도를 조절하고 회전 차량과 보행자를 확인하세요. 회전 중에는 급한 가감속을 줄이세요.";

    default:
      return zone.note || "진입 전에 주변 상황을 확인하고 속도를 여유 있게 조절하세요.";
  }
}

export function buildDrivingReport(input: {
  educationNumber: string;
  studentName: string;
  measurements: Measurement[];
  zones: DetailZone[];
  defaultSpeedLimitKph: number | null;
}): DrivingReportData {
  const events: ReportEvent[] = [];
  const zoneReviews: ZoneReview[] = [];
  const limitations = new Set<string>();

  for (const measurement of input.measurements) {
    const result = analyzeGlobalDriving(
      measurement,
      [], // 코스 포함 여부로 기본 분석을 제한하지 않음
      input.zones,
      {
        defaultSpeedLimitKph: input.defaultSpeedLimitKph,
        maxGapSeconds: 2,
        maxGpsAccuracyM: 15,
        sectionSpeedLimits: {},
      },
    );

    const sessionName =
      measurement.name ?? measurement.sessionId;

    for (const event of result.events) {
      const started = Date.parse(event.startedAt);
      const ended = Date.parse(event.endedAt);
      const clipSamples = measurement.samples
        .filter((sample) => {
          const timestamp = Date.parse(sample.timestamp);
          return timestamp >= started && timestamp <= ended;
        })
        .slice(0, 20)
        .map((sample) => ({
          timestamp: sample.timestamp,
          lat: sample.lat,
          lng: sample.lng,
          speedKph: sample.speedKph,
        }));

      const improvementAdvice =
        event.type === "speeding" || event.type === "longSpeeding"
          ? "속도 표지와 도로 상황을 먼저 확인합니다. 구간에 들어가기 전에 속도를 미리 줄이고 여유 있게 달리세요."
          : event.type === "rapidAcceleration" || event.type === "rapidStart"
            ? "출발 전에 승하차가 끝났는지와 문이 닫혔는지 확인합니다. 출발 후에는 페달을 천천히 밟아 속도가 자연스럽게 올라가게 하세요."
            : event.type === "rapidDeceleration" || event.type === "rapidStop"
              ? "앞에 멈춤이 필요한 곳을 미리 보고 브레이크 시점을 조금 앞당깁니다. 승객이 흔들리지 않게 점차 속도를 줄이세요."
              : "회전하기 전에 속도를 충분히 줄이고 주변 차량과 보행자를 확인합니다. 회전하는 동안 방향과 속도를 급하게 바꾸지 마세요.";

      events.push({
        ...event,
        sessionName,
        clipSamples,
        improvementAdvice,
      });
    }

    for (const note of result.notes) {
      limitations.add(note);
    }

    for (const zone of input.zones) {
      const inside = measurement.samples.filter(
        (sample) =>
          positionUsable(sample) &&
          distanceM(
            { lat: sample.lat!, lng: sample.lng! },
            zone,
          ) <= zone.radiusM,
      );

      if (inside.length === 0) continue;

      const speeds = inside
        .map((sample) => sample.speedKph)
        .filter((value): value is number => value !== null);

      const strengths: string[] = [];
      const improvements: string[] = [];

      const maxSpeed =
        speeds.length > 0
          ? speeds.reduce((maximum, value) => Math.max(maximum, value), 0)
          : null;

      const meanSpeed =
        speeds.length > 0
          ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length
          : null;

      if (zone.speedLimitKph !== null && maxSpeed !== null) {
        if (maxSpeed <= zone.speedLimitKph) {
          strengths.push(
            `관측된 차속은 설정 제한속도 ${zone.speedLimitKph}km/h 이하였습니다.`,
          );
        } else {
          improvements.push(
            `설정 제한속도 ${zone.speedLimitKph}km/h를 넘은 샘플이 있습니다. 최대 기록 차속은 ${maxSpeed.toFixed(1)}km/h입니다.`,
          );
        }
      }

      const stops = result.stopObservations.filter(
        (observation) =>
          observation.id.startsWith(`${zone.id}-`),
      );

      if (zone.stopRequired) {
        if (
          stops.length > 0 &&
          stops.every(
            (observation) =>
              observation.status === "설정상 정지 관측",
          )
        ) {
          strengths.push(
            "각 관측 구간에서 설정한 저속 유지 조건이 관측되었습니다. 완전 정지 또는 정확한 정지 위치를 확인한 결과는 아닙니다.",
          );
        } else if (
          stops.some(
            (observation) =>
              observation.status === "정지 미확인",
          )
        ) {
          improvements.push(
            "일부 관측 구간에서 설정한 정지 유지 조건을 확인하지 못했습니다. 실제 정지 여부는 원본 기록과 현장 상황을 검토하세요.",
          );
        } else {
          improvements.push(
            "정지 여부를 판단하기에 기록이 부족합니다.",
          );
        }
      }

      const relatedEvents = result.events.filter(
        (event) =>
          event.position !== null &&
          distanceM(event.position, zone) <= zone.radiusM,
      );

      if (relatedEvents.length > 0) {
        improvements.push(
          `이 구역 주변에서 ${[
            ...new Set(relatedEvents.map((event) => event.name)),
          ].join(", ")} 후보가 검출됐습니다.`,
        );
      }

      if (strengths.length === 0) {
        strengths.push(
          "이번 기록만으로 별도의 긍정 평가를 확정하지 않았습니다.",
        );
      }

      if (improvements.length === 0) {
        improvements.push(
          "검사 가능한 범위에서 별도 개선 후보가 확인되지 않았습니다. 주변 확인과 승하차 안전 여부는 이 GPS 기록으로 평가하지 않았습니다.",
        );
      }

      zoneReviews.push({
        sessionName,
        zoneName: zone.name,
        sampleCount: inside.length,
        maxSpeedKph: maxSpeed,
        meanSpeedKph: meanSpeed,
        strengths,
        improvements,
        recommendedAction: [
          zoneInstruction(zone),
          zone.note,
        ].filter(Boolean).join(" "),
      });
    }
  }

  const passengerAdvice = new Set<string>();

  for (const event of events) {
    switch (event.type) {
      case "rapidAcceleration":
      case "rapidStart":
        passengerAdvice.add(
          "급한 출발·가속은 서 있는 승객의 균형 유지에 부담을 줄 수 있습니다. 출발 전 승하차 상태를 확인하고 가속을 점진적으로 높이세요.",
        );
        break;

      case "rapidDeceleration":
      case "rapidStop":
        passengerAdvice.add(
          "급한 감속은 승객의 몸이 앞으로 쏠리는 원인이 될 수 있습니다. 전방 상황을 일찍 확인해 여유 있게 감속하되, 긴급 상황에서는 사고 회피를 위한 제동이 우선입니다.",
        );
        break;

      case "rapidTurn":
      case "rapidUTurn":
        passengerAdvice.add(
          "회전 중에는 승객이 옆으로 쏠릴 수 있습니다. 진입 전에 속도를 조절하고 회전 중 급한 가감속을 줄이세요.",
        );
        break;

      case "speeding":
      case "longSpeeding":
        passengerAdvice.add(
          "높은 속도는 돌발 상황에서 감속 여유를 줄일 수 있습니다. 위치별 제한속도를 확인하고 충분한 안전 여유를 확보하세요.",
        );
        break;
    }
  }

  if (passengerAdvice.size === 0) {
    passengerAdvice.add(
      "검출 가능한 위험운전 후보가 없더라도 승객의 편안함이 확인된 것은 아닙니다. 점진적 가감속과 승하차 확인을 기본 원칙으로 유지하세요.",
    );
  }

  limitations.add(
    "승객 관점 안내는 측정 결과에 기초한 일반적인 교육 정보이며 실제 승객 의견이나 부상 위험의 개별 진단이 아닙니다.",
  );

  limitations.add(
    "구역별 통계는 해당 기록에서 관측된 모든 방문을 합산합니다. 각 통과 회차를 나누어 평가한 결과는 아닙니다.",
  );

  limitations.add(
    "표본 평균 차속은 시간가중 평균이 아닙니다. 기록 간격이 불규칙하면 해석에 주의해야 합니다.",
  );

  limitations.add(
    "공식 점수 산식이 확정되지 않아 종합점수는 산출하지 않았습니다.",
  );

  return {
    version: "REPORT-01",
    educationNumber: input.educationNumber,
    studentName: input.studentName,
    issuedAt: new Date().toISOString(),

    recordCount: input.measurements.length,
    sampleCount: input.measurements.reduce(
      (sum, measurement) => sum + measurement.samples.length,
      0,
    ),

    summary:
      `전체 기록에서 위험운전 후보 ${events.length}건을 검출했습니다. ` +
      "후보 수는 법규 위반 횟수 또는 공식 평가 점수가 아닙니다. " +
      "데이터 누락과 판정 보류 항목을 함께 확인하세요.",

    events,
    zoneReviews,
    passengerAdvice: [...passengerAdvice],
    limitations: [...limitations],
  };
}