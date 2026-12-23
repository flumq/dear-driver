import * as XLSX from "xlsx";

import { observationItems } from "@/lib/driving";
import {
  COHORTS,
  type ObservationRecord,
} from "@/lib/assessment/identity";

export type ObservationPeerStats = {
  cohortLabel: string;
  peerCount: number;
  totalMean: number | null;
  totalPercentileTop: number | null; // 상위 X%
  totalHistogram: number[]; // 10 bins (0-100 scale)
  itemStats: {
    itemId: string;
    label: string;
    score: number | null;
    maxScore: number;
    score100: number | null;
    mean100: number | null;
    percentileTop: number | null;
    histogram: number[]; // 10 bins
  }[];
};

export type ParsedExcelObservation = {
  rowIndex: number;
  timestamp: string | null;
  rawCohort: string;
  cohortId: string;
  cohortLabel: string;
  studentNumber: string;
  record: ObservationRecord;
  totalScore: number | null;
  maxScore: number;
};

export type ExcelImportResult = {
  format: "wide-9col" | "vertical-legacy";
  rows: ParsedExcelObservation[];
  warnings: string[];
};

function normalizeCohort(rawValue: unknown): {
  cohortId: string;
  cohortLabel: string;
  rawCohort: string;
} {
  const rawCohort = String(rawValue ?? "").trim();
  if (!rawCohort) {
    return { cohortId: "", cohortLabel: "미입력", rawCohort: "" };
  }

  const lower = rawCohort.toLowerCase().replace(/\s+/g, "");

  for (const cohort of COHORTS) {
    const idNorm = cohort.id.toLowerCase().replace(/\s+/g, "");
    const labelNorm = cohort.label.toLowerCase().replace(/\s+/g, "");
    const numMatch = cohort.id.match(/(\d+)$/);
    const cohortNum = numMatch?.[1];

    if (
      lower === idNorm ||
      lower === labelNorm ||
      (cohortNum && (lower === `${cohortNum}기` || lower === cohortNum || lower.includes(`버스${cohortNum}`)))
    ) {
      return {
        cohortId: cohort.id,
        cohortLabel: cohort.label,
        rawCohort,
      };
    }
  }

  return {
    cohortId: rawCohort,
    cohortLabel: rawCohort,
    rawCohort,
  };
}

function normalizeStudentNumber(rawValue: unknown): string {
  if (rawValue === null || rawValue === undefined) return "";
  if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
    return String(Math.trunc(rawValue));
  }
  return String(rawValue).trim().replace(/\s+/g, "");
}

export function matchStudentNumber(a: string, b: string): boolean {
  const ca = a.trim();
  const cb = b.trim();
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  if (/^\d+$/.test(ca) && /^\d+$/.test(cb)) {
    return Number(ca) === Number(cb);
  }
  return false;
}

function parseScore(rawValue: unknown, maxScore: number): number | null {
  if (rawValue === null || rawValue === undefined) return null;
  const text = String(rawValue).trim();
  if (!text) return null;

  const num =
    typeof rawValue === "number"
      ? rawValue
      : Number(text.replace(/[^0-9.-]/g, ""));

  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(maxScore, num));
}

function formatExcelTimestamp(rawValue: unknown): string | null {
  if (rawValue === null || rawValue === undefined) return null;
  if (rawValue instanceof Date && Number.isFinite(rawValue.getTime())) {
    return rawValue.toISOString();
  }
  const text = String(rawValue).trim();
  if (!text) return null;
  const parsed = Date.parse(text);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString();
  }
  return text;
}

/**
 * 승객보호 관찰일지 엑셀 일괄 업로드 파서
 *
 * 기본 9열 구조:
 * 1열(A): 타임스탬프
 * 2열(B): 교육기수
 * 3열(C): 교육생 번호
 * 4열(D): 원거리·근거리 정차 위치 (10점)
 * 5열(E): 기어 중립 및 주차브레이크 체결 (10점)
 * 6열(F): 방향지시등 점등 (10점)
 * 7열(G): 개문 정차·발차·승하차 개폐 (10점)
 * 8열(H): 시선처리 (20점)
 * 9열(I): 교수 의견
 */
export function parseObservationExcel(buffer: ArrayBuffer): ExcelImportResult {
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];

  if (!sheet) {
    throw new Error("엑셀 첫 번째 시트를 읽지 못했습니다.");
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
  });

  if (matrix.length === 0) {
    throw new Error("엑셀 시트에 데이터가 없습니다.");
  }

  const firstRow = (matrix[0] ?? []).map((cell) => String(cell ?? "").trim());
  const warnings: string[] = [];

  // 헤더에 "항목"이 있고 9열 미만의 세로형 양식인 경우 하위 호환 처리
  const normFirst = firstRow.map((h) => h.toLowerCase().replace(/[^a-z0-9가-힣]/g, ""));
  const looksVertical =
    firstRow.length < 8 &&
    normFirst.some((h) => h === "항목" || h === "관찰항목" || h === "item") &&
    normFirst.some((h) => h.includes("점수") || h.includes("score"));

  if (looksVertical) {
    const objRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: "",
      raw: true,
    });
    const keys = Object.keys(objRows[0] ?? {});
    const findKey = (cands: string[]) =>
      keys.find((k) =>
        cands.some((c) => k.toLowerCase().replace(/\s+/g, "").includes(c)),
      );
    const itemKey = findKey(["항목", "관찰", "item"]);
    const scoreKey = findKey(["점수", "score"]);
    const maxKey = findKey(["배점", "만점", "max"]);
    const commentKey = findKey(["교수의견", "의견", "comment"]);
    const evalKey = findKey(["평가자", "교수명", "evaluator"]);

    const items = objRows.flatMap((row, idx) => {
      const label = itemKey ? String(row[itemKey] ?? "").trim() : "";
      if (!label) return [];
      const maxVal = maxKey ? Number(row[maxKey]) : 10;
      const maxScore = Number.isFinite(maxVal) && maxVal > 0 ? maxVal : 10;
      return [{
        itemId: `legacy-${idx + 1}`,
        label,
        score: scoreKey ? parseScore(row[scoreKey], maxScore) : null,
        maxScore,
      }];
    });

    const comments = objRows
      .map((r) => (commentKey ? String(r[commentKey] ?? "").trim() : ""))
      .filter(Boolean);
    const evaluator = evalKey
      ? objRows.map((r) => String(r[evalKey] ?? "").trim()).find(Boolean) ?? null
      : null;
    const allScored = items.length > 0 && items.every((i) => i.score !== null);

    warnings.push("세로형(단일 교육생) 구버전 양식으로 불러왔습니다. 일괄 업로드는 9열 가로형 양식을 권장합니다.");

    return {
      format: "vertical-legacy",
      warnings,
      rows: [{
        rowIndex: 2,
        timestamp: null,
        rawCohort: "",
        cohortId: "",
        cohortLabel: "수동 선택",
        studentNumber: "",
        totalScore: allScored ? items.reduce((s, i) => s + (i.score ?? 0), 0) : null,
        maxScore: items.reduce((s, i) => s + i.maxScore, 0),
        record: {
          id: "excel-legacy",
          student: { cohortId: "", studentNumber: "" },
          evaluatedAt: null,
          evaluatorName: evaluator,
          items,
          instructorComment: comments.join("\n"),
        },
      }],
    };
  }

  // 기본 9열 가로형 일괄 양식 파싱
  // 1행이 헤더인지 판단 (2열/3열에 숫자가 없고 문자 헤더가 있는 경우)
  const hasHeader =
    normFirst.some((h) =>
      h.includes("타임") ||
      h.includes("timestamp") ||
      h.includes("기수") ||
      h.includes("번호") ||
      h.includes("정차") ||
      h.includes("시선") ||
      h.includes("의견"),
    );

  const dataRows = hasHeader ? matrix.slice(1) : matrix;
  const parsedRows: ParsedExcelObservation[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i] ?? [];
    // 완전히 빈 행 건너뛰기
    const nonEmpty = row.some((cell) => String(cell ?? "").trim() !== "");
    if (!nonEmpty) continue;

    const excelRowNum = (hasHeader ? 2 : 1) + i;
    const timestamp = formatExcelTimestamp(row[0]);
    const cohort = normalizeCohort(row[1]);
    const studentNumber = normalizeStudentNumber(row[2]);

    if (!cohort.cohortId || !studentNumber) {
      warnings.push(`${excelRowNum}행: 교육기수 또는 교육생 번호가 비어 있어 건너뛰었습니다.`);
      continue;
    }

    const items = observationItems.map((meta, idx) => {
      const colHeader = hasHeader ? String(matrix[0]?.[3 + idx] ?? "").trim() : "";
      return {
        itemId: meta.id,
        label: colHeader || meta.label,
        score: parseScore(row[3 + idx], meta.max),
        maxScore: meta.max,
      };
    });

    const instructorComment = String(row[8] ?? "").trim();
    const allScored = items.every((item) => item.score !== null);
    const maxScore = items.reduce((sum, item) => sum + item.maxScore, 0);
    const totalScore = allScored
      ? items.reduce((sum, item) => sum + (item.score ?? 0), 0)
      : null;

    parsedRows.push({
      rowIndex: excelRowNum,
      timestamp,
      rawCohort: cohort.rawCohort,
      cohortId: cohort.cohortId,
      cohortLabel: cohort.cohortLabel,
      studentNumber,
      totalScore,
      maxScore,
      record: {
        id: `excel-row-${excelRowNum}`,
        student: {
          cohortId: cohort.cohortId,
          studentNumber,
        },
        evaluatedAt: timestamp,
        evaluatorName: null,
        items,
        instructorComment,
      },
    });
  }

  if (parsedRows.length === 0) {
    throw new Error(
      "읽을 수 있는 교육생 행이 없습니다. 1열(타임스탬프)·2열(교육기수)·3열(교육생 번호)·4~8열(평가항목)·9열(교수 의견) 구성을 확인해주세요.",
    );
  }

  return {
    format: "wide-9col",
    rows: parsedRows,
    warnings,
  };
}

function makeHistogram10(values: number[]): number[] {
  const bins = Array.from({ length: 10 }, () => 0);
  for (const v of values) {
    const clamped = Math.max(0, Math.min(100, v));
    const idx = Math.min(9, Math.floor(clamped / 10));
    bins[idx] += 1;
  }
  return bins;
}

function percentileTop(target: number, values: number[]): number | null {
  if (values.length < 2) return null;
  const higher = values.filter((v) => v > target).length;
  const equal = values.filter((v) => v === target).length;
  // 동점자 절반 반영
  const rank = ((higher + equal * 0.5) / values.length) * 100;
  return Number(Math.max(0.1, Math.min(99.9, rank)).toFixed(1));
}

export function computeObservationPeerStats(
  allRows: ParsedExcelObservation[],
  selectedRow: ParsedExcelObservation | null,
): ObservationPeerStats | null {
  if (!selectedRow) return null;

  const sameCohort = allRows.filter(
    (row) => row.cohortId === selectedRow.cohortId && row.record.items.length > 0,
  );
  const pool = sameCohort.length > 0 ? sameCohort : [selectedRow];

  const totalScores100 = pool
    .filter((r) => r.totalScore !== null && r.maxScore > 0)
    .map((r) => (r.totalScore! / r.maxScore) * 100);

  const selectedTotal100 =
    selectedRow.totalScore !== null && selectedRow.maxScore > 0
      ? (selectedRow.totalScore / selectedRow.maxScore) * 100
      : null;

  const itemStats = observationItems.map((meta, idx) => {
    const selectedItem = selectedRow.record.items[idx];
    const score = selectedItem?.score ?? null;
    const maxScore = selectedItem?.maxScore ?? meta.max;
    const score100 = score !== null && maxScore > 0 ? Number(((score / maxScore) * 100).toFixed(1)) : null;

    const peerValues100 = pool
      .map((r) => {
        const it = r.record.items[idx];
        return it && it.score !== null && it.maxScore > 0
          ? (it.score / it.maxScore) * 100
          : null;
      })
      .filter((v): v is number => v !== null);

    return {
      itemId: meta.id,
      label: selectedItem?.label || meta.label,
      score,
      maxScore,
      score100,
      mean100:
        peerValues100.length > 0
          ? Number((peerValues100.reduce((a, b) => a + b, 0) / peerValues100.length).toFixed(1))
          : null,
      percentileTop:
        score100 !== null ? percentileTop(score100, peerValues100) : null,
      histogram: makeHistogram10(peerValues100),
    };
  });

  return {
    cohortLabel: selectedRow.cohortLabel,
    peerCount: pool.length,
    totalMean:
      totalScores100.length > 0
        ? Number((totalScores100.reduce((a, b) => a + b, 0) / totalScores100.length).toFixed(1))
        : null,
    totalPercentileTop:
      selectedTotal100 !== null ? percentileTop(selectedTotal100, totalScores100) : null,
    totalHistogram: makeHistogram10(totalScores100),
    itemStats,
  };
}

/**
 * 사용자가 바로 채워 올릴 수 있는 정확한 9열 관찰일지 엑셀 양식(.xlsx)을 다운로드합니다.
 */
export function downloadObservationTemplate() {
  const header = [
    "타임스탬프",
    "교육기수",
    "교육생 번호",
    ...observationItems.map((item) => `${item.label} (${item.max}점)`),
    "교수 의견",
  ];

  const exampleRow = [
    "2026-12-23 09:30:00",
    COHORTS[1].label,
    "001",
    10,
    10,
    5,
    10,
    15,
    "정차 시 승객 안전 확인은 양호하나, 방향지시등 점등 시점과 회전 전 감속 여유를 보완하면 더욱 안전합니다.",
  ];

  const worksheet = XLSX.utils.aoa_to_sheet([header, exampleRow]);
  worksheet["!cols"] = [
    { wch: 20 },
    { wch: 18 },
    { wch: 12 },
    { wch: 22 },
    { wch: 24 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 48 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "승객보호관찰일지");
  XLSX.writeFile(workbook, "승객보호_관찰일지_양식(9열).xlsx");
}
