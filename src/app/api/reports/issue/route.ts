import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { prisma } from "@/lib/prisma";
import { importMeasurements } from "@/lib/smartphone-import";
import { buildDrivingReport } from "@/lib/report-builder";

import type { Measurement } from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";

export const runtime = "nodejs";

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function adminAuthorized(request: Request) {
  const expected = process.env.REPORT_ADMIN_KEY;
  const supplied = request.headers
    .get("authorization")
    ?.replace(/^Bearer /, "");

  if (!expected || !supplied) return false;

  return timingSafeEqual(
    Buffer.from(hash(expected), "hex"),
    Buffer.from(hash(supplied), "hex"),
  );
}

function validZone(value: unknown): value is DetailZone {
  if (!value || typeof value !== "object") return false;

  const zone = value as Partial<DetailZone>;

  const types = [
    "bus-stop",
    "stop-line",
    "school-zone",
    "roundabout",
    "construction",
    "other",
  ];

  return (
    typeof zone.id === "string" &&
    typeof zone.name === "string" &&
    typeof zone.type === "string" &&
    types.includes(zone.type) &&
    typeof zone.lat === "number" &&
    Number.isFinite(zone.lat) &&
    Math.abs(zone.lat) <= 90 &&
    typeof zone.lng === "number" &&
    Number.isFinite(zone.lng) &&
    Math.abs(zone.lng) <= 180 &&
    typeof zone.radiusM === "number" &&
    Number.isFinite(zone.radiusM) &&
    zone.radiusM > 0 &&
    (
      zone.speedLimitKph === null ||
      (
        typeof zone.speedLimitKph === "number" &&
        Number.isFinite(zone.speedLimitKph) &&
        zone.speedLimitKph > 0
      )
    ) &&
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

export async function POST(request: Request) {
  if (!adminAuthorized(request)) {
    return Response.json({ error: "인증 실패" }, { status: 401 });
  }

  try {
    const form = await request.formData();

    const files = form.getAll("files");
    const rows: unknown = JSON.parse(String(form.get("rows") ?? "[]"));

    const zoneInput: unknown = JSON.parse(
      String(form.get("zones") ?? "[]"),
    );

    const limitText = String(form.get("defaultLimit") ?? "").trim();

    const defaultLimit =
      limitText === "" ? null : Number(limitText);

    if (
      !Array.isArray(rows) ||
      rows.length !== files.length ||
      files.length === 0 ||
      files.length > 20
    ) {
      throw new Error("파일과 교육생 정보를 확인해주세요. 최대 20개입니다.");
    }

    if (
      !Array.isArray(zoneInput) ||
      !zoneInput.every(validZone)
    ) {
      throw new Error("상세구역 데이터 형식이 올바르지 않습니다.");
    }

    if (
      defaultLimit !== null &&
      (!Number.isFinite(defaultLimit) || defaultLimit <= 0)
    ) {
      throw new Error("기본 제한속도를 확인해주세요.");
    }

    const zones: DetailZone[] = zoneInput;

    const grouped = new Map<string, {
      studentName: string;
      measurements: Measurement[];
    }>();

    let totalBytes = 0;
    let totalSamples = 0;

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const row = rows[index];

      if (
        !(file instanceof File) ||
        !row ||
        typeof row.educationNumber !== "string" ||
        typeof row.studentName !== "string"
      ) {
        throw new Error("파일 또는 교육생 정보가 올바르지 않습니다.");
      }

      const educationNumber = row.educationNumber.trim();
      const studentName = row.studentName.trim();

      if (
        !educationNumber ||
        educationNumber.length > 80 ||
        !studentName ||
        studentName.length > 80
      ) {
        throw new Error("교육번호와 이름을 입력해주세요.");
      }

      totalBytes += file.size;

      if (
        file.size > 10 * 1024 * 1024 ||
        totalBytes > 20 * 1024 * 1024
      ) {
        throw new Error("파일 크기 제한을 초과했습니다.");
      }

      const imported = importMeasurements(
        JSON.parse(await file.text()),
        {
          participantCode: educationNumber,
          assumeKoreaTime: true,
        },
      );

      // 파일에 명시된 대상자 코드가 입력한 교육번호와 다르면 중단
      if (
        imported.some(
          (item) =>
            item.measurement.participantCode !== educationNumber,
        )
      ) {
        throw new Error(
          `${file.name}: 파일의 대상자 코드와 입력한 교육번호가 다릅니다.`,
        );
      }

      const measurements = imported.map((item) => item.measurement);

      totalSamples += measurements.reduce(
        (sum, item) => sum + item.samples.length,
        0,
      );

      if (totalSamples > 100000) {
        throw new Error("이번 요청은 최대 100,000개 샘플을 지원합니다.");
      }

      const current = grouped.get(educationNumber);

      if (current && current.studentName !== studentName) {
        throw new Error("같은 교육번호에 서로 다른 이름이 입력됐습니다.");
      }

      grouped.set(educationNumber, {
        studentName,
        measurements: [
          ...(current?.measurements ?? []),
          ...measurements,
        ],
      });
    }

    const issued = [];

    for (const [educationNumber, item] of grouped) {
      const report = buildDrivingReport({
        educationNumber,
        studentName: item.studentName,
        measurements: item.measurements,
        zones,
        defaultSpeedLimitKph: defaultLimit,
      });

      // 고엔트로피 개인 조회코드. 원문은 응답 시 한 번만 반환.
      const accessCode = randomBytes(16).toString("hex");

      const expiresAt = new Date(
        Date.now() + 30 * 24 * 60 * 60 * 1000,
      );

      await prisma.drivingReport.upsert({
        where: { educationNumber },

        create: {
          educationNumber,
          studentName: item.studentName,
          accessCodeHash: hash(accessCode),
          payloadJson: JSON.stringify(report),
          expiresAt,
        },

        update: {
          studentName: item.studentName,
          accessCodeHash: hash(accessCode),
          payloadJson: JSON.stringify(report),
          expiresAt,
        },
      });

      issued.push({
        educationNumber,
        studentName: item.studentName,
        accessCode,
        expiresAt: expiresAt.toISOString(),
      });
    }

    return Response.json({ issued });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "발급 중 오류가 발생했습니다.",
      },
      { status: 400 },
    );
  }
}