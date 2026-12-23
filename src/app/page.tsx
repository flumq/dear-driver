"use client";
import DrivingReviewPanel from "@/components/DrivingReviewPanel";
import SmartphoneImportPanel from "@/components/SmartphoneImportPanel";
import RiskAnalysisPanel from "@/components/RiskAnalysisPanel";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ChangeEvent } from "react";
import {
  Activity,
  ArrowRight,
  ClipboardCheck,
  Download,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  Upload,
  UserRound,
} from "lucide-react";

import {
  defaultObservation,
  downloadJson,
  hasGps,
  inspectGps,
  observationItems,
  parseMeasurement,
  routeLengthM,
  type Coordinate,
  type CourseSection,
  type DrivingSample,
  type Measurement,
} from "@/lib/driving";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도를 불러오는 중입니다.</div>,
});

const menus = [
  { id: "home", label: "메인 홈", icon: LayoutDashboard },
  { id: "input", label: "데이터 입력", icon: Upload },
  { id: "diagnosis", label: "진단하기", icon: ClipboardCheck },
  { id: "course", label: "코스·구간 설정", icon: MapIcon },
  { id: "simulation", label: "시뮬레이션 테스트", icon: FlaskConical },
] as const;

type MenuId = (typeof menus)[number]["id"];
type DataTab = "measurement" | "observation";

const STORAGE_KEY = "dear-driver-settings-v1";

function isValidSection(value: unknown): value is CourseSection {
  if (typeof value !== "object" || value === null) return false;

  const section = value as Partial<CourseSection>;

  return (
    typeof section.id === "string" &&
    typeof section.name === "string" &&
    typeof section.widthM === "number" &&
    Number.isFinite(section.widthM) &&
    section.widthM > 0 &&
    typeof section.speedReferenceKph === "number" &&
    Number.isFinite(section.speedReferenceKph) &&
    section.speedReferenceKph > 0 &&
    typeof section.enabled === "boolean" &&
    Array.isArray(section.points) &&
    section.points.length >= 2 &&
    section.points.every(
      (point: Coordinate) =>
        point &&
        typeof point.lat === "number" &&
        Number.isFinite(point.lat) &&
        Math.abs(point.lat) <= 90 &&
        typeof point.lng === "number" &&
        Number.isFinite(point.lng) &&
        Math.abs(point.lng) <= 180,
    )
  );
}

export default function DashboardPage() {
  const [menu, setMenu] = useState<MenuId>("home");
  const [dataTab, setDataTab] = useState<DataTab>("measurement");
  const [measurement, setMeasurement] = useState<Measurement | null>(null);
  const [sections, setSections] = useState<CourseSection[]>([]);
  const [observation, setObservation] = useState<number[]>([
    ...defaultObservation,
  ]);
  const router = useRouter();
  const [storageReady, setStorageReady] = useState(false);
  const [notice, setNotice] = useState("");

  const [drawing, setDrawing] = useState(false);
  const [draft, setDraft] = useState<Coordinate[]>([]);
  const [selectedCoordinate, setSelectedCoordinate] =
    useState<Coordinate | null>(null);

  const [sectionName, setSectionName] = useState("");
  const [widthM, setWidthM] = useState("18");
  const [speedReference, setSpeedReference] = useState("30");
  const [fitRequest, setFitRequest] = useState(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);

      if (saved) {
        const parsed = JSON.parse(saved);

        queueMicrotask(() => {
          if (Array.isArray(parsed.sections)) {
            setSections(parsed.sections.filter(isValidSection));
          }

          if (
            Array.isArray(parsed.observation) &&
            parsed.observation.length === observationItems.length &&
            parsed.observation.every(
              (score: unknown, index: number) =>
                typeof score === "number" &&
                Number.isInteger(score) &&
                score % 5 === 0 &&
                score >= 0 &&
                score <= observationItems[index].max,
            )
          ) {
            setObservation(parsed.observation);
          }

          setStorageReady(true);
        });
      } else {
        queueMicrotask(() => setStorageReady(true));
      }
    } catch {
      queueMicrotask(() => {
        setNotice("저장된 설정을 읽지 못했습니다. 기본 설정으로 시작합니다.");
        setStorageReady(true);
      });
    }
  }, []);

  useEffect(() => {
    if (!storageReady) return;

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ sections, observation }),
      );
    } catch {
      queueMicrotask(() => {
        setNotice("브라우저에 설정을 저장하지 못했습니다. JSON으로 백업해주세요.");
      });
    }
  }, [sections, observation, storageReady]);

  const observationTotal = observation.reduce((sum, value) => sum + value, 0);
  const normalizedScore = (observationTotal / 60) * 100;

  const inspection = useMemo(
    () => (measurement ? inspectGps(measurement, sections) : null),
    [measurement, sections],
  );

  const activeLabel =
    menus.find((item) => item.id === menu)?.label ?? "메인 홈";

  function navigate(next: MenuId) {
  if (next === "diagnosis") {
    router.push("/analysis");
    return;
  }

  setMenu(next);
  setNotice("");
}
  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("10MB 이하의 JSON 파일을 선택해주세요.");
      }

      const parsed = parseMeasurement(JSON.parse(await file.text()));

      setMeasurement(parsed);
      setNotice(`${parsed.sessionId}: 측정 자료를 불러왔습니다.`);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "파일을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  function saveSection() {
    const width = Number(widthM);
    const speed = Number(speedReference);

    if (
      !sectionName.trim() ||
      draft.length < 2 ||
      routeLengthM(draft) < 1 ||
      !Number.isFinite(width) ||
      width <= 0 ||
      !Number.isFinite(speed) ||
      speed <= 0
    ) {
      setNotice("이름, 유효한 폭·속도 참고값, 길이 1m 이상의 구간을 지정해주세요.");
      return;
    }

    setSections((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        name: sectionName.trim(),
        widthM: width,
        speedReferenceKph: speed,
        enabled: true,
        points: [...draft],
      },
    ]);

    setDraft([]);
    setDrawing(false);
    setSectionName("");
    setNotice("구간을 저장했습니다.");
  }

  function generateSimulation() {
    const section = sections.find((item) => item.enabled);

    if (!section) {
      setNotice("코스·구간 설정에서 사용할 구간을 먼저 그려주세요.");
      return;
    }

    const start = Date.now();
    const points = section.points;
    const samples: DrivingSample[] = [];

    for (let segment = 1; segment < points.length; segment += 1) {
      const from = points[segment - 1];
      const to = points[segment];

      const dx =
        (to.lng - from.lng) *
        Math.cos((from.lat * Math.PI) / 180);

      const dy = to.lat - from.lat;

      const headingDeg =
        ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;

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

          // 추가: 가상 센서값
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

    setMeasurement({
      schemaVersion: "1.0",
      sessionId: `SIM-${start}`,
      participantCode: "TEST-001",
      samples,
    });

    setNotice(
      "가상 데이터를 생성했습니다. GPS 이동과 차속은 물리적으로 동기화하지 않은 UI 테스트 자료입니다.",
    );
  }

  const statItems = [
    {
      label: "입력한 교육생",
      value: measurement ? "1명" : "0명",
      detail: "현재 불러온 대상자 기준",
      icon: UserRound,
    },
    {
      label: "측정 기록",
      value: measurement ? "1건" : "0건",
      detail: `${measurement?.samples.length ?? 0}개 샘플`,
      icon: Activity,
    },
    {
      label: "등록 구간",
      value: `${sections.length}개`,
      detail: "브라우저에 저장",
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
            <strong>GPS 분석 프로토타입</strong>
            <p>서버·실제 장비 미연결</p>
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
            <button onClick={() => setNotice("")} aria-label="알림 닫기">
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
              <span className="pill">GPS · OBD · BRAKE</span>
              <h2>
                측정부터 코스 분석까지
                <br />
                하나의 흐름으로 관리하세요.
              </h2>
              <p>
                교육장 지도에 구간을 설정하고,
                <br />
                앱에서 측정한 GPS 데이터를 비교할 수 있습니다.
              </p>

              <button
                className="button primary"
                onClick={() => navigate("course")}
              >
                코스 설정 시작 <ArrowRight size={18} />
              </button>
            </section>

            <section className="card overview-card">
              <h2>권장 테스트 순서</h2>
              <ol className="guide-list">
                <li>코스·구간 설정에서 지도에 기준선을 그립니다.</li>
                <li>시뮬레이션에서 가상 GPS 데이터를 생성합니다.</li>
                <li>데이터 입력에서 관찰일지를 작성합니다.</li>
                <li>진단하기에서 구간 포함 여부를 확인합니다.</li>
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
                  측정 기록을 불러오고 평가자의 관찰일지를 입력합니다.
                </p>
              </div>

              <button
                className="button primary"
                disabled={!measurement}
                onClick={() => navigate("diagnosis")}
              >
                진단하기로 이동 <ArrowRight size={17} />
              </button>

              <div className="info-panel full-width">
                <strong>대상자 코드 안내</strong>
                <p>
                  {measurement?.participantCode ?? "2026-버스-12-007"} · 앱과
                  평가 자료에서 같은 코드를 사용하세요. 앞자리 0도 유지해야 합니다.
                </p>
              </div>
            </section>

            <div className="data-tabs" role="tablist" aria-label="입력 자료 종류">
              <button
                role="tab"
                aria-selected={dataTab === "measurement"}
                className={dataTab === "measurement" ? "selected" : ""}
                onClick={() => setDataTab("measurement")}
              >
                1. 스마트폰·차량 측정
              </button>

              <button
                role="tab"
                aria-selected={dataTab === "observation"}
                className={dataTab === "observation" ? "selected" : ""}
                onClick={() => setDataTab("observation")}
              >
                2. 승객보호 관찰일지
              </button>
            </div>

            {dataTab === "measurement" ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <h2>측정 JSON 가져오기</h2>
                    <p className="muted">
                      timestamp, lat, lng, speedKph 등의 값을 읽습니다.
                    </p>
                  </div>

                  <label className="button primary file-label">
                    <Upload size={17} /> 파일 선택
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleUpload}
                    />
                  </label>
                </div>

                {measurement ? (
                  <>
                    <div className="info-panel">
                      <strong>{measurement.sessionId}</strong>
                      <p>
                        대상자 {measurement.participantCode} ·{" "}
                        {measurement.samples.length}개 샘플
                      </p>
                    </div>

                    <div className="table-wrapper">
                      <table>
                        <thead>
                          <tr>
                            <th>시각</th>
                            <th>위도</th>
                            <th>경도</th>
                            <th>차속</th>
                            <th>브레이크</th>
                          </tr>
                        </thead>
                        <tbody>
                          {measurement.samples.slice(0, 10).map((sample, index) => (
                            <tr key={index}>
                              <td>{sample.timestamp}</td>
                              <td>{sample.lat?.toFixed(7) ?? "미수신"}</td>
                              <td>{sample.lng?.toFixed(7) ?? "미수신"}</td>
                              <td>{sample.speedKph ?? "미수신"}</td>
                              <td>
                                {sample.brakePressed === null
                                  ? "UNKNOWN"
                                  : sample.brakePressed
                                    ? "ON"
                                    : "OFF"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="helper-text">처음 10개 샘플만 표시합니다.</p>
                  </>
                ) : (
                  <div className="empty-state">
                    <Upload size={32} />
                    <strong>측정 파일을 선택해주세요.</strong>
                    <p>파일이 없다면 시뮬레이션으로 테스트할 수 있습니다.</p>
                  </div>
                )}
              </section>
            ) : (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <h2>승객보호 관찰일지</h2>
                    <p className="muted">
                      아래 선택지는 UI 초안입니다. 실제 평가 규정에 맞춰 확정하세요.
                    </p>
                  </div>
                </div>

                <div className="table-wrapper">
                  <table className="observation-table">
                    <thead>
                      <tr>
                        <th>관찰 항목</th>
                        <th>평가자 입력</th>
                        <th>배점</th>
                      </tr>
                    </thead>
                    <tbody>
                      {observationItems.map((item, index) => (
                        <tr key={item.id}>
                          <th scope="row">{item.label}</th>
                          <td>
                            <select
                              aria-label={item.label}
                              value={observation[index]}
                              onChange={(event) => {
                                const score = Number(event.target.value);
                                setObservation((previous) =>
                                  previous.map((value, itemIndex) =>
                                    itemIndex === index ? score : value,
                                  ),
                                );
                              }}
                            >
                              {Array.from(
                                { length: item.max / 5 + 1 },
                                (_, step) => step * 5,
                              ).map((score) => (
                                <option key={score} value={score}>
                                  {score}점
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>{item.max}점</td>
                        </tr>
                      ))}

                      <tr>
                        <th scope="row">관찰일지 합계</th>
                        <td>
                          <strong>{observationTotal}점</strong>
                        </td>
                        <td>60점</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <p className="score-description">
                  100점 환산 {normalizedScore.toFixed(1)}점
                  <span> / 최종 종합점수와는 별도입니다.</span>
                </p>

                <button
                  className="button secondary"
                  onClick={() =>
                    setObservation([...defaultObservation])
                  }
                >
                  예시값으로 초기화
                </button>
              </section>
            )}
          </>
        )}

        {menu === "course" && (
          <div className="map-editor-grid">
            <section className="card map-editor">
              <div className="map-toolbar">
                <button
                  className={`button ${drawing ? "primary" : "secondary"}`}
                  onClick={() => setDrawing((previous) => !previous)}
                >
                  {drawing ? "그리기 종료" : "구간 그리기"}
                </button>

                <button
                  className="button secondary"
                  disabled={!draft.length}
                  onClick={() => setDraft((previous) => previous.slice(0, -1))}
                >
                  마지막 점 취소
                </button>

                <button
                  className="button secondary"
                  onClick={() => setDraft([])}
                >
                  초안 지우기
                </button>

                <button
                  className="button secondary"
                  disabled={!measurement?.samples.some(hasGps)}
                  onClick={() => setFitRequest((previous) => previous + 1)}
                >
                  측정 경로 보기
                </button>
              </div>

              <div className="info-panel">
                <strong>
                  {drawing
                    ? "지도를 클릭하여 구간 중심선을 그리세요."
                    : "지도는 드래그로 이동하고 클릭하면 좌표를 확인합니다."}
                </strong>
                <p>
                  {selectedCoordinate
                    ? `위도 ${selectedCoordinate.lat.toFixed(7)} · 경도 ${selectedCoordinate.lng.toFixed(7)}`
                    : "선택한 좌표가 없습니다."}
                </p>
              </div>

              <CourseMap
                sections={sections}
                draft={draft}
                drawing={drawing}
                samples={measurement?.samples ?? []}
                fitRequest={fitRequest}
                onMapClick={(point) => {
                  setSelectedCoordinate(point);
                  if (drawing) {
                    setDraft((previous) => [...previous, point]);
                  }
                }}
              />

              <p className="helper-text">
                보라색: 저장 구간 · 청록색: 작성 중 · 주황색: 측정 GPS 경로
              </p>
            </section>

            <aside className="card section-settings">
              <h2>구간 이름과 검사 기준</h2>

              <label>
                구간 이름
                <input
                  value={sectionName}
                  onChange={(event) => setSectionName(event.target.value)}
                  placeholder="예: 직선 제동 구간"
                />
              </label>

              <label>
                적용 전체 폭(m)
                <input
                  type="number"
                  min="1"
                  value={widthM}
                  onChange={(event) => setWidthM(event.target.value)}
                />
              </label>

              <label>
                교육용 속도 참고값(km/h)
                <input
                  type="number"
                  min="1"
                  value={speedReference}
                  onChange={(event) => setSpeedReference(event.target.value)}
                />
              </label>

              <p className="helper-text">
                기준점 {draft.length}개 · 길이 약{" "}
                {Math.round(routeLengthM(draft))}m
              </p>

              <button className="button primary" onClick={saveSection}>
                새 구간 저장
              </button>

              <hr />

              <h3>저장된 구간</h3>

              {sections.length === 0 && (
                <p className="muted">등록된 구간이 없습니다.</p>
              )}

              {sections.map((section) => (
                <div className="saved-section" key={section.id}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={section.enabled}
                      onChange={() =>
                        setSections((previous) =>
                          previous.map((item) =>
                            item.id === section.id
                              ? { ...item, enabled: !item.enabled }
                              : item,
                          ),
                        )
                      }
                    />
                    <strong>{section.name}</strong>
                  </label>

                  <p>
                    폭 {section.widthM}m ·{" "}
                    {Math.round(routeLengthM(section.points))}m · 참고값{" "}
                    {section.speedReferenceKph}km/h
                  </p>

                  <button
                    className="text-button"
                    onClick={() =>
                      setSections((previous) =>
                        previous.filter((item) => item.id !== section.id),
                      )
                    }
                  >
                    삭제
                  </button>
                </div>
              ))}

              <button
                className="button secondary"
                disabled={!sections.length}
                onClick={() =>
                  downloadJson("course-settings.json", {
                    schemaVersion: "1.0",
                    sections,
                  })
                }
              >
                <Download size={16} /> 코스 설정 백업
              </button>
            </aside>
          </div>
        )}

        {menu === "diagnosis" && (
          <section className="card">
            <div className="card-heading">
              <div>
                <h2>GPS 구간 기초 검사</h2>
                <p className="muted">
                  현재 측정 데이터와 활성 구간으로 자동 계산합니다.
                </p>
              </div>
            </div>

            {!inspection ? (
              <div className="empty-state">
                <ClipboardCheck size={32} />
                <strong>측정 데이터를 먼저 등록해주세요.</strong>
              </div>
            ) : (
              <>
                <div className="info-panel">
                  <strong>{measurement?.participantCode}</strong>
                  <p>{measurement?.sessionId}</p>
                </div>

                <div className="stats-grid">
                  <Stat label="전체 샘플" value={`${inspection.totalCount}개`} />
                  <Stat label="GPS 보유" value={`${inspection.gpsCount}개`} />
                  <Stat
                    label="GPS 미수신"
                    value={`${inspection.missingGpsCount}개`}
                  />

                  {inspection.enabledSectionCount > 0 && (
                    <>
                      <Stat
                        label="활성 구간 안"
                        value={`${inspection.insideCount}개`}
                      />
                      <Stat
                        label="활성 구간 밖"
                        value={`${inspection.outsideCount}개`}
                      />
                      <Stat
                        label="속도 참고값 초과 샘플"
                        value={`${inspection.aboveReferenceCount}개`}
                      />
                    </>
                  )}
                </div>

                {inspection.enabledSectionCount === 0 && (
                  <p className="notice">
                    활성 구간이 없어 구간 안/밖 검사는 수행하지 않았습니다.
                  </p>
                )}

                <div className="info-panel">
                  <strong>
                    관찰일지 {observationTotal}/60점 · 환산{" "}
                    {normalizedScore.toFixed(1)}점
                  </strong>
                  <p>
                    관찰일지는 현재 브라우저의 임시 평가값입니다. 교육생별 저장과
                    종합점수 결합은 아직 구현하지 않았습니다.
                  </p>
                </div>

                <p className="helper-text">
                  구간 밖 샘플은 GPS 오차, 구간 설정 오류, 실제 이탈 등 여러 원인이
                  있을 수 있습니다. 초과 샘플 수는 초과 횟수나 지속 시간이 아닙니다.
                </p>
              </>
            )}
          </section>
        )}

        {menu === "simulation" && (
          <section className="card">
            <div className="card-heading">
              <div>
                <h2>설정 구간 기반 가상 GPS 생성</h2>
                <p className="muted">
                  첫 번째 활성 구간을 따라 가상 측정값을 생성합니다.
                </p>
              </div>
            </div>

            <div className="simulation-panel">
              <FlaskConical size={40} />
              <h3>실제 장비 없이 데이터 흐름 확인</h3>
              <p>
                생성된 자료는 구간 포함 검사와 화면 확인용이며,
                <br />
                실제 차량의 운동이나 센서 특성을 재현하지 않습니다.
              </p>

              <button className="button primary" onClick={generateSimulation}>
                가상 데이터 생성
              </button>

              {measurement && (
                <div className="map-toolbar">
                  <button
                    className="button secondary"
                    onClick={() =>
                      downloadJson(
                        `${measurement.sessionId}.json`,
                        measurement,
                      )
                    }
                  >
                    JSON 다운로드
                  </button>

                  <button
                    className="button secondary"
                    onClick={() => navigate("diagnosis")}
                  >
                    검사 결과 보기
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

{(
  menu === "input" ||
  menu === "course" ||
  menu === "diagnosis"
) && (
  <DrivingReviewPanel
    measurement={measurement}
    sections={sections}
    onSelectMeasurement={setMeasurement}
  />
)}
        <footer className="footer">
          코스·관찰일지는 브라우저에 저장됩니다. 측정 데이터는 새로고침 시
          초기화됩니다. 공식 교육 평가용이 아닌 개발 초안입니다.
        </footer>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}