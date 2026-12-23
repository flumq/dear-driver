"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import GlobalDrivingPanel from "@/components/GlobalDrivingPanel";
import type { DetailZone } from "@/lib/global-risk-analysis";

import {
  downloadJson,
  type Coordinate,
  type CourseSection,
  type Measurement,
} from "@/lib/driving";

import {
  CAUTION_TYPES,
  cautionTypeLabel,
  isCourseCaution,
  type CautionType,
  type CourseCaution,
} from "@/lib/course-cautions";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도 로딩 중</div>,
});

type Props = {
  measurement: Measurement | null;
  sections: CourseSection[];
  onSelectMeasurement: (measurement: Measurement) => void;
};

const STORAGE_KEY = "dear-driver-review-v1";

export default function DrivingReviewPanel({
  measurement,
  sections,
  onSelectMeasurement,
}: Props) {
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");

  const [cautions, setCautions] = useState<CourseCaution[]>([]);

  const [selectedPoint, setSelectedPoint] = useState<Coordinate | null>(null);
  const [cautionPoints, setCautionPoints] = useState<Coordinate[]>([]);
  const [focusPoint, setFocusPoint] = useState<Coordinate | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

  const [sectionId, setSectionId] = useState("");
  const [type, setType] = useState<CautionType>("roundabout");
  const [name, setName] = useState("");
  const [radiusM, setRadiusM] = useState("20");
  const [advisorySpeed, setAdvisorySpeed] = useState("");
  const [zoneSpeedLimit, setZoneSpeedLimit] = useState("");
  const [stopRequired, setStopRequired] = useState(false);
  const [minimumStopSeconds, setMinimumStopSeconds] = useState("2");
  const [note, setNote] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);

      if (saved) {
        const parsed = JSON.parse(saved);

        if (parsed && typeof parsed === "object" && Array.isArray(parsed.cautions)) {
          setCautions(parsed.cautions.filter(isCourseCaution));
        }
      }
    } catch {
      setMessage("저장된 설정을 읽지 못했습니다.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ cautions }));
    } catch {
      setMessage("브라우저 저장에 실패했습니다. JSON 백업을 이용해주세요.");
    }
  }, [cautions, ready]);

  const detailZones: DetailZone[] = useMemo(
    () =>
      cautions.map((caution) => ({
        id: caution.id,
        name: caution.name,
        type: caution.type,
        lat: caution.lat,
        lng: caution.lng,
        radiusM: caution.radiusM,
        speedLimitKph: caution.speedLimitKph ?? null,
        stopRequired: caution.stopRequired ?? false,
        stopSpeedThresholdKph: caution.stopSpeedThresholdKph ?? 1,
        minimumStopSeconds: caution.minimumStopSeconds ?? 2,
        note: caution.note,
      })),
    [cautions],
  );

  const markers = [
    ...cautions.map((caution) => ({
      id: `caution-${caution.id}`,
      lat: caution.lat,
      lng: caution.lng,
      title: `${cautionTypeLabel(caution.type)} · ${caution.name}`,
      description: caution.note || "등록된 주의사항 없음",
      color: "#2563eb",
    })),

    ...(selectedPoint
      ? [
          {
            id: "selected-point",
            lat: selectedPoint.lat,
            lng: selectedPoint.lng,
            title: "주의시설 지정 위치",
            description: "시작점과 끝점을 클릭하면 구간으로 등록됩니다.",
            color: "#0891b2",
          },
        ]
      : []),
  ];

  const riskSegments = cautions
    .filter((caution) => caution.points && caution.points.length >= 2)
    .map((caution) => ({
      id: `segment-${caution.id}`,
      points: caution.points!,
      title: `${cautionTypeLabel(caution.type)} · ${caution.name}`,
      description: caution.note || "등록된 주의사항 없음",
      color: "#2563eb",
    }));

  function resetEditor() {
    setEditingId(null);
    setSelectedPoint(null);
    setCautionPoints([]);
    setName("");
    setNote("");
    setRadiusM("20");
    setAdvisorySpeed("");
    setZoneSpeedLimit("");
    setStopRequired(false);
    setMinimumStopSeconds("2");
  }

  function saveCaution() {
    const enteredLimit =
      zoneSpeedLimit.trim() === "" ? null : Number(zoneSpeedLimit);
    const enteredStopSeconds = Number(minimumStopSeconds);

    if (
      (enteredLimit !== null &&
        (!Number.isFinite(enteredLimit) || enteredLimit <= 0)) ||
      !Number.isFinite(enteredStopSeconds) ||
      enteredStopSeconds <= 0
    ) {
      setMessage("제한속도와 정지 유지시간을 확인해주세요.");
      return;
    }

    const radius = Number(radiusM);
    const speed =
      advisorySpeed.trim() === "" ? null : Number(advisorySpeed);

    if (
      !sections.some((section) => section.id === sectionId) ||
      cautionPoints.length !== 2 ||
      !name.trim() ||
      !Number.isFinite(radius) ||
      radius <= 0 ||
      (speed !== null && (!Number.isFinite(speed) || speed <= 0))
    ) {
      setMessage("구간·지도 위치·시설명·유효한 반경을 입력해주세요.");
      return;
    }

    const caution: CourseCaution = {
      id: editingId ?? crypto.randomUUID(),
      sectionId,
      type,
      name: name.trim(),
      lat: (cautionPoints[0].lat + cautionPoints[1].lat) / 2,
      lng: (cautionPoints[0].lng + cautionPoints[1].lng) / 2,
      points: [...cautionPoints],
      radiusM: radius,
      advisorySpeedKph: speed,
      note: note.trim(),
      speedLimitKph: enteredLimit,
      stopRequired,
      // 교육용 저속 관측값입니다. 완전 정지와 동일하지 않습니다.
      stopSpeedThresholdKph: 1,
      minimumStopSeconds: enteredStopSeconds,
    };

    setCautions((previous) => [
      ...previous.filter((item) => item.id !== caution.id),
      caution,
    ]);

    resetEditor();
    setMessage("주의시설을 저장했습니다.");
  }

  function editCaution(caution: CourseCaution) {
    setEditingId(caution.id);
    setSectionId(caution.sectionId);
    setType(caution.type);
    setName(caution.name);
    setRadiusM(String(caution.radiusM));
    setZoneSpeedLimit(
      caution.speedLimitKph == null ? "" : String(caution.speedLimitKph),
    );
    setStopRequired(caution.stopRequired ?? false);
    setMinimumStopSeconds(String(caution.minimumStopSeconds ?? 2));
    setAdvisorySpeed(
      caution.advisorySpeedKph === null
        ? ""
        : String(caution.advisorySpeedKph),
    );
    setNote(caution.note);

    const point = { lat: caution.lat, lng: caution.lng };
    const points = caution.points?.length === 2
      ? [...caution.points]
      : [point];

    setCautionPoints(points);
    setSelectedPoint(points[points.length - 1]);
    setFocusPoint(point);
  }

  if (!ready) {
    return <section className="card">설정을 불러오는 중입니다.</section>;
  }

  return (
    <div className="driving-review">
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>위험운전 분석과 코스 주의사항</h2>
            <p className="muted">파란 점: 주의시설</p>
          </div>

          <button
            className="button secondary"
            onClick={() =>
              downloadJson("driving-review.json", {
                analysisVersion: "prototype-0.3",
                exportedAt: new Date().toISOString(),
                sessionId: measurement?.sessionId ?? null,
                participantCode: measurement?.participantCode ?? null,
                sections,
                cautions,
                detailZones,
              })
            }
          >
            설정 JSON 백업
          </button>
        </div>

        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}

        <div className="map-toolbar">
          <button
            className="button secondary"
            disabled={!measurement}
            onClick={() => setFitRequest((previous) => previous + 1)}
          >
            측정 경로 보기
          </button>

          <span className="muted">
            주의시설을 추가하거나 위치를 바꾸려면 지도를 클릭하세요.
          </span>
        </div>

        <CourseMap
          sections={sections}
          draft={[]}
          drawing={false}
          samples={measurement?.samples ?? []}
          fitRequest={fitRequest}
          focusPoint={focusPoint}
          onMapClick={(point) => {
            setSelectedPoint(point);
            setCautionPoints((previous) =>
              previous.length >= 2 ? [point] : [...previous, point],
            );
          }}
          riskMarkers={markers}
          riskSegments={riskSegments}
        />

        <div className="caution-editor">
          <h3>{editingId ? "주의시설 수정" : "주의시설 추가"}</h3>

          <p className="muted">
            {cautionPoints.length === 0
              ? "지도에서 시작점과 끝점을 차례로 선택해주세요."
              : `${cautionPoints.length}/2 지점 선택됨 · 시작점과 끝점을 지도에서 클릭하세요.`}
          </p>

          <div className="caution-form-grid">
            <label>
              연결 구간
              <select
                value={sectionId}
                onChange={(event) => setSectionId(event.target.value)}
              >
                <option value="">구간 선택</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              시설 종류
              <select
                value={type}
                onChange={(event) => setType(event.target.value as CautionType)}
              >
                {CAUTION_TYPES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              시설명
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="예: 1번 정류장"
              />
            </label>

            <label>
              주의 반경(m)
              <input
                type="number"
                min="1"
                value={radiusM}
                onChange={(event) => setRadiusM(event.target.value)}
              />
            </label>

            <label>
              교육용 권장속도(km/h)
              <input
                type="number"
                min="1"
                value={advisorySpeed}
                onChange={(event) => setAdvisorySpeed(event.target.value)}
                placeholder="선택 사항"
              />
            </label>

            <label>
              이 영역의 제한속도(km/h)
              <input
                type="number"
                min="1"
                value={zoneSpeedLimit}
                onChange={(event) => setZoneSpeedLimit(event.target.value)}
                placeholder="선택 사항"
              />
            </label>

            <label>
              정지 관측 최소 유지시간(초)
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={minimumStopSeconds}
                onChange={(event) => setMinimumStopSeconds(event.target.value)}
              />
            </label>
          </div>

          <label className="caution-note-label">
            주의사항
            <textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="예: 진입 전 감속, 회전 차량과 보행자 확인"
            />
          </label>

          <label className="risk-checkbox">
            <input
              type="checkbox"
              checked={stopRequired}
              onChange={(event) => setStopRequired(event.target.checked)}
            />
            이 구역에서 정지 여부 관측
          </label>

          <div className="map-toolbar">
            <button className="button primary" onClick={saveCaution}>
              {editingId ? "수정 저장" : "주의시설 저장"}
            </button>

            <button className="button secondary" onClick={resetEditor}>
              입력 초기화
            </button>
          </div>
        </div>

        <h3>등록된 주의시설</h3>

        <div className="caution-list">
          {cautions.map((caution) => (
            <article className="saved-section" key={caution.id}>
              <strong>
                {cautionTypeLabel(caution.type)} · {caution.name}
              </strong>

              <p>
                {sections.find((section) => section.id === caution.sectionId)
                  ?.name ?? "연결 구간 없음"}
                {" · "}반경 {caution.radiusM}m
              </p>

              <p>{caution.note || "주의사항 미입력"}</p>

              <div className="map-toolbar">
                <button
                  className="text-button"
                  onClick={() => editCaution(caution)}
                >
                  수정·지도 보기
                </button>

                <button
                  className="text-button"
                  onClick={() =>
                    setCautions((previous) =>
                      previous.filter((item) => item.id !== caution.id),
                    )
                  }
                >
                  삭제
                </button>
              </div>
            </article>
          ))}
        </div>

        <GlobalDrivingPanel
          measurement={measurement}
          sections={sections}
          zones={detailZones}
        />
      </section>
    </div>
  );
}