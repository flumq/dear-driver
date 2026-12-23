import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";

import DiagnosticPdf from "@/components/reports/DiagnosticPdf";
import {
  cohortById,
  isStudentNumber,
  studentKey,
  type RecorderStudent,
} from "@/lib/assessment/identity";
import { parseMeasurement, type Measurement } from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";
import { buildDrivingReport } from "@/lib/report-builder";
import { createRiskMapDataUrl } from "@/lib/report-map";

const ZONE_TYPES = [
  "bus-stop",
  "stop-line",
  "school-zone",
  "roundabout",
  "construction",
  "other",
] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validZone(value: unknown): value is DetailZone {
  if (!isObject(value)) return false;

  const zone = value as Partial<DetailZone>;

  return (
    typeof zone.id === "string" &&
    typeof zone.name === "string" &&
    typeof zone.type === "string" &&
    ZONE_TYPES.includes(zone.type as (typeof ZONE_TYPES)[number]) &&
    typeof zone.lat === "number" &&
    Number.isFinite(zone.lat) &&
    Math.abs(zone.lat) <= 90 &&
    typeof zone.lng === "number" &&
    Number.isFinite(zone.lng) &&
    Math.abs(zone.lng) <= 180 &&
    typeof zone.radiusM === "number" &&
    Number.isFinite(zone.radiusM) &&
    zone.radiusM > 0 &&
    (zone.speedLimitKph === null ||
      (typeof zone.speedLimitKph === "number" &&
        Number.isFinite(zone.speedLimitKph) &&
        zone.speedLimitKph > 0)) &&
    typeof zone.stopRequired === "boolean" &&
    typeof zone.stopSpeedThresholdKph === "number" &&
    Number.isFinite(zone.stopSpeedThresholdKph) &&
    zone.stopSpeedThresholdKph >= 0 &&
    typeof zone.minimumStopSeconds === "number" &&
    Number.isFinite(zone.minimumStopSeconds) &&
    zone.minimumStopSeconds > 0 &&
    typeof zone.note === "string"
  );
}

function ownedMeasurement(value: unknown, ownerKey: string): Measurement {
  const parsed = parseMeasurement(value);

  if (parsed.participantCode !== ownerKey) {
    throw new Error("주행 기록이 선택한 교육기수·교육생번호와 다릅니다.");
  }

  const name =
    isObject(value) && typeof value.name === "string" ? value.name : undefined;

  return {
    ...parsed,
    name,
  };
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();

    if (!isObject(body) || !isObject(body.student)) {
      throw new Error("교육생 정보를 확인해주세요.");
    }

    const student: RecorderStudent = {
      cohortId:
        typeof body.student.cohortId === "string"
          ? body.student.cohortId.trim()
          : "",
      studentNumber:
        typeof body.student.studentNumber === "string"
          ? body.student.studentNumber.trim()
          : "",
    };

    const cohort = cohortById(student.cohortId);

    if (!cohort || !isStudentNumber(student.studentNumber)) {
      throw new Error("교육기수를 고르고 교육생번호는 숫자 1~6자리로 입력해주세요.");
    }

    if (
      !Array.isArray(body.measurements) ||
      body.measurements.length === 0 ||
      body.measurements.length > 20
    ) {
      throw new Error("주행 JSON을 1개 이상, 20개 이하로 연결해주세요.");
    }

    if (!Array.isArray(body.zones) || !body.zones.every(validZone)) {
      throw new Error("상세구역 데이터 형식이 올바르지 않습니다.");
    }

    const defaultSpeedLimitKph = body.defaultSpeedLimitKph;

    if (
      defaultSpeedLimitKph !== null &&
      (typeof defaultSpeedLimitKph !== "number" ||
        !Number.isFinite(defaultSpeedLimitKph) ||
        defaultSpeedLimitKph <= 0)
    ) {
      throw new Error("기본 제한속도를 확인해주세요.");
    }

    if (
      typeof body.instructorComment !== "string" ||
      body.instructorComment.length > 5000
    ) {
      throw new Error("교수 의견을 확인해주세요.");
    }

    if (
      body.evaluatorName !== null &&
      (typeof body.evaluatorName !== "string" || body.evaluatorName.length > 80)
    ) {
      throw new Error("평가자 이름을 확인해주세요.");
    }

    const ownerKey = studentKey(student);
    const measurements = body.measurements.map((item) =>
      ownedMeasurement(item, ownerKey),
    );

    const sampleCount = measurements.reduce(
      (sum, item) => sum + item.samples.length,
      0,
    );

    if (sampleCount > 100000) {
      throw new Error("이번 요청은 최대 100,000개 샘플을 지원합니다.");
    }

    const report = buildDrivingReport({
      educationNumber: ownerKey,
      studentName: "",
      measurements,
      zones: body.zones,
      defaultSpeedLimitKph,
    });

    const featured = [
      ...report.events,
      ...report.comfortEvents.slice(0, Math.max(0, 6 - report.events.length)),
    ].slice(0, 6);

    await Promise.all(
      featured.map(async (event) => {
        event.mapDataUrl =
          (await createRiskMapDataUrl(event.clipSamples, event.name, {
            severity: event.severity,
            routeContext: report.allRoutePoints,
          })) ?? undefined;
      }),
    );

    const buffer = await renderToBuffer(
      createElement(DiagnosticPdf, {
        data: {
          ...report,
          cohortLabel: cohort.label,
          studentNumber: student.studentNumber,
          instructorComment: body.instructorComment,
          evaluatorName: body.evaluatorName,
        },
      }) as Parameters<typeof renderToBuffer>[0],
    );

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="diagnosis.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "진단지 PDF를 만들지 못했습니다.",
      },
      { status: 400 },
    );
  }
}
