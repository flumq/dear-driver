import {
  readRecorderStudent,
  resolveParticipantCode,
} from "@/lib/assessment/identity";

import type {
  DrivingSample,
  Measurement,
} from "@/lib/driving";

type UnknownObject = Record<string, unknown>;

export type ImportOptions = {
  participantCode: string;

  // 시간대 없는 시각을 한국 표준시로 해석할지 여부
  assumeKoreaTime: boolean;
};

export type QualityReport = {
  sampleCount: number;
  durationSeconds: number;

  medianIntervalSeconds: number | null;
  maxIntervalSeconds: number | null;

  duplicateTimestampCount: number;
  gapCountOver2Seconds: number;

  gpsSampleCount: number;
  speedSampleCount: number;
  accuracySampleCount: number;

  medianAccuracyM: number | null;
  maxAccuracyM: number | null;

  accuracyOver15MCount: number;
};

export type ImportedSession = {
  measurement: Measurement;
  quality: QualityReport;
  warnings: string[];
};

function isObject(value: unknown): value is UnknownObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNumber(
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): number | null {
  if (value === undefined || value === null) return null;

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new Error(`${label} 값이 올바르지 않습니다.`);
  }

  return value;
}

/**
 * 날짜를 명시적으로 해석합니다.
 *
 * - Z / +09:00 등이 있으면 해당 시간대 사용
 * - 없으면 사용자가 동의한 경우에만 +09:00 적용
 * - 최종 저장은 UTC ISO 형식
 */
function normalizeTimestamp(
  value: unknown,
  assumeKoreaTime: boolean,
): {
  timestamp: string;
  assumedTimezone: boolean;
} {
  if (typeof value !== "string") {
    throw new Error("측정 시각은 문자열이어야 합니다.");
  }

  const text = value.trim();

  const match = text.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})?$/,
  );

  if (!match) {
    throw new Error(
      `지원하지 않는 시각 형식입니다: ${text}`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  const leap =
    year % 4 === 0 &&
    (year % 100 !== 0 || year % 400 === 0);

  const daysInMonth = [
    31,
    leap ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  if (
    year < 1000 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new Error(`유효하지 않은 날짜 또는 시각입니다: ${text}`);
  }

  const zone = match[8];
  const assumedTimezone = !zone;

  if (!zone && !assumeKoreaTime) {
    throw new Error(
      "시간대 없는 기록입니다. 한국 시간으로 해석할지 확인해주세요.",
    );
  }

  if (zone && zone !== "Z") {
    const zoneHour = Number(zone.slice(1, 3));
    const zoneMinute = Number(zone.slice(4, 6));

    if (zoneHour > 23 || zoneMinute > 59) {
      throw new Error(`시간대 형식이 올바르지 않습니다: ${text}`);
    }
  }

  const normalized = zone ? text : `${text}+09:00`;
  const milliseconds = Date.parse(normalized);

  if (!Number.isFinite(milliseconds)) {
    throw new Error(`시각을 읽을 수 없습니다: ${text}`);
  }

  return {
    timestamp: new Date(milliseconds).toISOString(),
    assumedTimezone,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

export function inspectQuality(
  samples: DrivingSample[],
): QualityReport {
  const intervals: number[] = [];
  const accuracies: number[] = [];

  let duplicateTimestampCount = 0;
  let gapCountOver2Seconds = 0;
  let gpsSampleCount = 0;
  let speedSampleCount = 0;
  let accuracyOver15MCount = 0;

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];

    if (sample.lat !== null && sample.lng !== null) {
      gpsSampleCount += 1;
    }

    if (sample.speedKph !== null) {
      speedSampleCount += 1;
    }

    if (
      typeof sample.gpsAccuracyM === "number" &&
      Number.isFinite(sample.gpsAccuracyM)
    ) {
      accuracies.push(sample.gpsAccuracyM);

      if (sample.gpsAccuracyM > 15) {
        accuracyOver15MCount += 1;
      }
    }

    if (index > 0) {
      const difference =
        (Date.parse(sample.timestamp) -
          Date.parse(samples[index - 1].timestamp)) /
        1000;

      if (difference === 0) {
        duplicateTimestampCount += 1;
      }

      if (difference > 0) {
        intervals.push(difference);
      }

      if (difference > 2) {
        gapCountOver2Seconds += 1;
      }
    }
  }

  const first = samples[0];
  const last = samples[samples.length - 1];

  return {
    sampleCount: samples.length,
    durationSeconds:
      first && last
        ? (Date.parse(last.timestamp) - Date.parse(first.timestamp)) / 1000
        : 0,

    medianIntervalSeconds: median(intervals),
    maxIntervalSeconds:
      intervals.length > 0
        ? intervals.reduce((maximum, value) => Math.max(maximum, value), 0)
        : null,

    duplicateTimestampCount,
    gapCountOver2Seconds,

    gpsSampleCount,
    speedSampleCount,
    accuracySampleCount: accuracies.length,

    medianAccuracyM: median(accuracies),
    maxAccuracyM:
      accuracies.length > 0
        ? accuracies.reduce((maximum, value) => Math.max(maximum, value), 0)
        : null,

    accuracyOver15MCount,
  };
}

export function importMeasurements(
  raw: unknown,
  options: ImportOptions,
): ImportedSession[] {
  // APK 권장 래퍼 형식 지원: { cohortId, studentNumber, tracks: [...] }
  let wrapperRecorder: { cohortId: string; studentNumber: string } | null = null;
  let records: unknown[];

  if (Array.isArray(raw)) {
    records = raw;
  } else if (isObject(raw) && Array.isArray(raw.tracks)) {
    wrapperRecorder = readRecorderStudent(raw);
    records = raw.tracks;
  } else {
    records = [raw];
  }

  if (records.length === 0) {
    throw new Error("측정 기록이 없습니다.");
  }

  return records.map((record, recordIndex) => {
    if (
      !isObject(record) ||
      !Array.isArray(record.samples) ||
      record.samples.length === 0
    ) {
      throw new Error(`${recordIndex + 1}번째 기록의 samples를 확인해주세요.`);
    }

    if (
      record.schemaVersion !== undefined &&
      record.schemaVersion !== "1.0"
    ) {
      throw new Error("지원하지 않는 schemaVersion입니다.");
    }

    const smartphoneFormat = record.schemaVersion === undefined;
    let assumedTimeCount = 0;
    let previousTime = -Infinity;

    const samples = record.samples.map(
      (item, sampleIndex): DrivingSample => {
        if (!isObject(item)) {
          throw new Error(`${sampleIndex + 1}번째 샘플이 객체가 아닙니다.`);
        }

        const time = normalizeTimestamp(
          smartphoneFormat ? item.time : item.timestamp,
          options.assumeKoreaTime,
        );

        if (time.assumedTimezone) assumedTimeCount += 1;

        const milliseconds = Date.parse(time.timestamp);

        // 순서를 자동 정렬하지 않습니다.
        // 잘못된 기록을 정상 데이터처럼 숨기지 않기 위함입니다.
        if (milliseconds < previousTime) {
          throw new Error(
            `${recordIndex + 1}번째 기록에서 시간이 역순입니다. ` +
              `${sampleIndex + 1}번째 샘플을 확인해주세요.`,
          );
        }

        previousTime = milliseconds;

        const lat = readNumber(item.lat, "위도", -90, 90);
        const lng = readNumber(
          smartphoneFormat ? item.lon : item.lng,
          "경도",
          -180,
          180,
        );

        if ((lat === null) !== (lng === null)) {
          throw new Error("위도와 경도는 함께 제공해야 합니다.");
        }

        const brake = item.brakePressed;

        if (
          brake !== undefined &&
          brake !== null &&
          typeof brake !== "boolean"
        ) {
          throw new Error("브레이크 값은 true, false, null만 허용합니다.");
        }

        return {
          timestamp: time.timestamp,

          lat,
          lng,

          speedKph: readNumber(
            smartphoneFormat ? item.speedKmh : item.speedKph,
            "차속",
            0,
            Number.MAX_VALUE,
          ),

          gpsAccuracyM: readNumber(
            smartphoneFormat ? item.accuracyM : item.gpsAccuracyM,
            "GPS 정확도",
            0,
            Number.MAX_VALUE,
          ),

          rpm: readNumber(item.rpm, "RPM", 0, Number.MAX_VALUE),

          brakePressed: typeof brake === "boolean" ? brake : null,

          headingDeg: readNumber(
            item.headingDeg,
            "방위각",
            0,
            359.999999,
          ),
        };
      },
    );

    const existingMetadata = isObject(record.metadata)
      ? record.metadata
      : {};

    const existingSource = existingMetadata.source;
    const existingSpeedSource = existingMetadata.speedSource;

    const recorder = readRecorderStudent(record) ?? wrapperRecorder;
    const participantCode = recorder
      ? `${recorder.cohortId}:${recorder.studentNumber}`
      : resolveParticipantCode(record, options.participantCode || `unassigned:track-${recordIndex + 1}`);

    const measurement: Measurement = {
      schemaVersion: "1.0",

      sessionId:
        typeof record.sessionId === "string" &&
        record.sessionId.trim()
          ? record.sessionId
          : `GPS-${crypto.randomUUID()}`,

      participantCode,
      ...(recorder ?? {}),

      name:
        typeof record.name === "string"
          ? record.name
          : `측정 기록 ${recordIndex + 1}`,

      samples,

      metadata: {
        source: smartphoneFormat
          ? "smartphone-gps"
          : existingSource === "smartphone-gps" ||
              existingSource === "vehicle-device" ||
              existingSource === "simulation"
            ? existingSource
            : "unknown",

        speedSource: smartphoneFormat
          ? "gps"
          : existingSpeedSource === "gps" ||
              existingSpeedSource === "obd"
            ? existingSpeedSource
            : "unknown",

        headingSource: samples.some(
          (sample) => sample.headingDeg !== null,
        )
          ? "measured"
          : "unknown",

        originalTimeZone:
          assumedTimeCount === 0
            ? "explicit"
            : assumedTimeCount === samples.length
              ? "assumed-Asia/Seoul"
              : "mixed",

        importedAt: new Date().toISOString(),
      },
    };

    const quality = inspectQuality(samples);
    const warnings: string[] = [];

    if (assumedTimeCount > 0) {
      warnings.push(
        `${assumedTimeCount}개 시각을 한국 표준시(+09:00)로 해석했습니다.`,
      );
    }

    if (quality.duplicateTimestampCount > 0) {
      warnings.push(
        "중복 시각이 있습니다. 해당 샘플 쌍에서는 가감속을 계산하지 않습니다.",
      );
    }

    if (quality.gapCountOver2Seconds > 0) {
      warnings.push("2초를 초과하는 기록 공백이 있습니다.");
    }

    if (quality.accuracySampleCount < quality.sampleCount) {
      warnings.push("GPS 정확도가 없는 샘플이 있습니다.");
    }

    if (quality.accuracyOver15MCount > 0) {
      warnings.push("GPS 정확도 값이 15m를 초과하는 샘플이 있습니다.");
    }

    if (!samples.some((sample) => sample.headingDeg !== null)) {
      warnings.push(
        "방위각이 없어 급회전·급U턴 검사를 수행할 수 없습니다.",
      );
    }

    if (measurement.metadata?.speedSource === "gps") {
      warnings.push(
        "GPS 차속입니다. 급가감속 검출 결과는 OBD 기반 결과와 별도로 검증해야 합니다.",
      );
    }

    return {
      measurement,
      quality,
      warnings,
    };
  });
}