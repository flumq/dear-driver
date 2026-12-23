"use client";

import { useState } from "react";
import type { ChangeEvent } from "react";
import * as XLSX from "xlsx";

import DiagnoseButton from "@/components/reports/DiagnoseButton";
import ReportNav from "@/components/reports/ReportNav";

import { importMeasurements } from "@/lib/smartphone-import";

import {
  COHORTS,
  cohortById,
  isStudentNumber,
  recordedIdentityKeys,
  studentKey,
  type AssessmentSource,
  type ObservationRecord,
  type StudentIdentity,
} from "@/lib/assessment/identity";

import type { DetailZone } from "@/lib/global-risk-analysis";

const ZONE_STORAGE_KEY = "dear-driver-independent-zones-v1";

export default function StudentDiagnosePage() {
  // 1. 현재 선택한 교육생 정보
  const [selectedStudent, setSelectedStudent] =
    useState<StudentIdentity>({
      cohortId: "",
      studentNumber: "",
      studentName: "",
    });

  // 2. 업로드한 주행 JSON 자료
  const [drivingSources, setDrivingSources] =
    useState<AssessmentSource[]>([]);

  // 3. 교수 의견 입력
  const [instructorComment, setInstructorComment] = useState("");
  const [evaluatorName, setEvaluatorName] = useState("");
  const [excelItems, setExcelItems] = useState<ObservationRecord["items"]>([]);
  const [excelFileName, setExcelFileName] = useState("");

  // 4. 기존 지도에서 저장한 상세구역
  const [detailZones, setDetailZones] = useState<DetailZone[]>([]);

  // 5. 시간대 설정
  const [assumeKoreaTime, setAssumeKoreaTime] = useState(true);

  // 6. 화면 안내
  const [message, setMessage] = useState("");

  const studentSelected =
    selectedStudent.cohortId.trim() !== "" &&
    isStudentNumber(selectedStudent.studentNumber);

  /**
   * 교육생을 바꾸면 이전 교육생 자료가 섞이지 않도록 초기화합니다.
   */
  function changeStudent(next: StudentIdentity) {
    const changed =
      next.cohortId !== selectedStudent.cohortId ||
      next.studentNumber !== selectedStudent.studentNumber;

    setSelectedStudent(next);

    if (!changed) return;

    const hadDriving = drivingSources.length > 0;

    setDrivingSources([]);
    setInstructorComment("");
    setEvaluatorName("");
    setMessage(
      hadDriving
        ? "교육생이 바뀌어 연결한 주행 기록을 초기화했습니다. JSON을 다시 업로드해주세요."
        : "",
    );
  }

  /**
   * JSON 파일을 읽고, 선택한 교육생에게 연결합니다.
   */
  async function handleJsonUpload(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const files = Array.from(event.target.files ?? []);

    if (files.length === 0) return;

    if (!studentSelected || !isStudentNumber(selectedStudent.studentNumber)) {
      setMessage("교육기수를 고르고 교육생번호는 숫자로 입력해주세요.");
      event.target.value = "";
      return;
    }

    try {
      const newSources: AssessmentSource[] = [];

      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(
            `${file.name}: 10MB 이하 파일을 선택해주세요.`,
          );
        }

        const raw: unknown = JSON.parse(await file.text());
        const records = Array.isArray(raw) ? raw : [raw];
        const expectedKey = studentKey(selectedStudent);
        const selectedLabel = `${
          cohortById(selectedStudent.cohortId)?.label ??
          selectedStudent.cohortId
        } / ${selectedStudent.studentNumber}`;

        for (const record of records) {
          const keys = recordedIdentityKeys(record);

          if (keys.length > 0 && keys.some((key) => key !== expectedKey)) {
            const confirmed = window.confirm(
              `${file.name}은 다른 교육생 기록입니다.\n\n` +
                `파일: ${keys.join(", ")}\n` +
                `선택: ${selectedLabel}\n\n` +
                "이 파일을 현재 교육생에게 연결할까요?",
            );

            if (!confirmed) {
              throw new Error("파일 연결을 취소했습니다.");
            }
          }
        }

        /**
         * 화면에서는 교육생 코드를 받지 않습니다.
         * 기수와 번호로 만든 연결값만 측정 기록에 남깁니다.
         */
        const imported = importMeasurements(raw, {
          participantCode: expectedKey,
          assumeKoreaTime,
        });

        for (const item of imported) {
          newSources.push({
            id: crypto.randomUUID(),
            kind: "driving-json",

            student: {
              cohortId: selectedStudent.cohortId,
              studentNumber: selectedStudent.studentNumber,
            },

            data: {
              ...item.measurement,
              cohortId: selectedStudent.cohortId,
              studentNumber: selectedStudent.studentNumber,
              participantCode: expectedKey,
            },
          });
        }
      }

      // 새 업로드로 기존 목록을 교체합니다.
      setDrivingSources(newSources);

      setMessage(
        `${newSources.length}개 주행 기록을 연결했습니다.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "JSON 파일을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  /**
   * 기존 /analysis 화면에서 저장한 상세구역을 불러옵니다.
   * 이번 예제는 로컬 개발 화면입니다.
   */
  function loadSavedZones() {
    try {
      const saved = localStorage.getItem(ZONE_STORAGE_KEY);

      if (!saved) {
        setDetailZones([]);
        setMessage(
          "저장된 상세구역이 없습니다. 코스 없이 기본 분석합니다.",
        );
        return;
      }

      const parsed: unknown = JSON.parse(saved);

      if (!Array.isArray(parsed)) {
        throw new Error("상세구역 저장 형식이 올바르지 않습니다.");
      }

      // 최소한의 구조 확인.
      // 운영 전에는 공통 스키마로 모든 숫자 범위를 검증해야 합니다.
      const valid = parsed.every(
        (zone) =>
          zone !== null &&
          typeof zone === "object" &&
          typeof zone.id === "string" &&
          typeof zone.name === "string" &&
          typeof zone.type === "string" &&
          typeof zone.lat === "number" &&
          Number.isFinite(zone.lat) &&
          typeof zone.lng === "number" &&
          Number.isFinite(zone.lng) &&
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
          typeof zone.minimumStopSeconds === "number" &&
          typeof zone.note === "string",
      );

      if (!valid) {
        throw new Error(
          "저장된 상세구역 형식이 현재 버전과 다릅니다.",
        );
      }

      setDetailZones(parsed as DetailZone[]);
      setMessage(`${parsed.length}개 상세구역을 불러왔습니다.`);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "상세구역을 읽지 못했습니다.",
      );
    }
  }

  async function handleExcelUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (!/\.(xlsx|xls)$/i.test(file.name)) {
        throw new Error("엑셀 파일(.xlsx 또는 .xls)을 선택해주세요.");
      }

      const bytes = await file.arrayBuffer();
      const workbook = XLSX.read(bytes, { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];

      if (!sheet) {
        throw new Error("엑셀 첫 번째 시트를 읽지 못했습니다.");
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: true,
      });

      if (rows.length === 0) {
        throw new Error("엑셀 시트에 내용이 없습니다.");
      }

      const headers = Object.keys(rows[0]);
      const normalize = (value: string) =>
        value.toLowerCase().replace(/[^a-z0-9가-힣]/g, "");

      const findHeader = (candidates: string[]) =>
        headers.find((header) => {
          const normalized = normalize(header);
          return candidates.some((candidate) =>
            normalized.includes(normalize(candidate)),
          );
        });

      const itemHeader = findHeader(["항목", "관찰", "item", "category"]);
      const scoreHeader = findHeader(["점수", "평가점", "score"]);
      const maxHeader = findHeader(["배점", "만점", "max"]);
      const commentHeader = findHeader(["교수의견", "교수 의견", "의견", "comment", "feedback"]);
      const evaluatorHeader = findHeader(["평가자", "교수명", "evaluator"]);

      if (!itemHeader) {
        throw new Error("관찰 항목을 찾지 못했습니다. '항목' 또는 '관찰항목' 열을 확인해주세요.");
      }

      const items = rows.flatMap((row, index) => {
        const label = String(row[itemHeader] ?? "").trim();
        if (!label) return [];

        const rawScore = scoreHeader ? row[scoreHeader] : null;
        const rawMax = maxHeader ? row[maxHeader] : null;
        const scoreNumber = typeof rawScore === "number"
          ? rawScore
          : Number(String(rawScore ?? "").trim());
        const maxNumber = typeof rawMax === "number"
          ? rawMax
          : Number(String(rawMax ?? "").trim());

        return [{
          itemId: `excel-${index + 1}`,
          label,
          score: Number.isFinite(scoreNumber) ? scoreNumber : null,
          maxScore: Number.isFinite(maxNumber) && maxNumber > 0 ? maxNumber : 0,
        }];
      });

      const comments = rows
        .map((row) => commentHeader ? String(row[commentHeader] ?? "").trim() : "")
        .filter(Boolean);

      const excelEvaluator = evaluatorHeader
        ? rows.map((row) => String(row[evaluatorHeader] ?? "").trim()).find(Boolean) ?? ""
        : "";

      setExcelItems(items);
      setExcelFileName(file.name);

      if (comments.length > 0) {
        setInstructorComment(comments.join("\n"));
      }

      if (excelEvaluator) {
        setEvaluatorName(excelEvaluator);
      }

      setMessage(
        `${file.name}: 관찰 항목 ${items.length}개${comments.length > 0 ? `, 교수 의견 ${comments.length}건` : ""}을 불러왔습니다.`,
      );
    } catch (error) {
      setExcelItems([]);
      setExcelFileName("");
      setMessage(error instanceof Error ? error.message : "엑셀 파일을 읽지 못했습니다.");
    } finally {
      event.target.value = "";
    }
  }

  /**
   * 교수 의견과 엑셀 관찰 항목을 관찰평가 자료 형식으로 만듭니다.
   */
  const observation: ObservationRecord = {
    id: "manual-observation",
    student: { ...selectedStudent },

    evaluatedAt: null,
    evaluatorName: evaluatorName.trim() || null,

    items: excelItems,

    instructorComment,
  };

  /**
   * JSON 자료 + 교수 의견을 합친 최종 입력 자료입니다.
   */
  const selectedStudentSources: AssessmentSource[] = [
    ...drivingSources,

    ...(instructorComment.trim() || excelItems.length > 0
      ? [{
          id: "manual-observation-source",
          kind: "observation" as const,
          student: { ...selectedStudent },
          data: observation,
        }]
      : []),
  ];

  return (
    <main className="independent-analysis">
      <header>
        <p className="eyebrow">DIAGNOSE-PAGE-01</p>
        <h1>교육생 선택 및 진단지 생성</h1>
        <p className="muted">
          교육기수를 고르고 교육생번호만 입력합니다. 주행 앱도 시작할 때
          이 두 값만 저장하면 같은 교육생의 JSON으로 이어집니다.
        </p>
        <ReportNav current="/reports/diagnose" />
      </header>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      <section className="card">
        <h2>1. 교육생 선택</h2>

        <fieldset className="cohort-choices">
          <legend>교육기수</legend>
          {COHORTS.map((cohort) => (
            <label className="risk-checkbox" key={cohort.id}>
              <input
                type="radio"
                name="cohort"
                checked={selectedStudent.cohortId === cohort.id}
                onChange={() =>
                  changeStudent({
                    ...selectedStudent,
                    cohortId: cohort.id,
                  })
                }
              />
              {cohort.label}
            </label>
          ))}
        </fieldset>

        <div className="caution-form-grid">
          <label>
            교육생번호
            <input
              inputMode="numeric"
              value={selectedStudent.studentNumber}
              onChange={(event) =>
                changeStudent({
                  ...selectedStudent,
                  studentNumber: event.target.value
                    .replace(/\D/g, "")
                    .slice(0, 6),
                })
              }
              placeholder="예: 007"
            />
          </label>
        </div>

        <p className="helper-text">
          {studentSelected
            ? `연결 대상: ${cohortById(selectedStudent.cohortId)?.label} · ${selectedStudent.studentNumber}번. 앱 JSON의 cohortId는 ${selectedStudent.cohortId}, studentNumber는 ${selectedStudent.studentNumber}여야 합니다.`
            : "교육기수와 교육생번호를 먼저 입력한 뒤 파일을 업로드하세요. 번호를 바꾸면 이미 연결한 기록은 초기화됩니다."}
        </p>
      </section>

      <section className="card">
        <h2>2. 주행 JSON 업로드</h2>

        <label className="risk-checkbox">
          <input
            type="checkbox"
            checked={assumeKoreaTime}
            onChange={(event) =>
              setAssumeKoreaTime(event.target.checked)
            }
          />
          시간대 없는 기록을 한국 표준시로 해석
        </label>

        <input
          type="file"
          accept=".json,application/json"
          multiple
          disabled={!studentSelected}
          onChange={handleJsonUpload}
        />

        <p className="helper-text">
          선택한 한 교육생의 파일만 업로드하세요.
          여러 파일을 선택할 수 있으며, 새로 선택하면 기존 목록을 교체합니다.
        </p>

        <ul>
          {drivingSources.map((source) =>
            source.kind === "driving-json" ? (
              <li key={source.id}>
                {source.data.name ?? source.data.sessionId}
                {" · "}
                {source.data.samples.length}개 샘플
              </li>
            ) : null,
          )}
        </ul>
      </section>

      <section className="card">
        <h2>3. 관찰일지 엑셀 및 교수 의견</h2>

        <label className="button secondary file-label">
          관찰일지 엑셀 선택
          <input
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleExcelUpload}
          />
        </label>

        {excelFileName && (
          <p className="helper-text">
            불러온 엑셀: {excelFileName} · 관찰 항목 {excelItems.length}개
          </p>
        )}

        <p className="helper-text">
          엑셀의 열 이름은 '항목', '점수', '배점', '교수 의견', '평가자'를 지원합니다.
          의견 열이 없으면 아래 입력란의 문장을 PDF에 반영합니다.
        </p>

        <div className="caution-form-grid">
          <label>
            평가자 이름 — 선택
            <input
              value={evaluatorName}
              onChange={(event) =>
                setEvaluatorName(event.target.value)
              }
            />
          </label>
        </div>

        <label className="caution-note-label">
          관찰평가 교수 의견
          <textarea
            rows={6}
            value={instructorComment}
            onChange={(event) =>
              setInstructorComment(event.target.value)
            }
            placeholder="이 의견은 진단지 마지막에 원문으로 표시됩니다."
          />
        </label>
      </section>

      <section className="card">
        <h2>4. 상세구역 — 선택</h2>

        <button
          type="button"
          className="button secondary"
          onClick={loadSavedZones}
        >
          저장된 정류장·정지선 등 불러오기
        </button>

        <p className="helper-text">
          연결된 상세구역: {detailZones.length}개.
          상세구역이 없어도 전체 기록의 기본 분석은 수행합니다.
        </p>
      </section>

      <section className="card">
        <h2>5. 진단지 PDF 생성</h2>

        <p className="helper-text">
          주행 JSON {drivingSources.length}개 /
          교수 의견 {instructorComment.trim() ? "입력됨" : "없음"}
        </p>

        <DiagnoseButton
          request={{
            student: selectedStudent,
            sources: selectedStudentSources as any,
            zones: detailZones,
            defaultSpeedLimitKph: null,
          }}
        />
      </section>
    </main>
  );
}