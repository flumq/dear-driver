"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { Trash2 } from "lucide-react";

import DiagnoseButton from "@/components/reports/DiagnoseButton";
import DrivingProgressionPanel from "@/components/DrivingProgressionPanel";
import ReportNav from "@/components/reports/ReportNav";
import { useAssessmentWorkspace } from "@/components/AssessmentWorkspaceProvider";

import type { Coordinate, DrivingSample } from "@/lib/driving";
import { maskGpsOutliers } from "@/lib/gps-filter";
import {
  importMeasurements,
  type ImportedSession,
} from "@/lib/smartphone-import";
import {
  formatCohortDisplay,
  normalizeCohortValue,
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
import { buildDrivingReport } from "@/lib/report-builder";
import type { MapSampleTrack } from "@/components/CourseMap";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도를 불러오는 중입니다.</div>,
});

const MAP_TRACK_COLORS = [
  "#f97316",
  "#2563eb",
  "#059669",
  "#7c3aed",
  "#db2777",
  "#0891b2",
];

const SAMPLE_GPS_URL = "/assets/aistudio/gps_tracks_1797985753279_0263fdbb.json";

function formatClock(sec: number) {
  const whole = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export default function StudentDiagnosePage() {
  const {
    drivingSessions,
    setDrivingSessions,
    addDrivingSessions,
    activeSessionIndex,
    setActiveSessionIndex,
    excelRows,
    setExcelRows,
    excelFileName,
    setExcelFileName,
    excelWarnings,
    setExcelWarnings,
    sections,
    zones,
    defaultLimitInput,
    setDefaultLimitInput,
    defaultSpeedLimitKph,
  } = useAssessmentWorkspace();

  const [assumeKoreaTime, setAssumeKoreaTime] = useState(true);
  const [filterCohort, setFilterCohort] = useState("");
  const [filterStudentNumber, setFilterStudentNumber] = useState("");
  const [selectedMapIds, setSelectedMapIds] = useState<string[] | null>(null);
  const [filterGpsSpikes, setFilterGpsSpikes] = useState(true);
  const [manualExcelRowIndex, setManualExcelRowIndex] = useState<number | null>(
    null,
  );
  const [evaluatorName, setEvaluatorName] = useState("");
  const [commentOverrides, setCommentOverrides] = useState<
    Record<string, string>
  >({});

  const [message, setMessage] = useState("");
  const [focusPoint, setFocusPoint] = useState<Coordinate | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

  const hasFilterInput = Boolean(
    filterCohort.trim() || filterStudentNumber.trim(),
  );

  // 기수·번호 필터 입력 시 해당 교육생의 주행 기록만 추려냄
  const visibleSessions = useMemo(() => {
    if (!hasFilterInput) return drivingSessions;
    const normFilterCohort = filterCohort.trim()
      ? normalizeCohortValue(filterCohort.trim())
      : "";
    const normFilterNum = filterStudentNumber.trim();

    return drivingSessions.filter((session) => {
      const sCohort = session.measurement.cohortId
        ? normalizeCohortValue(session.measurement.cohortId)
        : "";
      const sNum = session.measurement.studentNumber?.trim() ?? "";

      const cohortOk =
        !normFilterCohort ||
        sCohort === normFilterCohort ||
        formatCohortDisplay(sCohort).includes(filterCohort.trim());
      const numOk = !normFilterNum || matchStudentNumber(sNum, normFilterNum);

      return cohortOk && numOk;
    });
  }, [drivingSessions, hasFilterInput, filterCohort, filterStudentNumber]);

  const activeSession = drivingSessions[activeSessionIndex] ?? visibleSessions[0] ?? null;

  const parsedCohortId =
    activeSession?.measurement.cohortId?.trim() ||
    (filterCohort.trim() ? normalizeCohortValue(filterCohort.trim()) : "");
  const parsedStudentNumber =
    activeSession?.measurement.studentNumber?.trim() || filterStudentNumber.trim();
  const hasParsedIdentity = Boolean(parsedCohortId && parsedStudentNumber);

  // 반복 주행 비교용: 필터 입력이 있으면 해당 교육생 전체, 아니면 선택된 교육생의 전체 기록
  const activeSessions = useMemo(() => {
    if (hasFilterInput) return visibleSessions;
    if (!activeSession) return [];
    if (!hasParsedIdentity) {
      const allUnassigned = drivingSessions.every(
        (s) => !s.measurement.cohortId && !s.measurement.studentNumber,
      );
      return allUnassigned && drivingSessions.length >= 2
        ? drivingSessions
        : [activeSession];
    }
    return drivingSessions.filter(
      (session) =>
        session.measurement.cohortId === parsedCohortId &&
        matchStudentNumber(
          session.measurement.studentNumber ?? "",
          parsedStudentNumber,
        ),
    );
  }, [
    hasFilterInput,
    visibleSessions,
    activeSession,
    drivingSessions,
    hasParsedIdentity,
    parsedCohortId,
    parsedStudentNumber,
  ]);

  // 지도에 실제 띄울 주행 파일(회차) 목록
  // - 기수·번호를 입력했고 별도 체크 선택이 없으면 그 사람의 모든 주행 기록을 색상별로 분리 표시
  // - 기수·번호가 비어 있고 별도 체크 선택이 없으면 현재 선택한 1개 파일만 표시(전체가 한꺼번에 겹치지 않도록)
  const mapSessions = useMemo(() => {
    if (visibleSessions.length === 0) return [];
    if (selectedMapIds !== null) {
      const matched = visibleSessions.filter((s) =>
        selectedMapIds.includes(s.measurement.sessionId),
      );
      if (matched.length > 0) return matched;
    }
    if (hasFilterInput) return visibleSessions;
    if (activeSession && visibleSessions.includes(activeSession)) {
      return [activeSession];
    }
    return [visibleSessions[0]];
  }, [visibleSessions, selectedMapIds, hasFilterInput, activeSession]);

  // JSON의 기수·번호로 관찰일지 엑셀 행 자동 매칭 (미포함 파일은 수동 연결 선택 지원)
  const matchedExcelRow = useMemo<ParsedExcelObservation | null>(() => {
    if (excelRows.length === 0) return null;

    if (hasParsedIdentity) {
      const auto = excelRows.find(
        (row) =>
          (row.cohortId === parsedCohortId ||
            row.cohortLabel === formatCohortDisplay(parsedCohortId)) &&
          matchStudentNumber(row.studentNumber, parsedStudentNumber),
      );
      if (auto) return auto;
    }

    if (manualExcelRowIndex !== null) {
      return (
        excelRows.find((row) => row.rowIndex === manualExcelRowIndex) ?? null
      );
    }

    return null;
  }, [
    excelRows,
    hasParsedIdentity,
    parsedCohortId,
    parsedStudentNumber,
    manualExcelRowIndex,
  ]);

  const activeStudent = useMemo<StudentIdentity>(() => {
    const cohortId =
      parsedCohortId || matchedExcelRow?.cohortId || "unassigned";
    const studentNumber =
      parsedStudentNumber || matchedExcelRow?.studentNumber || "000";
    return { cohortId, studentNumber, studentName: "" };
  }, [parsedCohortId, parsedStudentNumber, matchedExcelRow]);

  const activeStudentDisplayKey = `${activeStudent.cohortId}:${activeStudent.studentNumber}`;
  const activeComment =
    commentOverrides[activeStudentDisplayKey] ??
    matchedExcelRow?.record.instructorComment ??
    "";

  const peerStats = useMemo(
    () => computeObservationPeerStats(excelRows, matchedExcelRow),
    [excelRows, matchedExcelRow],
  );

  async function handleJsonUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    try {
      const importedAll: ImportedSession[] = [];

      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`${file.name}: 10MB 이하 파일을 선택해주세요.`);
        }
        const raw: unknown = JSON.parse(await file.text());
        const imported = importMeasurements(raw, {
          participantCode: "",
          assumeKoreaTime,
        });
        importedAll.push(...imported);
      }

      const nextIndex = drivingSessions.length;
      addDrivingSessions(importedAll);
      setActiveSessionIndex(nextIndex);
      setSelectedEventId(null);
      setFocusPoint(null);
      setFitRequest((n) => n + 1);

      const recognized = importedAll.filter(
        (s) => s.measurement.cohortId && s.measurement.studentNumber,
      ).length;

      setMessage(
        `${importedAll.length}개 주행 JSON을 연결했습니다` +
          (recognized > 0
            ? ` (기수·번호 자동 인식 ${recognized}건).`
            : " (파일에 기수·번호가 없어 미지정으로 표시됩니다)."),
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "JSON 파일을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  async function loadSampleTrack() {
    try {
      const response = await fetch(SAMPLE_GPS_URL);
      if (!response.ok) {
        throw new Error("샘플 GPS 파일을 불러오지 못했습니다.");
      }
      const raw: unknown = await response.json();
      const imported = importMeasurements(raw, {
        participantCode: "",
        assumeKoreaTime,
      });
      setDrivingSessions(imported);
      setActiveSessionIndex(0);
      setSelectedEventId(null);
      setFocusPoint(null);
      setFitRequest((n) => n + 1);
      setMessage(
        "첨부된 샘플 GPS 주행 기록을 불러왔습니다. 지도와 10대 위험행동 진단을 바로 확인하세요.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "샘플을 불러오지 못했습니다.",
      );
    }
  }

  function removeSession(index: number) {
    const next = drivingSessions.filter((_, idx) => idx !== index);
    setDrivingSessions(next);
    if (activeSessionIndex >= next.length) {
      setActiveSessionIndex(Math.max(0, next.length - 1));
    }
    setSelectedEventId(null);
    setFocusPoint(null);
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
      setManualExcelRowIndex(null);

      setMessage(
        `${file.name}: 총 ${parsed.rows.length}명의 관찰일지를 불러왔습니다.`,
      );
    } catch (error) {
      setExcelRows([]);
      setExcelFileName("");
      setExcelWarnings([]);
      setManualExcelRowIndex(null);
      setMessage(
        error instanceof Error ? error.message : "엑셀 파일을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  // 지도에 표시 중인 선택 회차 기준 GPS 이상치 마스킹 + 개별 트랙 분리
  const mapAnalysisData = useMemo(() => {
    const entries = mapSessions.map((session) => {
      if (!filterGpsSpikes) {
        return { measurement: session.measurement, removedCount: 0 };
      }
      const { samples, removedCount } = maskGpsOutliers(
        session.measurement.samples,
      );
      return {
        measurement: { ...session.measurement, samples },
        removedCount,
      };
    });
    return {
      cleanedMeasurements: entries.map((e) => e.measurement),
      totalRemovedSpikes: entries.reduce((sum, e) => sum + e.removedCount, 0),
    };
  }, [mapSessions, filterGpsSpikes]);

  const activeMeasurements = useMemo(
    () => activeSessions.map((session) => session.measurement),
    [activeSessions],
  );

  // 실시간 10대 위험행동 분석 (현재 지도에 표시된 선택 회차 기준)
  const liveReport = useMemo(() => {
    if (mapAnalysisData.cleanedMeasurements.length === 0) return null;
    return buildDrivingReport({
      educationNumber: activeStudentDisplayKey,
      studentName: "",
      measurements: mapAnalysisData.cleanedMeasurements,
      zones,
      defaultSpeedLimitKph,
    });
  }, [
    mapAnalysisData.cleanedMeasurements,
    activeStudentDisplayKey,
    zones,
    defaultSpeedLimitKph,
  ]);

  const mapSampleTracks = useMemo<MapSampleTrack[]>(
    () =>
      mapAnalysisData.cleanedMeasurements.map((m, idx) => {
        const identity =
          m.cohortId && m.studentNumber
            ? `${formatCohortDisplay(m.cohortId)} ${m.studentNumber}번 · `
            : "";
        return {
          id: m.sessionId,
          label: `${identity}${m.name ?? `주행 ${idx + 1}`}`,
          color: MAP_TRACK_COLORS[idx % MAP_TRACK_COLORS.length],
          samples: m.samples,
        };
      }),
    [mapAnalysisData.cleanedMeasurements],
  );

  const allSamples = useMemo<DrivingSample[]>(
    () => mapAnalysisData.cleanedMeasurements.flatMap((m) => m.samples),
    [mapAnalysisData.cleanedMeasurements],
  );

  const riskMarkers = useMemo(
    () =>
      (liveReport?.events ?? []).flatMap((ev, idx) =>
        ev.position
          ? [
              {
                id: `${ev.id}-${idx}`,
                lat: ev.position.lat,
                lng: ev.position.lng,
                title: `${idx + 1}. ${ev.name}`,
                description: `${ev.speedFlowLabel} · ${ev.actionSteps}`,
                color: "#dc2626",
              },
            ]
          : [],
      ),
    [liveReport],
  );

  const riskSegments = useMemo(
    () =>
      (liveReport?.events ?? []).flatMap((ev, idx) => {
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
            color: "#dc2626",
          },
        ];
      }),
    [liveReport],
  );

  const activeItems = matchedExcelRow ? matchedExcelRow.record.items : [];

  const observation: ObservationRecord = {
    id: matchedExcelRow?.record.id ?? "excel-observation",
    student: { ...activeStudent },
    evaluatedAt: matchedExcelRow?.record.evaluatedAt ?? null,
    evaluatorName:
      evaluatorName.trim() || matchedExcelRow?.record.evaluatorName || null,
    items: activeItems,
    instructorComment: activeComment,
  };

  const selectedStudentSources: AssessmentSource[] = [
    ...activeMeasurements.map((measurement, idx) => ({
      id: `${measurement.sessionId}-${idx}`,
      kind: "driving-json" as const,
      student: { ...activeStudent },
      data: {
        ...measurement,
        cohortId: activeStudent.cohortId,
        studentNumber: activeStudent.studentNumber,
        participantCode: activeStudentDisplayKey,
      },
    })),
    ...(activeComment.trim() || activeItems.length > 0
      ? [
          {
            id: "observation-source",
            kind: "observation" as const,
            student: { ...activeStudent },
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
          업로드된 GPS JSON에서 교육기수·교육생 번호를 자동으로 파싱하고,
          관찰일지 엑셀 및 통합 코스·주의시설 지도를 결합해 10대 위험행동
          종합결과지(PDF)를 생성합니다.
        </p>
        <ReportNav current="/reports/diagnose" />
      </header>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {/* 1. 주행 GPS JSON 자동 파싱 & 선택 */}
      <section className="card">
        <h2>1. 주행 GPS JSON 업로드 및 대상 자동 인식</h2>

        <div className="map-toolbar">
          <label className="button primary file-label">
            주행 JSON 파일 선택 (복수 가능)
            <input
              type="file"
              accept=".json,application/json"
              multiple
              onChange={handleJsonUpload}
            />
          </label>

          <button
            type="button"
            className="button secondary"
            onClick={loadSampleTrack}
          >
            첨부된 샘플 GPS 불러오기
          </button>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 8, fontSize: 13 }}>
            기본 제한속도 (km/h)
            <input
              type="number"
              min="1"
              max="150"
              value={defaultLimitInput}
              onChange={(event) => setDefaultLimitInput(event.target.value)}
              placeholder="예: 40"
              style={{ width: 80, padding: "6px 8px" }}
            />
          </label>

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
          기수·번호를 입력하면 <strong>그 교육생의 주행 기록만</strong> 필터링되어
          지도에 표시됩니다. 입력하지 않은 경우 아래 표에서 지도에 띄울 파일을
          직접 선택할 수 있습니다.
        </p>

        {/* 교육생 기수·번호 필터 입력란 */}
        <div
          className="map-toolbar"
          style={{
            marginTop: 12,
            padding: "12px 14px",
            borderRadius: 12,
            background: "#f8faff",
            border: "1px solid var(--border)",
          }}
        >
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            교육 기수 검색
            <input
              type="text"
              value={filterCohort}
              onChange={(event) => {
                setFilterCohort(event.target.value);
                setSelectedMapIds(null);
                setFocusPoint(null);
                setFitRequest((n) => n + 1);
              }}
              placeholder="예: 30"
              style={{ width: 90, padding: "6px 8px" }}
            />
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            교육생 번호 검색
            <input
              type="text"
              inputMode="numeric"
              value={filterStudentNumber}
              onChange={(event) => {
                setFilterStudentNumber(
                  event.target.value.replace(/\D/g, "").slice(0, 6),
                );
                setSelectedMapIds(null);
                setFocusPoint(null);
                setFitRequest((n) => n + 1);
              }}
              placeholder="예: 001"
              style={{ width: 90, padding: "6px 8px" }}
            />
          </label>

          {hasFilterInput && (
            <button
              type="button"
              className="button secondary"
              style={{ minHeight: 34, padding: "5px 12px", fontSize: 12 }}
              onClick={() => {
                setFilterCohort("");
                setFilterStudentNumber("");
                setSelectedMapIds(null);
                setFocusPoint(null);
                setFitRequest((n) => n + 1);
              }}
            >
              필터 초기화
            </button>
          )}

          {visibleSessions.length > 1 && (
            <button
              type="button"
              className="button secondary"
              style={{ minHeight: 34, padding: "5px 12px", fontSize: 12 }}
              onClick={() => {
                setSelectedMapIds(
                  visibleSessions.map((s) => s.measurement.sessionId),
                );
                setFitRequest((n) => n + 1);
              }}
            >
              표시 목록 전체 지도에 보기
            </button>
          )}
        </div>

        {drivingSessions.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <strong>불러온 주행 GPS 기록이 없습니다.</strong>
            <p className="muted">
              데이터 입력 화면에서 업로드하거나 위 버튼으로 JSON 파일을 바로
              선택하세요.
            </p>
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <strong>입력하신 기수·번호와 일치하는 주행 기록이 없습니다.</strong>
            <p className="muted">
              기수(예: 30) 또는 교육생 번호(예: 001)를 확인하거나 필터 초기화를 눌러주세요.
            </p>
          </div>
        ) : (
          <div className="table-wrapper" style={{ marginTop: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>지도 표시</th>
                  <th>인식된 교육기수</th>
                  <th>번호</th>
                  <th>세션명</th>
                  <th>샘플 수</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {visibleSessions.map((session) => {
                  const originalIdx = drivingSessions.indexOf(session);
                  const sid = session.measurement.sessionId;
                  const isShownOnMap = mapSessions.some(
                    (s) => s.measurement.sessionId === sid,
                  );
                  const cId = session.measurement.cohortId;
                  const sNo = session.measurement.studentNumber;
                  return (
                    <tr
                      key={`${sid}-${originalIdx}`}
                      style={isShownOnMap ? { background: "#eff6ff" } : undefined}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${session.measurement.name ?? sid} 지도에 표시`}
                          checked={isShownOnMap}
                          onChange={() => {
                            const currentIds = mapSessions.map(
                              (s) => s.measurement.sessionId,
                            );
                            const nextIds = isShownOnMap
                              ? currentIds.filter((id) => id !== sid)
                              : [...currentIds, sid];
                            if (nextIds.length === 0) return;
                            setSelectedMapIds(nextIds);
                            setFitRequest((n) => n + 1);
                          }}
                        />
                      </td>
                      <td>
                        {cId ? formatCohortDisplay(cId) : "파일 내 미지정"}
                      </td>
                      <td>
                        <strong>{sNo ? `${sNo}번` : "-"}</strong>
                      </td>
                      <td>
                        {session.measurement.name ?? sid}
                      </td>
                      <td>{session.quality.sampleCount}개</td>
                      <td>
                        <div className="map-toolbar" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className={`button ${isShownOnMap && mapSessions.length === 1 ? "primary" : "secondary"}`}
                            style={{ padding: "5px 10px", fontSize: 12 }}
                            onClick={() => {
                              setActiveSessionIndex(originalIdx);
                              setSelectedMapIds([sid]);
                              setSelectedEventId(null);
                              setFocusPoint(null);
                              setFitRequest((n) => n + 1);
                            }}
                          >
                            {isShownOnMap && mapSessions.length === 1
                              ? "지도 표시 중"
                              : "이 파일만 보기"}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            aria-label="세션 삭제"
                            onClick={() => removeSession(originalIdx)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeSession && liveReport && (
          <>
            <p
              className="helper-text"
              style={{ color: "#1d4ed8", fontWeight: 600, marginTop: 12 }}
            >
              현재 진단 대상:{" "}
              {hasParsedIdentity
                ? `${formatCohortDisplay(parsedCohortId)} · ${parsedStudentNumber}번 (JSON 자동 인식 · 주행 ${activeSessions.length}건 병합)`
                : `${activeSession.measurement.name ?? "업로드 기록"} (파일 내 기수·번호 미포함)`}
              {" · "}과속 판정 기본 제한속도{" "}
              {defaultSpeedLimitKph ? `${defaultSpeedLimitKph}km/h` : "미설정"}
            </p>

            <div className="diag-kpi-strip">
              <div className="diag-kpi">
                <span>주행 거리</span>
                <strong>
                  {(liveReport.metrics.totalDistanceM / 1000).toFixed(2)} km
                </strong>
              </div>
              <div className="diag-kpi">
                <span>주행 시간</span>
                <strong>
                  {formatClock(liveReport.metrics.durationSeconds)}
                </strong>
              </div>
              <div className="diag-kpi">
                <span>최고 / 평균 속도</span>
                <strong>
                  {liveReport.metrics.maxSpeedKph ?? "-"} /{" "}
                  {liveReport.metrics.avgMovingSpeedKph ?? "-"} km/h
                </strong>
              </div>
              <div className="diag-kpi">
                <span>최대 감속도</span>
                <strong>
                  {liveReport.metrics.maxDecelKphPerSec ?? "-"} (km/h)/s
                </strong>
              </div>
              <div className="diag-kpi">
                <span>10대 위험행동</span>
                <strong
                  style={{
                    color: liveReport.events.length > 0 ? "#b42318" : "#15803d",
                  }}
                >
                  {liveReport.events.length}건
                </strong>
              </div>
            </div>
          </>
        )}
      </section>

      {/* 2. 반복 주행 변화·추이 분석 (동일 교육생 2회차 이상 자동 비교) */}
      {activeMeasurements.length > 0 && (
        <DrivingProgressionPanel
          measurements={activeMeasurements}
          sections={sections}
          zones={zones}
          defaultSpeedLimitKph={defaultSpeedLimitKph}
          studentLabel={
            hasParsedIdentity
              ? `${formatCohortDisplay(parsedCohortId)} · ${parsedStudentNumber}번`
              : "식별값 미포함 기록"
          }
        />
      )}

      {/* 3. 승객보호 관찰일지 엑셀 연동 */}
      <section className="card">
        <h2>3. 승객보호 관찰일지 엑셀 연동 (9열 양식)</h2>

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
          1열(A) 타임스탬프 · 2열(B) 교육기수 · 3열(C) 교육생 번호 · 4~8열(D~H)
          평가항목 · 9열(I) 교수 의견
        </p>

        {excelFileName && (
          <p
            className="helper-text"
            style={{ color: "#1d4ed8", fontWeight: 600 }}
          >
            불러온 파일: {excelFileName} · 총 {excelRows.length}명
            {excelAverage !== null ? ` · 평균 ${excelAverage} / 60점` : ""}
            {matchedExcelRow
              ? ` · 현재 대상 매칭됨 (${matchedExcelRow.cohortLabel} ${matchedExcelRow.studentNumber}번 · ${matchedExcelRow.totalScore ?? "-"}/${matchedExcelRow.maxScore}점)`
              : " · 현재 JSON과 일치하는 행 없음"}
          </p>
        )}

        {excelRows.length > 0 && !hasParsedIdentity && (
          <p className="helper-text" style={{ color: "#b45309" }}>
            현재 JSON 파일에 기수·번호가 없어 자동 매칭할 수 없습니다. 아래
            표에서 연결할 교육생 행을 선택할 수 있습니다.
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
          <div className="table-wrapper" style={{ marginTop: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>교육기수</th>
                  <th>번호</th>
                  <th>합계</th>
                  <th>교수 의견 요약</th>
                  <th>연결</th>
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
                          {row.totalScore !== null
                            ? `${row.totalScore} / ${row.maxScore}`
                            : "부분입력"}
                        </strong>
                      </td>
                      <td style={{ maxWidth: 360 }}>
                        {row.record.instructorComment
                          ? row.record.instructorComment.slice(0, 60) +
                            (row.record.instructorComment.length > 60 ? "…" : "")
                          : "-"}
                      </td>
                      <td>
                        {hasParsedIdentity ? (
                          <span className="helper-text" style={{ margin: 0 }}>
                            {isCurrent ? "자동 매칭" : "-"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`button ${isCurrent ? "primary" : "secondary"}`}
                            style={{ padding: "5px 10px", fontSize: 12 }}
                            onClick={() =>
                              setManualExcelRowIndex(
                                isCurrent ? null : row.rowIndex,
                              )
                            }
                          >
                            {isCurrent ? "연결됨" : "연결"}
                          </button>
                        )}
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
          교수 종합 의견 (엑셀 9열 자동 반영 · 발급 전 수정 가능)
          <textarea
            rows={3}
            value={activeComment}
            onChange={(event) =>
              setCommentOverrides((prev) => ({
                ...prev,
                [activeStudentDisplayKey]: event.target.value,
              }))
            }
            placeholder="엑셀 9열에 입력된 교수 의견이 자동으로 채워지며, 필요 시 여기서 수정할 수 있습니다."
          />
        </label>
      </section>

      {/* 4. 실시간 10대 위험행동 & 오픈스트리트맵 미리보기 */}
      {liveReport && (
        <section className="card">
          <h2>4. 실시간 10대 위험행동 진단 및 오픈스트리트맵 미리보기</h2>
          <p className="helper-text" style={{ marginBottom: 14 }}>
            검출된 위험행동을 클릭하면 지도가 해당 발생 구간으로 이동하며
            속도와 개선 안내를 표시합니다.
          </p>

          <div className="diag-risk10-grid">
            {liveReport.risk10Summary.map((item) => (
              <div
                key={item.type}
                className={`diag-risk10-item status-${item.status === "검출" ? "danger" : item.status === "판단보류" ? "muted" : "ok"}`}
              >
                <div className="diag-risk10-top">
                  <strong>{item.label}</strong>
                  <span>
                    {item.status === "판단보류" ? "보류" : `${item.count}건`}
                  </span>
                </div>
                <small>{item.criterion}</small>
                <small className="muted">
                  {item.maxMeasuredLabel !== "-"
                    ? `최대 ${item.maxMeasuredLabel}`
                    : item.basisNote}
                </small>
              </div>
            ))}
          </div>

          <div
            className="map-toolbar"
            style={{ marginBottom: 12, justifyContent: "space-between" }}
          >
            <label className="risk-checkbox">
              <input
                type="checkbox"
                checked={filterGpsSpikes}
                onChange={(event) => {
                  setFilterGpsSpikes(event.target.checked);
                  setFitRequest((n) => n + 1);
                }}
              />
              GPS 급격히 튀는 값 자동 제거 (정확도 20m 초과 · 비정상 순간 점프 제외)
            </label>
            <span className="pill">
              지도 표시 {mapSampleTracks.length}개 회차 ·{" "}
              {filterGpsSpikes
                ? mapAnalysisData.totalRemovedSpikes > 0
                  ? `이상치 ${mapAnalysisData.totalRemovedSpikes}개 제거됨`
                  : "이상치 없음"
                : "원본 좌표 표시 중"}
            </span>
          </div>

          {mapSampleTracks.length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 12,
              }}
            >
              {mapSampleTracks.map((track) => (
                <span
                  key={track.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: "1px solid var(--border)",
                    background: "#fff",
                    fontSize: 12,
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: track.color,
                      display: "inline-block",
                    }}
                  />
                  {track.label}
                </span>
              ))}
            </div>
          )}

          <div className="diag-map-layout">
            <div>
              <CourseMap
                sections={sections}
                zones={zones}
                draft={[]}
                drawing={false}
                samples={allSamples}
                sampleTracks={mapSampleTracks}
                filterGpsSpikes={filterGpsSpikes}
                fitRequest={fitRequest}
                onMapClick={() => {}}
                riskMarkers={riskMarkers}
                riskSegments={riskSegments}
                focusPoint={focusPoint}
              />
            </div>

            <div className="diag-event-list">
              <h3>10대 위험행동 검출 목록 ({liveReport.events.length}건)</h3>
              {liveReport.events.length === 0 ? (
                <p className="helper-text">
                  검출된 10대 위험행동이 없습니다. 현재 속도·조향 흐름이
                  안정적입니다.
                </p>
              ) : (
                liveReport.events.map((ev, idx) => {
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
                        <span className="risk-badge">10대 위험</span>
                      </div>
                      <p className="diag-event-meta">
                        {formatClock(ev.offsetStartSec)}~
                        {formatClock(ev.offsetEndSec)} · {ev.speedFlowLabel}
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

      {/* 5. 통합 코스·주의시설 요약 & PDF 발급 */}
      <section className="card">
        <h2>5. 진단지 PDF 발급</h2>

        <div className="map-toolbar">
          <a href="/analysis" className="button secondary">
            코스·주의시설 설정 열기
          </a>
          <span className="helper-text" style={{ margin: 0 }}>
            자동 연결됨: 코스 {sections.length}개 · 주의시설 {zones.length}개 ·
            주행 JSON {activeMeasurements.length}건 · 관찰일지{" "}
            {activeItems.length > 0 ? `${activeItems.length}항목` : "없음"}
          </span>
        </div>

        <DiagnoseButton
          request={{
            student: activeStudent,
            sources: selectedStudentSources,
            zones,
            defaultSpeedLimitKph,
            peerStats,
          }}
        />
      </section>
    </main>
  );
}