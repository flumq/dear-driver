"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";

import {
  downloadJson,
  type Coordinate,
} from "@/lib/driving";

import {
  importMeasurements,
  type ImportedSession,
} from "@/lib/smartphone-import";

import {
  analyzeGlobalDriving,
  type AnalysisSettings,
  type DetailZone,
} from "@/lib/global-risk-analysis";

const CourseMap = dynamic(
  () => import("@/components/CourseMap"),
  {
    ssr: false,
    loading: () => (
      <div className="map-loading">지도를 불러오는 중입니다.</div>
    ),
  },
);

const STORAGE_KEY = "dear-driver-independent-zones-v1";

const zoneTypes: {
  value: DetailZone["type"];
  label: string;
}[] = [
  { value: "bus-stop", label: "버스정류장" },
  { value: "stop-line", label: "정지선 접근구역" },
  { value: "school-zone", label: "어린이보호구역" },
  { value: "construction", label: "공사구간" },
  { value: "roundabout", label: "회전교차로" },
  { value: "other", label: "기타" },
];

function validZone(value: unknown): value is DetailZone {
  if (!value || typeof value !== "object") return false;

  const zone = value as Partial<DetailZone>;

  return (
    typeof zone.id === "string" &&
    typeof zone.name === "string" &&
    zone.name.trim().length > 0 &&
    zoneTypes.some((type) => type.value === zone.type) &&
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

function formatTime(timestamp: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(timestamp));
}

export default function AnalysisPage() {
  const [sessions, setSessions] = useState<ImportedSession[]>([]);
  const [sessionIndex, setSessionIndex] = useState(0);

  const [participantCode, setParticipantCode] = useState("UNASSIGNED");
  const [assumeKoreaTime, setAssumeKoreaTime] = useState(true);

  const [defaultLimit, setDefaultLimit] = useState("");
  const [zones, setZones] = useState<DetailZone[]>([]);

  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");

  const [focusPoint, setFocusPoint] = useState<Coordinate | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<Coordinate | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoneName, setZoneName] = useState("");
  const [zoneType, setZoneType] =
    useState<DetailZone["type"]>("bus-stop");

  const [radius, setRadius] = useState("20");
  const [zoneLimit, setZoneLimit] = useState("");
  const [stopRequired, setStopRequired] = useState(false);
  const [stopThreshold, setStopThreshold] = useState("1");
  const [stopSeconds, setStopSeconds] = useState("2");
  const [note, setNote] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);

      if (raw) {
        const parsed: unknown = JSON.parse(raw);

        if (Array.isArray(parsed)) {
          setZones(parsed.filter(validZone));
        }
      }
    } catch {
      setMessage("상세구역 설정을 읽지 못했습니다.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(zones));
    } catch {
      setMessage("브라우저 저장에 실패했습니다. JSON으로 백업해주세요.");
    }
  }, [zones, ready]);

  const selectedSession = sessions[sessionIndex];
  const measurement = selectedSession?.measurement ?? null;

  const settings = useMemo<AnalysisSettings>(() => ({
    defaultSpeedLimitKph:
      defaultLimit.trim() !== "" &&
      Number.isFinite(Number(defaultLimit)) &&
      Number(defaultLimit) > 0
        ? Number(defaultLimit)
        : null,

    maxGapSeconds: 2,
    maxGpsAccuracyM: 15,

    // 기본 분석은 기존 코스 설정을 사용하지 않습니다.
    sectionSpeedLimits: {},
  }), [defaultLimit]);

  const analysis = useMemo(() => {
    if (!measurement) return null;

    return analyzeGlobalDriving(
      measurement,
      [], // 핵심: 활성 코스·구간과 무관하게 전체 기록 분석
      zones,
      settings,
    );
  }, [measurement, zones, settings]);

  const markers = [
    ...zones.map((zone) => ({
      id: `zone-${zone.id}`,
      lat: zone.lat,
      lng: zone.lng,
      title: zone.name,
      description: [
        `반경 ${zone.radiusM}m`,
        zone.speedLimitKph === null
          ? "제한속도 추가 설정 없음"
          : `제한속도 ${zone.speedLimitKph}km/h`,
        zone.note,
      ].join(" · "),
      color: "#2563eb",
    })),

    ...(analysis?.events ?? []).flatMap((event) =>
      event.position
        ? [{
            id: event.id,
            lat: event.position.lat,
            lng: event.position.lng,
            title: `${event.name} 후보`,
            description: event.description,
            color: "#dc2626",
          }]
        : [],
    ),

    ...(selectedPoint
      ? [{
          id: "draft-zone",
          lat: selectedPoint.lat,
          lng: selectedPoint.lng,
          title: "설정 중인 상세구역",
          description: "아래 양식에서 저장하세요.",
          color: "#0891b2",
        }]
      : []),
  ];

  async function uploadJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("현재는 10MB 이하 파일을 지원합니다.");
      }

      const raw: unknown = JSON.parse(await file.text());

      const imported = importMeasurements(raw, {
        participantCode: participantCode.trim() || "UNASSIGNED",
        assumeKoreaTime,
      });

      setSessions(imported);
      setSessionIndex(0);

      // 새 파일 업로드 후 경로에 맞춰 이동
      setFitRequest((previous) => previous + 1);

      setMessage(
        `${imported.length}개 기록을 불러왔습니다. 코스와 무관하게 전체 기록을 분석합니다.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "JSON을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  function resetForm() {
    setEditingId(null);
    setSelectedPoint(null);
    setZoneName("");
    setRadius("20");
    setZoneLimit("");
    setStopRequired(false);
    setStopThreshold("1");
    setStopSeconds("2");
    setNote("");
  }

  function saveZone() {
    const radiusM = Number(radius);
    const speedLimitKph =
      zoneLimit.trim() === "" ? null : Number(zoneLimit);

    const threshold = Number(stopThreshold);
    const minimumSeconds = Number(stopSeconds);

    if (
      !selectedPoint ||
      !zoneName.trim() ||
      !Number.isFinite(radiusM) ||
      radiusM <= 0 ||
      (
        speedLimitKph !== null &&
        (!Number.isFinite(speedLimitKph) || speedLimitKph <= 0)
      ) ||
      !Number.isFinite(threshold) ||
      threshold < 0 ||
      !Number.isFinite(minimumSeconds) ||
      minimumSeconds <= 0
    ) {
      setMessage("지도 위치, 이름, 반경 및 숫자 설정을 확인해주세요.");
      return;
    }

    const zone: DetailZone = {
      id: editingId ?? crypto.randomUUID(),
      name: zoneName.trim(),
      type: zoneType,

      ...selectedPoint,
      radiusM,
      speedLimitKph,

      stopRequired,
      stopSpeedThresholdKph: threshold,
      minimumStopSeconds: minimumSeconds,

      note: note.trim(),
    };

    setZones((previous) => [
      ...previous.filter((item) => item.id !== zone.id),
      zone,
    ]);

    resetForm();
    setMessage("상세구역을 저장했습니다. 전체 분석에 추가 기준이 적용됩니다.");
  }

  function editZone(zone: DetailZone) {
    setEditingId(zone.id);
    setZoneName(zone.name);
    setZoneType(zone.type);
    setRadius(String(zone.radiusM));
    setZoneLimit(
      zone.speedLimitKph === null ? "" : String(zone.speedLimitKph),
    );
    setStopRequired(zone.stopRequired);
    setStopThreshold(String(zone.stopSpeedThresholdKph));
    setStopSeconds(String(zone.minimumStopSeconds));
    setNote(zone.note);

    const point = { lat: zone.lat, lng: zone.lng };

    setSelectedPoint(point);
    setFocusPoint(point);
  }

  return (
    <main className="independent-analysis">
      <header className="page-header">
        <div>
          <p className="eyebrow">분석 엔진 GLOBAL-02</p>
          <h1>JSON 전체 기록 분석</h1>
          <p className="muted">
            활성 코스 없음 · 전체 샘플 분석 · 상세구역은 선택 사항
          </p>
        </div>
        <a href="/">기존 대시보드</a>
      </header>

      {message && (
        <div className="notice" role="status">{message}</div>
      )}

      <section className="card">
        <h2>1. 측정 JSON 가져오기</h2>

        <div className="caution-form-grid">
          <label>
            대상자 코드 — 선택
            <input
              value={participantCode}
              onChange={(event) => setParticipantCode(event.target.value)}
            />
          </label>

          <label>
            기본 제한속도(km/h) — 선택
            <input
              type="number"
              min="1"
              value={defaultLimit}
              onChange={(event) => setDefaultLimit(event.target.value)}
              placeholder="미입력 시 속도 제한 없는 위치는 과속 판정 보류"
            />
          </label>
        </div>

        <label className="risk-checkbox">
          <input
            type="checkbox"
            checked={assumeKoreaTime}
            onChange={(event) => setAssumeKoreaTime(event.target.checked)}
          />
          시간대 없는 시각을 한국 표준시로 해석
        </label>

        <label className="button primary file-label">
          JSON 파일 선택
          <input
            type="file"
            accept=".json,application/json"
            onChange={uploadJson}
          />
        </label>

        {sessions.length > 0 && (
          <div className="phone-session-select">
            <label htmlFor="record-select">분석할 기록</label>
            <select
              id="record-select"
              value={sessionIndex}
              onChange={(event) => {
                setSessionIndex(Number(event.target.value));
                setFitRequest((previous) => previous + 1);
              }}
            >
              {sessions.map((session, index) => (
                <option
                  key={session.measurement.sessionId}
                  value={index}
                >
                  {session.measurement.name} ·{" "}
                  {session.measurement.samples.length}개 샘플
                </option>
              ))}
            </select>
          </div>
        )}

        <p className="helper-text">
          제한속도를 몰라도 급가감속 검사는 실행됩니다.
          다만 위치만으로 실제 도로 제한속도를 자동 추정하지는 않습니다.
        </p>
      </section>

      <section className="card">
        <div className="card-heading">
          <div>
            <h2>2. 발생 위치와 상세구역</h2>
            <p className="muted">
              빨간색: 위험운전 후보 · 파란색: 상세구역.
              지도를 클릭하면 새 상세구역 위치를 선택합니다.
            </p>
          </div>

          <button
            className="button secondary"
            disabled={!measurement}
            onClick={() => setFitRequest((previous) => previous + 1)}
          >
            측정 경로 보기
          </button>
        </div>

        <CourseMap
          sections={[]}
          draft={[]}
          drawing={false}
          samples={measurement?.samples ?? []}
          fitRequest={fitRequest}
          focusPoint={focusPoint}
          onMapClick={setSelectedPoint}
          riskMarkers={markers}
        />

        <div className="caution-editor">
          <h3>{editingId ? "상세구역 수정" : "상세구역 추가"}</h3>

          <p className="muted">
            {selectedPoint
              ? `${selectedPoint.lat.toFixed(7)}, ${selectedPoint.lng.toFixed(7)}`
              : "지도에서 위치를 클릭하세요."}
          </p>

          <div className="caution-form-grid">
            <label>
              종류
              <select
                value={zoneType}
                onChange={(event) =>
                  setZoneType(event.target.value as DetailZone["type"])
                }
              >
                {zoneTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              이름
              <input
                value={zoneName}
                onChange={(event) => setZoneName(event.target.value)}
                placeholder="예: 남문 앞 어린이보호구역"
              />
            </label>

            <label>
              적용 반경(m)
              <input
                type="number"
                min="1"
                value={radius}
                onChange={(event) => setRadius(event.target.value)}
              />
            </label>

            <label>
              이 구역 제한속도(km/h)
              <input
                type="number"
                min="1"
                value={zoneLimit}
                onChange={(event) => setZoneLimit(event.target.value)}
                placeholder="선택"
              />
            </label>

            <label>
              정지 관측 속도 이하(km/h)
              <input
                type="number"
                min="0"
                step="0.1"
                value={stopThreshold}
                onChange={(event) => setStopThreshold(event.target.value)}
              />
            </label>

            <label>
              정지 관측 유지시간(초)
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={stopSeconds}
                onChange={(event) => setStopSeconds(event.target.value)}
              />
            </label>
          </div>

          <label className="risk-checkbox">
            <input
              type="checkbox"
              checked={stopRequired}
              onChange={(event) => setStopRequired(event.target.checked)}
            />
            이 구역에서 정지 관측 수행
          </label>

          <label className="caution-note-label">
            주의사항
            <textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="예: 정류장 접근 전 감속 및 보행자 확인"
            />
          </label>

          <div className="map-toolbar">
            <button className="button primary" onClick={saveZone}>
              {editingId ? "수정 저장" : "상세구역 저장"}
            </button>
            <button className="button secondary" onClick={resetForm}>
              입력 취소
            </button>
          </div>

          <p className="helper-text">
            정지 관측 속도와 유지시간은 교육용 설정입니다.
            낮은 GPS 차속이 관측됐다는 사실만으로 완전 정지나 정지선 준수를
            확정하지 않습니다.
          </p>
        </div>

        <div className="caution-list">
          {zones.map((zone) => (
            <article className="saved-section" key={zone.id}>
              <strong>{zone.name}</strong>
              <p>
                {zoneTypes.find((type) => type.value === zone.type)?.label}
                {" · "}반경 {zone.radiusM}m
                {" · "}제한속도 {zone.speedLimitKph ?? "미설정"}
              </p>
              <p>{zone.note || "주의사항 미입력"}</p>

              <div className="map-toolbar">
                <button
                  className="text-button"
                  onClick={() => editZone(zone)}
                >
                  수정·위치 보기
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setZones((previous) =>
                      previous.filter((item) => item.id !== zone.id),
                    );
                    if (editingId === zone.id) resetForm();
                  }}
                >
                  삭제
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-heading">
          <div>
            <h2>3. 전체 기록 분석 결과</h2>
            <p className="muted">
              분석 입력 {measurement?.samples.length ?? 0}개 ·
              활성 코스 필터 미사용
            </p>
          </div>

          <button
            className="button secondary"
            disabled={!measurement || !analysis}
            onClick={() => downloadJson("global-analysis.json", {
              analysisVersion: "GLOBAL-02",
              sessionId: measurement?.sessionId,
              settings,
              zones,
              analysis,
            })}
          >
            결과 다운로드
          </button>
        </div>

        {!measurement ? (
          <p>JSON을 업로드하면 자동으로 분석합니다.</p>
        ) : (
          <>
            <div className="stats-grid">
              <div className="stat-card">
                <p>전체 분석 샘플</p>
                <strong>{measurement.samples.length}개</strong>
              </div>
              <div className="stat-card">
                <p>위험운전 후보</p>
                <strong>{analysis?.events.length ?? 0}건</strong>
              </div>
              <div className="stat-card">
                <p>상세구역</p>
                <strong>{zones.length}개</strong>
              </div>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>유형</th>
                    <th>검출 시작 / 종료(KST)</th>
                    <th>최대 기록값</th>
                    <th>관련 상세구역</th>
                    <th>발생 위치</th>
                  </tr>
                </thead>
                <tbody>
                  {(analysis?.events ?? []).map((event) => (
                    <tr key={event.id}>
                      <td>{event.name} 후보</td>
                      <td>
                        {formatTime(event.startedAt)}<br />
                        {formatTime(event.endedAt)}
                      </td>
                      <td>{event.peakValue} {event.unit}</td>
                      <td>
                        {event.relatedPlaces.join(", ") || "일반 주행 구간"}
                      </td>
                      <td>
                        {event.position ? (
                          <button
                            className="text-button"
                            onClick={() =>
                              setFocusPoint({
                                lat: event.position!.lat,
                                lng: event.position!.lng,
                              })
                            }
                          >
                            지도 보기
                          </button>
                        ) : "위치 확인 불가"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {analysis?.events.length === 0 && (
              <p className="helper-text">
                검사 가능한 범위에서 후보가 검출되지 않았습니다.
                모든 위험운전 항목이 정상이라는 뜻은 아닙니다.
              </p>
            )}

            <h3>상세구역 정지 관측</h3>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>구역</th>
                    <th>첫 관측 / 마지막 관측(KST)</th>
                    <th>결과</th>
                  </tr>
                </thead>
                <tbody>
                  {(analysis?.stopObservations ?? []).map((item) => (
                    <tr key={item.id}>
                      <td>{item.zoneName}</td>
                      <td>
                        {formatTime(item.startedAt)}<br />
                        {formatTime(item.endedAt)}
                      </td>
                      <td>{item.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="analysis-notes">
              <h3>데이터 및 분석 제한</h3>
              <ul>
                {[
                  ...(selectedSession?.warnings ?? []),
                  ...(analysis?.notes ?? []),
                ].map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
          </>
        )}
      </section>
    </main>
  );
}