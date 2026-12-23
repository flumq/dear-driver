"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { ChangeEvent } from "react";

import DiagnoseButton from "@/components/reports/DiagnoseButton";
import ReportNav from "@/components/reports/ReportNav";

import type { Coordinate, DrivingSample } from "@/lib/driving";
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
import {
  computeObservationPeerStats,
  downloadObservationTemplate,
  matchStudentNumber,
  parseObservationExcel,
  type ParsedExcelObservation,
} from "@/lib/assessment/excel-import";
import type { DetailZone } from "@/lib/global-risk-analysis";
import { buildDrivingReport, type ReportEvent } from "@/lib/report-builder";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도를 불러오는 중입니다.</div>,
});

const ZONE_STORAGE_KEY = "dear-driver-independent-zones-v1";
const SAMPLE_GPS_URL = "/assets/aistudio/gps_tracks_1797985753279_0263fdbb.json";

function formatClock(sec: number) {
  const whole = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export default function StudentDiagnosePage() {
  const [selectedStudent, setSelectedStudent] = useState<StudentIdentity>({
    cohortId: COHORTS[1].id,
    studentNumber: "001",
    studentName: "",
  });

  const [defaultLimitInput, setDefaultLimitInput] = useState("40");
  const [drivingSources, setDrivingSources] = useState<AssessmentSource[]>([]);
  const [assumeKoreaTime, setAssumeKoreaTime] = useState(true);

  const [excelRows, setExcelRows] = useState<ParsedExcelObservation[]>([]);
  const [excelFileName, setExcelFileName] = useState("");
  const [excelWarnings, setExcelWarnings] = useState<string[]>([]);

  const [instructorComment, setInstructorComment] = useState("");
  const [evaluatorName, setEvaluatorName] = useState("");
  const [manualItems, setManualItems] = useState<ObservationRecord["items"]>([]);
  const [matchedEvaluatedAt, setMatchedEvaluatedAt] = useState<string | null>(null);

  const [detailZones, setDetailZones] = useState<DetailZone[]>([]);
  const [message, setMessage] = useState("");
  const [focusPoint, setFocusPoint] = useState<Coordinate | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

  const studentSelected =
    selectedStudent.cohortId.trim() !== "" &&
    isStudentNumber(selectedStudent.studentNumber);

  const defaultSpeedLimitKph = useMemo(() => {
    const trimmed = defaultLimitInput.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [defaultLimitInput]);

  // 선택된 교육생과 일치하는 엑셀 행 자동 매칭
  const matchedExcelRow = useMemo(() => {
    if (excelRows.length === 0) return null;
    if (excelRows.length === 1 && !excelRows[0].studentNumber) {
      return excelRows[0];
    }
    return (
      excelRows.find(
        (row) =>
          (row.cohortId === selectedStudent.cohortId ||
            row.cohortLabel === cohortById(selectedStudent.cohortId)?.label) &&
          matchStudentNumber(row.studentNumber, selectedStudent.studentNumber),
      ) ?? null
    );
  }, [excelRows, selectedStudent.cohortId, selectedStudent.studentNumber]);

  const peerStats = useMemo(
    () => computeObservationPeerStats(excelRows, matchedExcelRow),
    [excelRows, matchedExcelRow],
  );

  function applyMatchedRow(row: ParsedExcelObservation | null) {
    if (!row) {
      setManualItems([]);
      setInstructorComment("");
      setMatchedEvaluatedAt(null);
      return;
    }
    setManualItems(row.record.items);
    setInstructorComment(row.record.instructorComment);
    setMatchedEvaluatedAt(row.record.evaluatedAt);
    if (row.record.evaluatorName) {
      setEvaluatorName(row.record.evaluatorName);
    }
  }

  function changeStudent(next: StudentIdentity, keepDriving = false) {
    const changed =
      next.cohortId !== selectedStudent.cohortId ||
      !matchStudentNumber(next.studentNumber, selectedStudent.studentNumber);

    setSelectedStudent(next);
    if (!changed) return;

    if (!keepDriving && drivingSources.length > 0) {
      setDrivingSources([]);
      setFitRequest((n) => n + 1);
    }

    const nextMatch =
      excelRows.find(
        (row) =>
          (row.cohortId === next.cohortId ||
            row.cohortLabel === cohortById(next.cohortId)?.label) &&
          matchStudentNumber(row.studentNumber, next.studentNumber),
      ) ?? null;

    applyMatchedRow(nextMatch);
    setSelectedEventId(null);
    setFocusPoint(null);
  }

  async function processJsonPayload(raw: unknown, label: string) {
    const records = Array.isArray(raw) ? raw : [raw];
    const expectedKey = studentKey(selectedStudent);

    const mismatchNotes: string[] = [];
    for (const record of records) {
      const keys = recordedIdentityKeys(record);
      if (keys.length > 0 && keys.some((key) => key !== expectedKey)) {
        mismatchNotes.push(`${label}(파일 식별값: ${keys.join(", ")})`);
      }
    }

    const imported = importMeasurements(raw, {
      participantCode: expectedKey,
      assumeKoreaTime,
    });

    const newSources: AssessmentSource[] = imported.map((item) => ({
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
    }));

    return { newSources, mismatchNotes };
  }

  async function handleJsonUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    if (!studentSelected) {
      setMessage("교육기수를 고르고 교육생번호는 숫자로 입력해주세요.");
      event.target.value = "";
      return;
    }

    try {
      const allSources: AssessmentSource[] = [];
      const mismatches: string[] = [];

      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`${file.name}: 10MB 이하 파일을 선택해주세요.`);
        }
        const raw: unknown = JSON.parse(await file.text());
        const { newSources, mismatchNotes } = await processJsonPayload(raw, file.name);
        allSources.push(...newSources);
        mismatches.push(...mismatchNotes);
      }

      setDrivingSources(allSources);
      setSelectedEventId(null);
      setFocusPoint(null);
      setFitRequest((n) => n + 1);

      const mismatchMsg =
        mismatches.length > 0
          ? ` (주의: 일부 파일 식별값이 선택값과 다릅니다 — ${mismatches.join(", ")})`
          : "";
      setMessage(`${allSources.length}개 주행 기록을 연결했습니다.${mismatchMsg}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "JSON 파일을 읽지 못했습니다.");
    } finally {
      event.target.value = "";
    }
  }

  async function loadSampleTrack() {
    try {
      const response = await fetch(SAMPLE_GPS_URL);
      if (!response.ok) throw new Error("샘플 GPS 파일을 불러오지 못했습니다.");
      const raw: unknown = await response.json();
      const { newSources } = await processJsonPayload(raw, "gps_sample.json");
      setDrivingSources(newSources);
      setSelectedEventId(null);
      setFocusPoint(null);
      setFitRequest((n) => n + 1);
      setMessage("첨부하신 실제 GPS 샘플 주행 기록을 불러왔습니다. 지도와 10대 위험행동 진단을 바로 확인하세요.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "샘플을 불러오지 못했습니다.");
    }
  }

  async function handleExcelUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
        throw new Error("엑셀(.xlsx, .xls) 또는 CSV 파일을 선택해주세요.");
      }

      const bytes = await file.arrayBuffer();
      const parsed = parseObservationExcel(bytes);

      setExcelRows(parsed.rows);
      setExcelFileName(file.name);
      setExcelWarnings(parsed.warnings);

      const match =
        parsed.format === "vertical-legacy"
          ? parsed.rows[0]
          : parsed.rows.find(
              (row) =>
                (row.cohortId === selectedStudent.cohortId ||
                  row.cohortLabel === cohortById(selectedStudent.cohortId)?.label) &&
                matchStudentNumber(row.studentNumber, selectedStudent.studentNumber),
            ) ?? parsed.rows[0];

      if (match) {
        if (match.cohortId && match.studentNumber) {
          setSelectedStudent({
            cohortId: match.cohortId,
            studentNumber: match.studentNumber,
            studentName: "",
          });
        }
        applyMatchedRow(match);
      }

      setMessage(
        `${file.name}: 총 ${parsed.rows.length}명의 관찰일지를 불러왔습니다` +
          (match && match.studentNumber
            ? ` (${match.cohortLabel} · ${match.studentNumber}번 자동 연결됨)`
            : ""),
      );
    } catch (error) {
      setExcelRows([]);
      setExcelFileName("");
      setExcelWarnings([]);
      setMessage(error instanceof Error ? error.message : "엑셀 파일을 읽지 못했습니다.");
    } finally {
      event.target.value = "";
    }
  }

  function loadSavedZones() {
    try {
      const saved = localStorage.getItem(ZONE_STORAGE_KEY);
      if (!saved) {
        setDetailZones([]);
        setMessage("저장된 상세구역이 없습니다. 전체 기록 기본 분석을 진행합니다.");
        return;
      }
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed)) {
        throw new Error("상세구역 저장 형식이 올바르지 않습니다.");
      }
      setDetailZones(parsed as DetailZone[]);
      setMessage(`${parsed.length}개 상세구역을 불러왔습니다.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "상세구역을 읽지 못했습니다.");
    }
  }

  // 실시간 브라우저 분석 & 오픈스트리트맵 미리보기용 데이터
  const liveReport = useMemo(() => {
    const measurements = drivingSources.flatMap((s) =>
      s.kind === "driving-json" ? [s.data] : [],
    );
    if (measurements.length === 0) return null;
    return buildDrivingReport({
      educationNumber: studentKey(selectedStudent),
      studentName: "",
      measurements,
      zones: detailZones,
      defaultSpeedLimitKph,
    });
  }, [drivingSources, selectedStudent, detailZones, defaultSpeedLimitKph]);

  const allSamples = useMemo<DrivingSample[]>(
    () =>
      drivingSources.flatMap((s) =>
        s.kind === "driving-json" ? s.data.samples : [],
      ),
    [drivingSources],
  );

  const liveEvents = useMemo<ReportEvent[]>(() => {
    if (!liveReport) return [];
    return [...liveReport.events, ...liveReport.comfortEvents];
  }, [liveReport]);

  const riskMarkers = useMemo(
    () =>
      liveEvents.flatMap((ev, idx) =>
        ev.position
          ? [
              {
                id: `${ev.id}-${idx}`,
                lat: ev.position.lat,
                lng: ev.position.lng,
                title: `${idx + 1}. ${ev.name}`,
                description: `${ev.speedFlowLabel} · ${ev.actionSteps}`,
                color: ev.category === "risk10" ? "#dc2626" : "#ea580c",
              },
            ]
          : [],
      ),
    [liveEvents],
  );

  const riskSegments = useMemo(
    () =>
      liveEvents.flatMap((ev, idx) => {
        const pts = ev.clipSamples
          .filter((s) => s.lat !== null && s.lng !== null && (s.isFocus ?? true))
          .map((s) => ({ lat: s.lat!, lng: s.lng! }));
        if (pts.length < 2) return [];
        return [
          {
            id: `seg-${ev.id}-${idx}`,
            points: pts,
            title: `${idx + 1}. ${ev.name}`,
            description: ev.featureSummary,
            color: ev.category === "risk10" ? "#dc2626" : "#f59e0b",
          },
        ];
      }),
    [liveEvents],
  );

  const activeItems = matchedExcelRow ? matchedExcelRow.record.items : manualItems;

  const observation: ObservationRecord = {
    id: matchedExcelRow?.record.id ?? "manual-observation",
    student: { ...selectedStudent },
    evaluatedAt: matchedEvaluatedAt,
    evaluatorName: evaluatorName.trim() || null,
    items: activeItems,
    instructorComment,
  };

  const selectedStudentSources: AssessmentSource[] = [
    ...drivingSources,
    ...(instructorComment.trim() || activeItems.length > 0
      ? [
          {
            id: "observation-source",
            kind: "observation" as const,
            student: { ...selectedStudent },
            data: observation,
          },
        ]
      : []),
  ];

  const excelAverage = useMemo(() => {
    const valid = excelRows.filter((r) => r.totalScore !== null);
    if (valid.length === 0) return null;
    return (
      valid.reduce((sum, r) => sum + (r.totalScore ?? 0), 0) / valid.length
    ).toFixed(1);
  }, [excelRows]);

  return (
    <main className="independent-analysis">
      <header>
        <p className="eyebrow">DEAR DRIVER · DIAGNOSTIC WORKSPACE</p>
        <h1>교육생 운전행동 진단 및 리포트 발급</h1>
        <p className="muted">
          GPS 주행 JSON(10대 위험행동 분석)과 9열 승객보호 관찰일지 엑셀을 결합해
          오픈스트리트맵 기반 개인별 종합결과지(PDF)를 생성합니다.
        </p>
        <ReportNav current="/reports/diagnose" />
      </header>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {/* 1. 교육생 및 분석 기준 */}
      <section className="card">
        <h2>1. 교육생 선택 및 분석 기준</h2>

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
                  }, true)
                }
              />
              {cohort.label}
            </label>
          ))}
        </fieldset>

        <div className="caution-form-grid">
          <label>
            교육생 번호 (숫자)
            <input
              inputMode="numeric"
              value={selectedStudent.studentNumber}
              onChange={(event) =>
                changeStudent({
                  ...selectedStudent,
                  studentNumber: event.target.value.replace(/\D/g, "").slice(0, 6),
                }, true)
              }
              placeholder="예: 001"
            />
          </label>

          <label>
            기본 제한속도 (km/h · 선택)
            <input
              type="number"
              min="1"
              max="150"
              value={defaultLimitInput}
              onChange={(event) => setDefaultLimitInput(event.target.value)}
              placeholder="예: 40"
            />
          </label>
        </div>

        <p className="helper-text">
          {studentSelected
            ? `현재 대상: ${cohortById(selectedStudent.cohortId)?.label ?? selectedStudent.cohortId} · ${selectedStudent.studentNumber}번 · 과속 판정 기본 제한속도 ${defaultSpeedLimitKph ? `${defaultSpeedLimitKph}km/h` : "미설정"}`
            : "교육기수와 교육생번호를 먼저 입력해주세요."}
        </p>
      </section>

      {/* 2. 주행 JSON 업로드 */}
      <section className="card">
        <h2>2. 주행 GPS JSON 업로드</h2>

        <div className="map-toolbar">
          <label className="button primary file-label">
            주행 JSON 파일 선택
            <input
              type="file"
              accept=".json,application/json"
              multiple
              disabled={!studentSelected}
              onChange={handleJsonUpload}
            />
          </label>

          <button
            type="button"
            className="button secondary"
            disabled={!studentSelected}
            onClick={loadSampleTrack}
          >
            첨부된 샘플 GPS 데이터 불러오기
          </button>

          <label className="risk-checkbox" style={{ marginLeft: 8 }}>
            <input
              type="checkbox"
              checked={assumeKoreaTime}
              onChange={(event) => setAssumeKoreaTime(event.target.checked)}
            />
            시간대 없는 기록을 한국 표준시(+09:00)로 해석
          </label>
        </div>

        <p className="helper-text">
          스마트폰 GPS 배열(<code>name, samples[time, lat, lon, speedKmh, accuracyM]</code>) 및
          향후 <code>cohortId</code>·<code>studentNumber</code> 포함 형식을 모두 지원합니다.
          방위각(headingDeg)이 없어도 연속 GPS 좌표에서 회전·진로변경을 자동 추정합니다.
        </p>

        {drivingSources.length > 0 && liveReport && (
          <div className="diag-kpi-strip">
            <div className="diag-kpi">
              <span>주행 거리</span>
              <strong>{(liveReport.metrics.totalDistanceM / 1000).toFixed(2)} km</strong>
            </div>
            <div className="diag-kpi">
              <span>주행 시간</span>
              <strong>{formatClock(liveReport.metrics.durationSeconds)}</strong>
            </div>
            <div className="diag-kpi">
              <span>최고 / 평균 속도</span>
              <strong>
                {liveReport.metrics.maxSpeedKph ?? "-"} / {liveReport.metrics.avgMovingSpeedKph ?? "-"} km/h
              </strong>
            </div>
            <div className="diag-kpi">
              <span>최대 감속도</span>
              <strong>{liveReport.metrics.maxDecelKphPerSec ?? "-"} (km/h)/s</strong>
            </div>
            <div className="diag-kpi">
              <span>10대 위험행동</span>
              <strong style={{ color: liveReport.events.length > 0 ? "#b42318" : "#15803d" }}>
                {liveReport.events.length}건
              </strong>
            </div>
            <div className="diag-kpi">
              <span>승객 배려 주의</span>
              <strong style={{ color: liveReport.comfortEvents.length > 0 ? "#b45309" : "#15803d" }}>
                {liveReport.comfortEvents.length}건
              </strong>
            </div>
          </div>
        )}
      </section>

      {/* 3. 승객보호 관찰일지 엑셀 일괄 업로드 */}
      <section className="card">
        <h2>3. 승객보호 관찰일지 엑셀 일괄 업로드 (9열 양식)</h2>

        <div className="map-toolbar">
          <label className="button primary file-label">
            관찰일지 엑셀 선택 (.xlsx / .csv)
            <input
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              onChange={handleExcelUpload}
            />
          </label>

          <button
            type="button"
            className="button secondary"
            onClick={downloadObservationTemplate}
          >
            9열 엑셀 양식 다운로드 (.xlsx)
          </button>
        </div>

        <p className="helper-text">
          1열(A) 타임스탬프 · 2열(B) 교육기수 · 3열(C) 교육생 번호 · 4~8열(D~H) 평가항목
          (정차위치 10 / 기어·주차브레이크 10 / 방향지시등 10 / 개문·승하차 10 / 시선처리 20) ·
          9열(I) 교수 의견
        </p>

        {excelFileName && (
          <p className="helper-text" style={{ color: "#1d4ed8", fontWeight: 600 }}>
            불러온 파일: {excelFileName} · 총 {excelRows.length}명
            {excelAverage !== null ? ` · 평균 ${excelAverage} / 60점` : ""}
            {matchedExcelRow
              ? ` · 현재 교육생 매칭됨 (${matchedExcelRow.totalScore ?? "-"}/${matchedExcelRow.maxScore}점)`
              : " · 현재 교육생과 일치하는 행 없음"}
          </p>
        )}

        {excelWarnings.length > 0 && (
          <div className="analysis-notes" style={{ marginTop: 12 }}>
            <ul>
              {excelWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {excelRows.length > 0 && (
          <div className="table-wrapper" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>교육기수</th>
                  <th>번호</th>
                  <th>합계</th>
                  <th>교수 의견 요약</th>
                  <th>선택</th>
                </tr>
              </thead>
              <tbody>
                {excelRows.map((row) => {
                  const isCurrent = matchedExcelRow?.rowIndex === row.rowIndex;
                  return (
                    <tr
                      key={`${row.rowIndex}-${row.cohortId}-${row.studentNumber}`}
                      style={isCurrent ? { background: "#eff6ff" } : undefined}
                    >
                      <td>{row.cohortLabel}</td>
                      <td>{row.studentNumber || "-"}</td>
                      <td>
                        <strong>
                          {row.totalScore !== null ? `${row.totalScore} / ${row.maxScore}` : "부분입력"}
                        </strong>
                      </td>
                      <td style={{ maxWidth: 360 }}>
                        {row.record.instructorComment
                          ? row.record.instructorComment.slice(0, 60) +
                            (row.record.instructorComment.length > 60 ? "…" : "")
                          : "-"}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`button ${isCurrent ? "primary" : "secondary"}`}
                          style={{ padding: "6px 12px", fontSize: 12 }}
                          onClick={() => {
                            if (row.cohortId && row.studentNumber) {
                              setSelectedStudent({
                                cohortId: row.cohortId,
                                studentNumber: row.studentNumber,
                                studentName: "",
                              });
                            }
                            applyMatchedRow(row);
                          }}
                        >
                          {isCurrent ? "연결됨" : "선택"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="caution-form-grid" style={{ marginTop: 18 }}>
          <label>
            확인자/평가자 이름 (선택)
            <input
              value={evaluatorName}
              onChange={(event) => setEvaluatorName(event.target.value)}
              placeholder="리포트 하단 표기용"
            />
          </label>
        </div>

        <label className="caution-note-label">
          교수 종합 의견 (엑셀 9열 자동 반영 · 직접 수정 가능)
          <textarea
            rows={4}
            value={instructorComment}
            onChange={(event) => setInstructorComment(event.target.value)}
            placeholder="엑셀 9열에 입력된 교수 의견이 자동으로 채워지며, 필요 시 여기서 수정할 수 있습니다."
          />
        </label>
      </section>

      {/* 4. 실시간 10대 위험행동 & 오픈스트리트맵 미리보기 */}
      {liveReport && (
        <section className="card">
          <h2>4. 실시간 10대 위험행동 진단 및 오픈스트리트맵 미리보기</h2>
          <p className="helper-text" style={{ marginBottom: 14 }}>
            이벤트를 클릭하면 지도가 해당 발생 구간으로 이동하며 속도와 개선 안내를 표시합니다.
          </p>

          <div className="diag-risk10-grid">
            {liveReport.risk10Summary.map((item) => (
              <div
                key={item.type}
                className={`diag-risk10-item status-${item.status === "검출" ? "danger" : item.status === "판단보류" ? "muted" : "ok"}`}
              >
                <div className="diag-risk10-top">
                  <strong>{item.label}</strong>
                  <span>{item.status === "판단보류" ? "보류" : `${item.count}건`}</span>
                </div>
                <small>{item.criterion}</small>
                <small className="muted">{item.maxMeasuredLabel !== "-" ? `최대 ${item.maxMeasuredLabel}` : item.basisNote}</small>
              </div>
            ))}
          </div>

          <div className="diag-map-layout">
            <div>
              <CourseMap
                sections={[]}
                draft={[]}
                drawing={false}
                samples={allSamples}
                fitRequest={fitRequest}
                onMapClick={() => {}}
                riskMarkers={riskMarkers}
                riskSegments={riskSegments}
                focusPoint={focusPoint}
              />
            </div>

            <div className="diag-event-list">
              <h3>검출 구간 목록 ({liveEvents.length}건)</h3>
              {liveEvents.length === 0 ? (
                <p className="helper-text">
                  검출된 위험·주의 구간이 없습니다. 현재 속도 흐름이 안정적입니다.
                </p>
              ) : (
                liveEvents.map((ev, idx) => {
                  const active = selectedEventId === ev.id;
                  return (
                    <button
                      type="button"
                      key={`${ev.id}-${idx}`}
                      className={`diag-event-card ${active ? "active" : ""}`}
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        if (ev.position) setFocusPoint(ev.position);
                      }}
                    >
                      <div className="diag-event-head">
                        <strong>
                          {idx + 1}. {ev.name}
                        </strong>
                        <span
                          className={
                            ev.category === "risk10"
                              ? "risk-badge"
                              : "caution-pill"
                          }
                        >
                          {ev.category === "risk10" ? "10대 위험" : "배려 주의"}
                        </span>
                      </div>
                      <p className="diag-event-meta">
                        {formatClock(ev.offsetStartSec)}~{formatClock(ev.offsetEndSec)} · {ev.speedFlowLabel}
                      </p>
                      <p className="diag-event-advice">{ev.actionSteps}</p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* 5. 상세구역 & PDF 생성 */}
      <section className="card">
        <h2>5. 상세구역(선택) 및 진단지 PDF 발급</h2>

        <div className="map-toolbar">
          <button
            type="button"
            className="button secondary"
            onClick={loadSavedZones}
          >
            저장된 정류장·정지선 불러오기
          </button>
          <span className="helper-text" style={{ margin: 0 }}>
            연결된 상세구역: {detailZones.length}개 · 주행 JSON {drivingSources.length}개 · 관찰일지 {activeItems.length > 0 ? `${activeItems.length}항목` : "없음"}
          </span>
        </div>

        <DiagnoseButton
          request={{
            student: selectedStudent,
            sources: selectedStudentSources,
            zones: detailZones,
            defaultSpeedLimitKph,
            peerStats,
          }}
        />
      </section>
    </main>
  );
}