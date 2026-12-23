/**
 * 진단지 웹과 주행 기록 앱이 공유하는 교육생 식별입니다.
 *
 * 앱은 세션을 시작할 때 아래 두 값만 받고, 내보내는 JSON마다 같은 필드로 저장합니다.
 * - cohortId: COHORTS의 id
 * - studentNumber: 1~6자리 숫자. 앞자리 0을 유지합니다.
 *
 * 별도의 교육생 코드는 입력하지 않습니다.
 * studentKey()는 이 두 값으로만 만드는 내부 연결값입니다.
 */
export const COHORTS = [
  {
    id: "2026-bus-29",
    label: "2026년 버스 29기",
  },
  {
    id: "2026-bus-30",
    label: "2026년 버스 30기",
  },
] as const;

export type CohortId = (typeof COHORTS)[number]["id"];

const STUDENT_NUMBER_PATTERN = /^\d{1,6}$/;

import type { Measurement } from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";
import type { DrivingReportData } from "@/lib/report-builder";

export type StudentIdentity = {
  cohortId: string;
  studentNumber: string;
  studentName?: string;
};

export type CohortOption = {
  id: string;
  label: string;
};

export type ObservationRecord = {
  id: string;
  student: StudentIdentity;
  evaluatedAt: string | null;
  evaluatorName: string | null;
  items: {
    itemId: string;
    label: string;
    score: number | null;
    maxScore: number;
  }[];
  instructorComment: string;
};

export type AssessmentSource =
  | { id: string; kind: "driving-json"; student: StudentIdentity; data: Measurement }
  | { id: string; kind: "observation"; student: StudentIdentity; data: ObservationRecord };

import type { ObservationPeerStats } from "@/lib/assessment/excel-import";

export type DiagnosticRequest = {
  student: StudentIdentity;
  sources: AssessmentSource[];
  zones: DetailZone[];
  defaultSpeedLimitKph: number | null;
  peerStats?: ObservationPeerStats | null;
};

export type DiagnosticReport = {
  cohortLabel?: string;
  studentNumber?: string;
  instructorComment?: string;
  evaluatorName?: string | null;

  schemaVersion: "diagnostic-report-1";
  analysisVersion: string;
  student: StudentIdentity;
  driving: DrivingReportData;
  observation: {
    score: number | null;
    maxScore: number;
    evaluatedItemCount: number;
    totalItemCount: number;
    evaluatedAt: string | null;
    items: {
      itemId: string;
      label: string;
      score: number | null;
      maxScore: number;
    }[];
  };
  peerStats: ObservationPeerStats | null;
  instructorOpinions: {
    evaluatedAt: string | null;
    evaluatorName: string | null;
    text: string;
  }[];
};

export type RecorderStudent = {
  cohortId: string;
  studentNumber: string;
};

export function cohortById(cohortId: string) {
  return COHORTS.find((cohort) => cohort.id === cohortId) ?? null;
}

export function isStudentNumber(value: string) {
  return STUDENT_NUMBER_PATTERN.test(value);
}

export function studentKey(student: RecorderStudent) {
  return `${student.cohortId.trim()}:${student.studentNumber.trim()}`;
}

export function readRecorderStudent(record: unknown): RecorderStudent | null {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return null;
  }

  const value = record as Record<string, unknown>;

  if (
    typeof value.cohortId !== "string" ||
    typeof value.studentNumber !== "string"
  ) {
    return null;
  }

  const cohortId = value.cohortId.trim();
  const studentNumber = value.studentNumber.trim();

  if (!cohortId || !studentNumber) return null;

  return { cohortId, studentNumber };
}

function explicitParticipantCode(record: unknown) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return "";
  }

  const value = (record as { participantCode?: unknown }).participantCode;

  return typeof value === "string" ? value.trim() : "";
}

/** 파일에 적힌 교육생 연결값입니다. 기수+번호가 있으면 그 키가 우선입니다. */
export function recordedIdentityKeys(record: unknown) {
  const keys: string[] = [];
  const recorder = readRecorderStudent(record);

  if (recorder) keys.push(studentKey(recorder));

  const explicit = explicitParticipantCode(record);

  if (explicit && !keys.includes(explicit)) keys.push(explicit);

  return keys;
}

/**
 * 가져온 측정 기록에 남길 연결값입니다.
 * 파일에 식별이 없으면 화면에서 고른 교육생 키를 사용합니다.
 */
export function resolveParticipantCode(record: unknown, fallback: string) {
  const keys = recordedIdentityKeys(record);

  if (keys.length === 0) return fallback.trim();
  if (keys.length === 1) return keys[0];

  const recorder = readRecorderStudent(record);
  const linked = recorder ? studentKey(recorder) : "";

  return keys.find((key) => key !== linked) ?? keys[0];
}
