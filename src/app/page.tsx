"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ChangeEvent } from "react";
import {
  Activity,
  ArrowRight,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";

import UnifiedCourseZoneEditor from "@/components/UnifiedCourseZoneEditor";
import { useAssessmentWorkspace } from "@/components/AssessmentWorkspaceProvider";
import {
  downloadJson,
  type DrivingSample,
  type Measurement,
} from "@/lib/driving";
import { formatCohortDisplay } from "@/lib/assessment/identity";
import {
  downloadObservationTemplate,
  parseObservationExcel,
} from "@/lib/assessment/excel-import";
import {
  importMeasurements,
  inspectQuality,
  type ImportedSession,
} from "@/lib/smartphone-import";

const SAMPLE_GPS_URL = "/assets/aistudio/gps_tracks_1797985753279_0263fdbb.json";

const menus = [
  { id: "home", label: "메인 홈", icon: LayoutDashboard },
  { id: "input", label: "데이터 입력", icon: Upload },
  { id: "diagnosis", label: "진단하기", icon: ClipboardCheck },
  { id: "course", label: "코스·주의시설 설정", icon: MapIcon },
  { id: "simulation", label: "시뮬레이션 테스트", icon: FlaskConical },
] as const;

type MenuId = (typeof menus)[number]["id"];
type DataTab = "measurement" | "observation";

function formatDuration(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const {
    drivingSessions,
    setDrivingSessions,
    addDrivingSessions,
    activeSessionIndex,
    setActiveSessionIndex,
    activeMeasurement,
    excelRows,
    setExcelRows,
    excelFileName,
    setExcelFileName,
    excelWarnings,
    setExcelWarnings,
    sections,
    zones,
  } = useAssessmentWorkspace();

  const [menu, setMenu] = useState<MenuId>("home");
  const [dataTab, setDataTab] = useState<DataTab>("measurement");
  const [assumeKoreaTime, setAssumeKoreaTime] = useState(true);
  const [notice, setNotice] = useState("");

  const activeLabel =
    menus.find((item) => item.id === menu)?.label ?? "메인 홈";

  const totalSamples = useMemo(
    () =>
      drivingSessions.reduce(
        (sum, session) => sum + session.measurement.samples.length,
        0,
      ),
    [drivingSessions],
  );

  const excelAverage = useMemo(() => {
    const valid = excelRows.filter((r) => r.totalScore !== null);
    if (valid.length === 0) return null;
    return (
      valid.reduce((sum, r) => sum + (r.totalScore ?? 0), 0) / valid.length
    ).toFixed(1);
  }, [excelRows]);

  function navigate(next: MenuId) {
    if (next === "diagnosis") {
      router.push("/reports/diagnose");
      return;
    }

    setMenu(next);
    setNotice("");
  }

  async function handleJsonUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    try {
      const importedAll: ImportedSession[] = [];

      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`${file.name}: 10MB 이하의 JSON 파일을 선택해주세요.`);
        }
        const raw: unknown = JSON.parse(await file.text());
        const imported = importMeasurements(raw, {
          participantCode: "",
          assumeKoreaTime,
        });
        importedAll.push(...imported);
      }

      addDrivingSessions(importedAll);
      setActiveSessionIndex(drivingSessions.length);

      const parsedStudents = importedAll.filter(
        (item) =>
          item.measurement.cohortId && item.measurement.studentNumber,
      ).length;

      setNotice(
        `${importedAll.length}개 주행 GPS 기록을 불러왔습니다` +
          (parsedStudents > 0
            ? ` (기수·번호 자동 인식 ${parsedStudents}건).`
            : " (파일 내 기수·번호 미포함 — 진단하기 화면에서 그대로 분석할 수 있습니다)."),
      );
    } catch (error) {
      setNotice(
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
      setNotice(
        "첨부된 샘플 GPS 주행 기록을 불러왔습니다. 진단하기로 이동하면 지도와 10대 위험행동 결과를 바로 확인할 수 있습니다.",
      );
    } catch (error) {
      setNotice(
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

      setNotice(
        `${file.name}: 총 ${parsed.rows.length}명의 승객보호 관찰일지를 불러왔습니다. 진단하기 화면에서 자동 연결됩니다.`,
      );
    } catch (error) {
      setExcelRows([]);
      setExcelFileName("");
      setExcelWarnings([]);
      setNotice(
        error instanceof Error ? error.message : "엑셀 파일을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  function generateSimulation() {
    const section = sections.find((item) => item.enabled);

    if (!section) {
      setNotice("코스·주의시설 설정에서 사용할 코스 구간(선)을 먼저 그려주세요.");
      return;
    }

    const start = Date.now();
    const points = section.points;
    const samples: DrivingSample[] = [];

    for (let segment = 1; segment < points.length; segment += 1) {
      const from = points[segment - 1];
      const to = points[segment];

      const dx = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
      const dy = to.lat - from.lat;
      const headingDeg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;

      for (let step = 0; step < 10; step += 1) {
        const ratio = step / 10;
        const index = samples.length;

        samples.push({
          timestamp: new Date(start + index * 1000).toISOString(),
          lat: from.lat + (to.lat - from.lat) * ratio,
          lng: from.lng + (to.lng - from.lng) * ratio,
          speedKph: index % 20 < 5 ? 15 : 25,
          rpm: 1200,
          brakePressed: index % 20 < 5,
          headingDeg,
          gpsAccuracyM: 3,
        });
      }
    }

    const endpoint = points[points.length - 1];
    samples.push({
      timestamp: new Date(start + samples.length * 1000).toISOString(),
      lat: endpoint.lat,
      lng: endpoint.lng,
      speedKph: 0,
      rpm: 800,
      brakePressed: true,
      headingDeg: samples[samples.length - 1]?.headingDeg ?? null,
      gpsAccuracyM: 3,
    });

    const measurement: Measurement = {
      schemaVersion: "1.0",
      sessionId: `SIM-${start}`,
      participantCode: "unassigned:SIM-001",
      name: `시뮬레이션 (${section.name})`,
      samples,
      metadata: {
        source: "simulation",
        speedSource: "gps",
        headingSource: "measured",
        originalTimeZone: "explicit",
        importedAt: new Date(start).toISOString(),
      },
    };

    setDrivingSessions([
      {
        measurement,
        quality: inspectQuality(samples),
        warnings: [
          "코스 기반 UI 테스트용 가상 데이터입니다. 실제 차량 거동과 다릅니다.",
        ],
      },
    ]);
    setActiveSessionIndex(0);

    setNotice(
      "가상 주행 데이터를 생성해 작업공간에 저장했습니다. 진단하기 화면으로 이동해 확인할 수 있습니다.",
    );
  }

  const statItems = [
    {
      label: "주행 GPS 기록",
      value: `${drivingSessions.length}건`,
      detail: `총 ${totalSamples}개 샘플`,
      icon: Activity,
    },
    {
      label: "관찰일지 엑셀",
      value: `${excelRows.length}명`,
      detail: excelFileName || "엑셀 미업로드",
      icon: FileSpreadsheet,
    },
    {
      label: "코스·주의시설",
      value: `${sections.length + zones.length}개`,
      detail: `코스 ${sections.length} · 시설 ${zones.length}`,
      icon: MapIcon,
    },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">
            Dear Driver<span>.</span>
          </div>
          <p>
            운전행동 분석 플랫폼
            <br />
            교육 관리 시스템
          </p>
        </div>

        <div className="nav-label">교육 관리</div>

        <nav aria-label="주 메뉴">
          {menus.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${menu === id ? "active" : ""}`}
              aria-current={menu === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={21} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-note">
          <Activity size={18} />
          <div>
            <strong>실시간 작업공간 연동</strong>
            <p>입력 → 진단 → PDF 발급</p>
          </div>
        </div>

        <div className="sidebar-user">
          <div className="avatar">
            <UserRound size={21} />
          </div>
          <div>
            <strong>교육 관리자</strong>
            <p>로컬 개발 모드</p>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="page-header">
          <div>
            <p className="eyebrow">진단 리포트 작성</p>
            <h1>{activeLabel}</h1>
          </div>

          <span className="environment-badge">PROTOTYPE</span>
        </header>

        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="알림 닫기"
            >
              ×
            </button>
          </div>
        )}

        {(menu === "home" || menu === "input") && (
          <div className="metric-grid">
            {statItems.map(({ label, value, detail, icon: Icon }) => (
              <section className="metric-card" key={label}>
                <div>
                  <p>{label}</p>
                  <strong>{value}</strong>
                  <small>{detail}</small>
                </div>
                <span className="metric-icon">
                  <Icon size={25} />
                </span>
              </section>
            ))}
          </div>
        )}

        {menu === "home" && (
          <>
            <section className="hero">
              <span className="pill">10대 위험행동 · 엑셀 일괄 관찰일지</span>
              <h2>
                데이터 입력부터 진단지 발급까지
                <br />
                하나의 흐름으로 연결됩니다.
              </h2>
              <p>
                GPS JSON 파일에서 기수·번호를 자동 인식하고, 9열 관찰일지 엑셀과
                <br />
                통합 코스·주의시설 지도를 바로 진단 화면으로 전달합니다.
              </p>

              <div className="map-toolbar">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => navigate("input")}
                >
                  데이터 입력 시작 <ArrowRight size={18} />
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => navigate("course")}
                >
                  코스·주의시설 설정
                </button>
              </div>
            </section>

            <section className="card overview-card">
              <h2>권장 진행 순서</h2>
              <ol className="guide-list">
                <li>
                  코스·주의시설 설정에서 주행 코스 구간(선)과 정류장·정지선·어린이보호구역
                  등 주의시설(원형 구역)을 한 지도에서 등록합니다.
                </li>
                <li>
                  데이터 입력에서 측정 앱 GPS JSON 파일(여러 개 가능)과 9열 승객보호
                  관찰일지 엑셀 파일을 업로드합니다.
                </li>
                <li>
                  진단하기 화면으로 이동하면 업로드한 데이터와 기수·번호가 자동으로
                  연결되어 10대 위험행동 분석과 PDF 리포트를 발급할 수 있습니다.
                </li>
              </ol>
            </section>
          </>
        )}

        {menu === "input" && (
          <>
            <section className="card input-intro">
              <div>
                <h2>진단에 필요한 자료를 입력하세요</h2>
                <p className="muted">
                  여기서 올린 GPS JSON과 관찰일지 엑셀은 진단하기 화면에 자동으로
                  공유됩니다.
                </p>
              </div>

              <button
                type="button"
                className="button primary"
                disabled={drivingSessions.length === 0}
                onClick={() => navigate("diagnosis")}
              >
                진단하기로 이동 <ArrowRight size={17} />
              </button>
            </section>

            <div className="data-tabs" role="tablist" aria-label="입력 자료 종류">
              <button
                type="button"
                role="tab"
                aria-selected={dataTab === "measurement"}
                className={dataTab === "measurement" ? "selected" : ""}
                onClick={() => setDataTab("measurement")}
              >
                1. 주행 GPS JSON 업로드 ({drivingSessions.length})
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={dataTab === "observation"}
                className={dataTab === "observation" ? "selected" : ""}
                onClick={() => setDataTab("observation")}
              >
                2. 승객보호 관찰일지 엑셀 ({excelRows.length})
              </button>
            </div>

            {dataTab === "measurement" ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <h2>주행 GPS JSON 업로드</h2>
                    <p className="muted">
                      파일 상단의 <code>cohortId</code>(교육기수)와{" "}
                      <code>studentNumber</code>(교육생 번호)를 자동 파싱합니다.
                    </p>
                  </div>
                </div>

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

                  {drivingSessions.length > 0 && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setDrivingSessions([]);
                        setActiveSessionIndex(0);
                        setNotice("불러온 주행 GPS 기록을 비웠습니다.");
                      }}
                    >
                      전체 비우기
                    </button>
                  )}
                </div>

                <label className="risk-checkbox" style={{ marginTop: 12 }}>
                  <input
                    type="checkbox"
                    checked={assumeKoreaTime}
                    onChange={(event) => setAssumeKoreaTime(event.target.checked)}
                  />
                  시간대 표시가 없는 기록을 한국 표준시(+09:00)로 해석
                </label>

                <p className="helper-text" style={{ marginTop: 10 }}>
                  권장 JSON 형식:{" "}
                  <code>
                    {"{ cohortId, studentNumber, tracks: [{ name, samples: [...] }] }"}
                  </code>
                  (기존 배열 형식도 자동 호환됩니다.)
                </p>

                {drivingSessions.length === 0 ? (
                  <div className="empty-state" style={{ marginTop: 18 }}>
                    <Upload size={30} />
                    <strong>업로드된 주행 GPS 기록이 없습니다.</strong>
                    <p className="muted">
                      측정 앱에서 내보낸 JSON 파일을 선택하거나 샘플을 불러와 주세요.
                    </p>
                  </div>
                ) : (
                  <>
                    {(() => {
                      const counts = new Map<string, number>();
                      drivingSessions.forEach((s) => {
                        const c = s.measurement.cohortId;
                        const n = s.measurement.studentNumber;
                        if (c && n) {
                          const key = `${formatCohortDisplay(c)} ${n}번`;
                          counts.set(key, (counts.get(key) ?? 0) + 1);
                        }
                      });
                      const repeated = Array.from(counts.entries()).filter(
                        ([, count]) => count >= 2,
                      );
                      if (repeated.length === 0 && drivingSessions.length < 2) {
                        return null;
                      }
                      return (
                        <p
                          className="helper-text"
                          style={{ color: "#5132a0", fontWeight: 600, marginTop: 14 }}
                        >
                          {repeated.length > 0
                            ? `반복 주행 감지: ${repeated.map(([label, c]) => `${label}(${c}회)`).join(", ")} — 진단하기 화면에서 시간순 개선·악화 추이를 바로 비교할 수 있습니다.`
                            : `총 ${drivingSessions.length}건 업로드됨 — 같은 교육생의 JSON이 2건 이상이면 진단하기 화면에서 회차별 변화 분석이 자동 활성화됩니다.`}
                        </p>
                      );
                    })()}
                    <div className="table-wrapper" style={{ marginTop: 12 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>교육기수</th>
                          <th>교육생 번호</th>
                          <th>세션명</th>
                          <th>샘플 수</th>
                          <th>시간</th>
                          <th>관리</th>
                        </tr>
                      </thead>
                      <tbody>
                        {drivingSessions.map((session, idx) => {
                          const { measurement, quality } = session;
                          const isActive = idx === activeSessionIndex;
                          const hasIdentity =
                            Boolean(measurement.cohortId) &&
                            Boolean(measurement.studentNumber);
                          return (
                            <tr
                              key={`${measurement.sessionId}-${idx}`}
                              style={isActive ? { background: "#eff6ff" } : undefined}
                            >
                              <td>
                                {hasIdentity
                                  ? formatCohortDisplay(measurement.cohortId!)
                                  : "파일 내 미지정"}
                              </td>
                              <td>
                                <strong>
                                  {measurement.studentNumber
                                    ? `${measurement.studentNumber}번`
                                    : "-"}
                                </strong>
                              </td>
                              <td>{measurement.name ?? measurement.sessionId}</td>
                              <td>{quality.sampleCount}개</td>
                              <td>{formatDuration(quality.durationSeconds)}</td>
                              <td>
                                <div className="map-toolbar" style={{ gap: 6 }}>
                                  <button
                                    type="button"
                                    className={`button ${isActive ? "primary" : "secondary"}`}
                                    style={{ padding: "5px 10px", fontSize: 12 }}
                                    onClick={() => setActiveSessionIndex(idx)}
                                  >
                                    {isActive ? "활성" : "선택"}
                                  </button>
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => removeSession(idx)}
                                    aria-label="기록 삭제"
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
                  </>
                )}
              </section>
            ) : (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <h2>승객보호 관찰일지 (엑셀 일괄 업로드)</h2>
                    <p className="muted">
                      수동 입력 대신 9열 엑셀 파일(.xlsx/.xls/.csv)로 한 번에 불러옵니다.
                    </p>
                  </div>
                </div>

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
                    <Download size={16} /> 9열 엑셀 양식 다운로드 (.xlsx)
                  </button>

                  {excelRows.length > 0 && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setExcelRows([]);
                        setExcelFileName("");
                        setExcelWarnings([]);
                        setNotice("불러온 관찰일지 엑셀 데이터를 비웠습니다.");
                      }}
                    >
                      전체 비우기
                    </button>
                  )}
                </div>

                <p className="helper-text" style={{ marginTop: 10 }}>
                  열 구성: 1열(A) 타임스탬프 · 2열(B) 교육기수 · 3열(C) 교육생 번호 ·
                  4~8열(D~H) 정차위치(10) / 기어·주차브레이크(10) / 방향지시등(10) /
                  개문·승하차(10) / 시선처리(20) · 9열(I) 교수 의견
                </p>

                {excelFileName && (
                  <p
                    className="helper-text"
                    style={{ color: "#1d4ed8", fontWeight: 600, marginTop: 8 }}
                  >
                    불러온 파일: {excelFileName} · 총 {excelRows.length}명
                    {excelAverage !== null ? ` · 평균 ${excelAverage} / 60점` : ""}
                  </p>
                )}

                {excelWarnings.length > 0 && (
                  <div className="analysis-notes" style={{ marginTop: 12 }}>
                    <ul>
                      {excelWarnings.map((warning, i) => (
                        <li key={i}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {excelRows.length === 0 ? (
                  <div className="empty-state" style={{ marginTop: 18 }}>
                    <FileSpreadsheet size={30} />
                    <strong>업로드된 관찰일지 엑셀이 없습니다.</strong>
                    <p className="muted">
                      양식을 내려받아 교육생별 점수와 교수 의견을 입력한 뒤 첨부해주세요.
                    </p>
                  </div>
                ) : (
                  <div className="table-wrapper" style={{ marginTop: 18 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>교육기수</th>
                          <th>교육생 번호</th>
                          <th>합계</th>
                          <th>교수 의견 요약</th>
                        </tr>
                      </thead>
                      <tbody>
                        {excelRows.map((row) => (
                          <tr
                            key={`${row.rowIndex}-${row.cohortId}-${row.studentNumber}`}
                          >
                            <td>{row.cohortLabel}</td>
                            <td>
                              <strong>{row.studentNumber ? `${row.studentNumber}번` : "-"}</strong>
                            </td>
                            <td>
                              <strong>
                                {row.totalScore !== null
                                  ? `${row.totalScore} / ${row.maxScore}`
                                  : "부분입력"}
                              </strong>
                            </td>
                            <td style={{ maxWidth: 420 }}>
                              {row.record.instructorComment
                                ? row.record.instructorComment.slice(0, 70) +
                                  (row.record.instructorComment.length > 70 ? "…" : "")
                                : "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {menu === "course" && <UnifiedCourseZoneEditor onNotice={setNotice} />}

        {menu === "simulation" && (
          <section className="card">
            <div className="card-heading">
              <div>
                <h2>설정 코스 기반 가상 GPS 생성</h2>
                <p className="muted">
                  첫 번째 활성 코스 구간(선)을 따라 테스트용 주행 JSON을 생성합니다.
                </p>
              </div>
            </div>

            <div className="simulation-panel">
              <FlaskConical size={40} />
              <h3>실제 장비 없이 데이터 흐름 확인</h3>
              <p>
                생성된 자료는 작업공간에 자동 등록되어 진단하기 화면에서 바로
                확인할 수 있습니다.
              </p>

              <button
                type="button"
                className="button primary"
                onClick={generateSimulation}
              >
                가상 데이터 생성
              </button>

              {activeMeasurement && (
                <div className="map-toolbar">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() =>
                      downloadJson(
                        `${activeMeasurement.sessionId}.json`,
                        activeMeasurement,
                      )
                    }
                  >
                    JSON 다운로드
                  </button>

                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => navigate("diagnosis")}
                  >
                    진단하기로 이동
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        <footer className="footer">
          코스 구간과 주의시설은 브라우저에 저장되며, 업로드한 주행 GPS·관찰일지
          엑셀은 데이터 입력 화면과 진단하기 화면 사이에 실시간 연동됩니다.
        </footer>
      </main>
    </div>
  );
}