"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Download } from "lucide-react";

import {
  downloadJson,
  hasGps,
  routeLengthM,
  type Coordinate,
} from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";
import { useAssessmentWorkspace } from "@/components/AssessmentWorkspaceProvider";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도를 불러오는 중입니다.</div>,
});

const ZONE_TYPES: { value: DetailZone["type"]; label: string }[] = [
  { value: "bus-stop", label: "버스정류장" },
  { value: "stop-line", label: "정지선 접근구역" },
  { value: "school-zone", label: "어린이보호구역" },
  { value: "construction", label: "공사구간" },
  { value: "roundabout", label: "회전교차로" },
  { value: "other", label: "기타" },
];

type EditorMode = "course" | "zone";

export default function UnifiedCourseZoneEditor({
  onNotice,
}: {
  onNotice?: (msg: string) => void;
}) {
  const { sections, setSections, zones, setZones, activeMeasurement } =
    useAssessmentWorkspace();

  const [mode, setMode] = useState<EditorMode>("course");
  const [localNotice, setLocalNotice] = useState("");
  const [fitRequest, setFitRequest] = useState(0);
  const [focusPoint, setFocusPoint] = useState<Coordinate | null>(null);

  // 코스 구간(선) 편집 상태
  const [drawingCourse, setDrawingCourse] = useState(false);
  const [draft, setDraft] = useState<Coordinate[]>([]);
  const [sectionName, setSectionName] = useState("");
  const [widthM, setWidthM] = useState("18");
  const [speedReference, setSpeedReference] = useState("30");

  // 주의시설(원형 구역 / 직선 구간) 편집 상태
  const [zoneShape, setZoneShape] = useState<"circle" | "line">("circle");
  const [zoneDraftPoints, setZoneDraftPoints] = useState<Coordinate[]>([]);
  const [selectedPoint, setSelectedPoint] = useState<Coordinate | null>(null);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneName, setZoneName] = useState("");
  const [zoneType, setZoneType] = useState<DetailZone["type"]>("bus-stop");
  const [radius, setRadius] = useState("20");
  const [zoneLimit, setZoneLimit] = useState("");
  const [stopRequired, setStopRequired] = useState(false);
  const [stopThreshold, setStopThreshold] = useState("1");
  const [stopSeconds, setStopSeconds] = useState("2");
  const [note, setNote] = useState("");

  function notify(msg: string) {
    setLocalNotice(msg);
    onNotice?.(msg);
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
      notify("구간 이름, 유효한 폭·속도 참고값, 길이 1m 이상의 선을 그려주세요.");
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
    setDrawingCourse(false);
    setSectionName("");
    notify("코스 구간을 저장했습니다.");
  }

  function resetZoneForm() {
    setEditingZoneId(null);
    setZoneName("");
    setZoneType("bus-stop");
    setZoneShape("circle");
    setZoneDraftPoints([]);
    setRadius("20");
    setZoneLimit("");
    setStopRequired(false);
    setStopThreshold("1");
    setStopSeconds("2");
    setNote("");
    setSelectedPoint(null);
  }

  function saveZone() {
    const r = Number(radius);
    const lim = zoneLimit.trim() === "" ? null : Number(zoneLimit);
    const thr = Number(stopThreshold);
    const sec = Number(stopSeconds);

    if (!zoneName.trim()) {
      notify("주의시설 이름을 입력해주세요.");
      return;
    }

    if (zoneShape === "circle" && !selectedPoint) {
      notify("지도에서 주의시설 중심 위치를 클릭해주세요.");
      return;
    }

    if (
      zoneShape === "line" &&
      (zoneDraftPoints.length < 2 || routeLengthM(zoneDraftPoints) < 1)
    ) {
      notify("지도에서 직선 구간의 시작점과 끝점(2개 이상, 길이 1m 이상)을 클릭해주세요.");
      return;
    }

    if (!Number.isFinite(r) || r <= 0) {
      notify("허용 반경(m)은 0보다 큰 숫자여야 합니다.");
      return;
    }
    if (lim !== null && (!Number.isFinite(lim) || lim <= 0)) {
      notify("제한속도를 확인해주세요.");
      return;
    }

    const anchorPoint =
      zoneShape === "line" ? zoneDraftPoints[0] : selectedPoint!;

    const nextZone: DetailZone = {
      id: editingZoneId ?? crypto.randomUUID(),
      name: zoneName.trim(),
      type: zoneType,
      shape: zoneShape,
      points: zoneShape === "line" ? [...zoneDraftPoints] : undefined,
      lat: anchorPoint.lat,
      lng: anchorPoint.lng,
      radiusM: r,
      speedLimitKph: lim,
      stopRequired,
      stopSpeedThresholdKph: Number.isFinite(thr) && thr >= 0 ? thr : 1,
      minimumStopSeconds: Number.isFinite(sec) && sec > 0 ? sec : 2,
      note: note.trim(),
    };

    setZones((prev) =>
      editingZoneId
        ? prev.map((item) => (item.id === editingZoneId ? nextZone : item))
        : [...prev, nextZone],
    );

    notify(
      editingZoneId
        ? "주의시설을 수정했습니다."
        : zoneShape === "line"
          ? "직선 주의시설 구간을 추가했습니다."
          : "원형 주의시설을 추가했습니다.",
    );
    resetZoneForm();
  }

  function startEditZone(zone: DetailZone) {
    setMode("zone");
    setDrawingCourse(false);
    setEditingZoneId(zone.id);
    setZoneName(zone.name);
    setZoneType(zone.type);
    const shape = zone.shape === "line" && zone.points?.length ? "line" : "circle";
    setZoneShape(shape);
    setZoneDraftPoints(shape === "line" && zone.points ? [...zone.points] : []);
    setSelectedPoint({ lat: zone.lat, lng: zone.lng });
    setFocusPoint({ lat: zone.lat, lng: zone.lng });
    setRadius(String(zone.radiusM));
    setZoneLimit(zone.speedLimitKph === null ? "" : String(zone.speedLimitKph));
    setStopRequired(zone.stopRequired);
    setStopThreshold(String(zone.stopSpeedThresholdKph));
    setStopSeconds(String(zone.minimumStopSeconds));
    setNote(zone.note);
  }

  const parsedRadius = Number(radius);
  const safeRadius = Number.isFinite(parsedRadius) && parsedRadius > 0 ? parsedRadius : 20;
  const draftZone =
    mode === "zone"
      ? zoneShape === "line"
        ? zoneDraftPoints.length > 0
          ? {
              shape: "line" as const,
              radiusM: safeRadius,
              points: zoneDraftPoints,
            }
          : null
        : selectedPoint
          ? {
              shape: "circle" as const,
              lat: selectedPoint.lat,
              lng: selectedPoint.lng,
              radiusM: safeRadius,
            }
          : null
      : null;

  return (
    <div className="map-editor-grid">
      <section className="card map-editor">
        <div className="data-tabs" style={{ marginTop: 0, marginBottom: 14 }}>
          <button
            type="button"
            className={mode === "course" ? "selected" : ""}
            onClick={() => {
              setMode("course");
              setDrawingCourse(true);
            }}
          >
            1. 코스 구간 그리기 (선 · {sections.length}개)
          </button>
          <button
            type="button"
            className={mode === "zone" ? "selected" : ""}
            onClick={() => {
              setMode("zone");
              setDrawingCourse(false);
            }}
          >
            2. 주의시설 추가 (원형·직선 · {zones.length}개)
          </button>
        </div>

        <div className="map-toolbar">
          {mode === "course" ? (
            <>
              <button
                type="button"
                className={`button ${drawingCourse ? "primary" : "secondary"}`}
                onClick={() => setDrawingCourse((prev) => !prev)}
              >
                {drawingCourse ? "그리기 종료" : "코스 선 그리기"}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!draft.length}
                onClick={() => setDraft((prev) => prev.slice(0, -1))}
              >
                마지막 점 취소
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!draft.length}
                onClick={() => setDraft([])}
              >
                초안 지우기
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`button ${zoneShape === "circle" ? "primary" : "secondary"}`}
                onClick={() => {
                  setZoneShape("circle");
                  setZoneDraftPoints([]);
                }}
              >
                원형 구역
              </button>
              <button
                type="button"
                className={`button ${zoneShape === "line" ? "primary" : "secondary"}`}
                onClick={() => {
                  setZoneShape("line");
                  setSelectedPoint(null);
                }}
              >
                직선 구간 그리기
              </button>
              {zoneShape === "line" && (
                <>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!zoneDraftPoints.length}
                    onClick={() =>
                      setZoneDraftPoints((prev) => prev.slice(0, -1))
                    }
                  >
                    마지막 점 취소
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!zoneDraftPoints.length}
                    onClick={() => setZoneDraftPoints([])}
                  >
                    선 지우기
                  </button>
                </>
              )}
              <button
                type="button"
                className="button secondary"
                onClick={resetZoneForm}
              >
                입력 초기화
              </button>
            </>
          )}

          <button
            type="button"
            className="button secondary"
            disabled={!activeMeasurement?.samples.some(hasGps)}
            onClick={() => setFitRequest((prev) => prev + 1)}
          >
            업로드 GPS 경로 맞추기
          </button>
        </div>

        <div className="info-panel">
          <strong>
            {mode === "course"
              ? drawingCourse
                ? "지도를 클릭해 코스 기준선을 이어서 그리세요."
                : "코스 선 그리기 버튼을 눌러 구간을 추가하세요."
              : zoneShape === "line"
                ? "지도를 클릭해 직선 주의시설 구간(시작점 → 끝점)을 그리세요."
                : "지도를 클릭해 주의시설(정류장·정지선·보호구역 등) 중심 좌표를 찍으세요."}
          </strong>
          <p>
            {localNotice ||
              (mode === "zone" && zoneShape === "line"
                ? `찍은 점 ${zoneDraftPoints.length}개 · 길이 약 ${Math.round(routeLengthM(zoneDraftPoints))}m`
                : selectedPoint
                  ? `선택 좌표: 위도 ${selectedPoint.lat.toFixed(6)} · 경도 ${selectedPoint.lng.toFixed(6)}`
                  : "저장된 코스와 주의시설이 함께 지도에 표시됩니다.")}
          </p>
        </div>

        <CourseMap
          sections={sections}
          zones={zones}
          draftZone={draftZone}
          draft={draft}
          drawing={mode === "zone" || drawingCourse}
          samples={activeMeasurement?.samples ?? []}
          fitRequest={fitRequest}
          focusPoint={focusPoint}
          onMapClick={(point) => {
            setSelectedPoint(point);
            if (mode === "course" && drawingCourse) {
              setDraft((prev) => [...prev, point]);
            } else if (mode === "zone" && zoneShape === "line") {
              setZoneDraftPoints((prev) => [...prev, point]);
            }
          }}
        />

        <p className="helper-text">
          보라색 선: 코스 구간 · 청록색 점선: 작성 중 · 파란 원/선: 주의시설 · 주황 원/점선: 정지 확인 구역 · 주황 실선: 업로드 GPS 경로
        </p>
      </section>

      <aside className="card section-settings">
        {mode === "course" ? (
          <>
            <h2>코스 구간 설정</h2>
            <label>
              구간 이름
              <input
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                placeholder="예: 직선 제동 구간"
              />
            </label>
            <label>
              적용 전체 폭(m)
              <input
                type="number"
                min="1"
                value={widthM}
                onChange={(e) => setWidthM(e.target.value)}
              />
            </label>
            <label>
              속도 참고값(km/h)
              <input
                type="number"
                min="1"
                value={speedReference}
                onChange={(e) => setSpeedReference(e.target.value)}
              />
            </label>
            <p className="helper-text">
              기준점 {draft.length}개 · 길이 약 {Math.round(routeLengthM(draft))}m
            </p>
            <button type="button" className="button primary" onClick={saveSection}>
              새 코스 구간 저장
            </button>
          </>
        ) : (
          <>
            <h2>{editingZoneId ? "주의시설 수정" : "주의시설 추가"}</h2>
            <label>
              시설 이름
              <input
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="예: 정문 버스정류장"
              />
            </label>
            <label>
              시설 유형
              <select
                value={zoneType}
                onChange={(e) => setZoneType(e.target.value as DetailZone["type"])}
              >
                {ZONE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              표시 형태
              <select
                value={zoneShape}
                onChange={(e) => {
                  const next = e.target.value as "circle" | "line";
                  setZoneShape(next);
                  if (next === "circle") {
                    setZoneDraftPoints([]);
                  } else {
                    setSelectedPoint(null);
                  }
                }}
              >
                <option value="circle">원형 구역 (중심점 + 반경)</option>
                <option value="line">직선 구간 (선 그리기 + 폭)</option>
              </select>
            </label>
            <label>
              {zoneShape === "line" ? "선 주변 허용 반경(m)" : "적용 반경(m)"}
              <input
                type="number"
                min="1"
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
              />
            </label>
            {zoneShape === "line" && (
              <p className="helper-text" style={{ marginTop: -4 }}>
                기준점 {zoneDraftPoints.length}개 · 길이 약{" "}
                {Math.round(routeLengthM(zoneDraftPoints))}m (전체 적용 폭 약{" "}
                {Math.round(safeRadius * 2)}m)
              </p>
            )}
            <label>
              제한속도(km/h · 선택)
              <input
                type="number"
                min="1"
                value={zoneLimit}
                onChange={(e) => setZoneLimit(e.target.value)}
                placeholder="비우면 기본값 적용"
              />
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={stopRequired}
                onChange={(e) => setStopRequired(e.target.checked)}
              />
              정지 확인 필요 구역
            </label>
            {stopRequired && (
              <>
                <label>
                  정지 판정 속도 이하(km/h)
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={stopThreshold}
                    onChange={(e) => setStopThreshold(e.target.value)}
                  />
                </label>
                <label>
                  최소 정지 유지 시간(초)
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={stopSeconds}
                    onChange={(e) => setStopSeconds(e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              안내 메모 (리포트 반영)
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="예: 진입 전 서행 및 우측 보행자 확인"
              />
            </label>
            <button type="button" className="button primary" onClick={saveZone}>
              {editingZoneId ? "주의시설 수정 저장" : "주의시설 저장"}
            </button>
          </>
        )}

        <hr />

        <h3>저장된 코스 ({sections.length})</h3>
        {sections.length === 0 && <p className="muted">등록된 코스가 없습니다.</p>}
        {sections.map((section) => (
          <div className="saved-section" key={section.id}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={section.enabled}
                onChange={() =>
                  setSections((prev) =>
                    prev.map((item) =>
                      item.id === section.id ? { ...item, enabled: !item.enabled } : item,
                    ),
                  )
                }
              />
              <strong>{section.name}</strong>
            </label>
            <p>
              폭 {section.widthM}m · {Math.round(routeLengthM(section.points))}m · 참고{" "}
              {section.speedReferenceKph}km/h
            </p>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setSections((prev) => prev.filter((item) => item.id !== section.id))
              }
            >
              삭제
            </button>
          </div>
        ))}

        <h3>저장된 주의시설 ({zones.length})</h3>
        {zones.length === 0 && <p className="muted">등록된 주의시설이 없습니다.</p>}
        {zones.map((zone) => {
          const typeLabel = ZONE_TYPES.find((t) => t.value === zone.type)?.label ?? zone.type;
          return (
            <div className="saved-section" key={zone.id}>
              <strong>{zone.name}</strong>
              <p>
                {typeLabel} ·{" "}
                {zone.shape === "line" && zone.points && zone.points.length >= 2
                  ? `직선 약 ${Math.round(routeLengthM(zone.points))}m (허용 반경 ${zone.radiusM}m)`
                  : `원형 반경 ${zone.radiusM}m`}
                {zone.speedLimitKph !== null ? ` · 제한 ${zone.speedLimitKph}km/h` : ""}
                {zone.stopRequired ? " · 정지확인" : ""}
              </p>
              <div className="map-toolbar" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => startEditZone(zone)}
                >
                  수정
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setZones((prev) => prev.filter((item) => item.id !== zone.id))
                  }
                >
                  삭제
                </button>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className="button secondary"
          disabled={!sections.length && !zones.length}
          onClick={() =>
            downloadJson("dear-driver-courses-and-zones.json", {
              schemaVersion: "1.0",
              sections,
              zones,
            })
          }
        >
          <Download size={16} /> 코스·주의시설 통합 백업
        </button>
      </aside>
    </div>
  );
}
