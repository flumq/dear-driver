"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

import {
  downloadJson,
  type Coordinate,
  type CourseSection,
  type Measurement,
} from "@/lib/driving";

import {
  analyzeGlobalDriving,
  type DetailZone,
} from "@/lib/global-risk-analysis";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도 로딩 중</div>,
});

type Props = {
  measurement: Measurement | null;
  sections: CourseSection[];
  zones: DetailZone[];
};

export default function GlobalDrivingPanel({
  measurement,
  sections,
  zones,
}: Props) {
  const [defaultLimit, setDefaultLimit] = useState("");
  const [focusPoint, setFocusPoint] = useState<Coordinate | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

  const settings = useMemo(
    () => ({
      defaultSpeedLimitKph:
        defaultLimit !== "" &&
        Number.isFinite(Number(defaultLimit)) &&
        Number(defaultLimit) > 0
          ? Number(defaultLimit)
          : null,

      maxGapSeconds: 2,
      maxGpsAccuracyM: 15,

      // 기존 교육용 참고속도를 제한속도로 자동 변환하지 않습니다.
      sectionSpeedLimits: {} as Record<string, number | null>,
    }),
    [defaultLimit],
  );

  const result = useMemo(
    () =>
      measurement
        ? analyzeGlobalDriving(
            measurement,
            sections,
            zones,
            settings,
          )
        : null,
    [measurement, sections, zones, settings],
  );

  const markers = (result?.events ?? []).flatMap((event) =>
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
  );

  return (
    <section className="card">
      <div className="card-heading">
        <div>
          <h2>전체 기록 위험운전 분석</h2>
          <p className="muted">
            코스 설정 없이 분석합니다. 상세구역이 있으면 추가 기준을 적용합니다.
          </p>
        </div>

        <button
          className="button secondary"
          disabled={!result || !measurement}
          onClick={() => {
            if (!result || !measurement) return;

            downloadJson(
              `${measurement.sessionId}-global-analysis.json`,
              {
                analysisVersion: "prototype-global-0.1",
                sessionId: measurement.sessionId,
                metadata: measurement.metadata,
                settings,
                zones,
                result,
              },
            );
          }}
        >
          분석 JSON 다운로드
        </button>
      </div>

      <label className="phone-field">
        기본 제한속도(km/h) — 선택
        <input
          type="number"
          min="1"
          value={defaultLimit}
          onChange={(event) => setDefaultLimit(event.target.value)}
          placeholder="미입력 시 제한속도 없는 위치의 과속 검사는 보류"
        />
      </label>

      <p className="helper-text">
        기본 제한속도는 별도 설정이 없는 모든 위치에 적용됩니다.
        실제 도로 제한속도가 달라지는 기록에는 상세구역을 설정하거나
        도로 제한속도 데이터 연동이 필요합니다.
      </p>

      {!measurement ? (
        <div className="empty-state">
          <strong>측정 JSON을 먼저 업로드해주세요.</strong>
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <p>전체 샘플</p>
              <strong>{measurement.samples.length}개</strong>
            </div>

            <div className="stat-card">
              <p>위험운전 후보</p>
              <strong>{result?.events.length ?? 0}건</strong>
            </div>

            <div className="stat-card">
              <p>상세 설정 구역</p>
              <strong>{zones.length}개</strong>
            </div>
          </div>

          <button
            className="button secondary"
            onClick={() => setFitRequest((value) => value + 1)}
          >
            측정 경로 보기
          </button>

          <div style={{ marginTop: 16 }}>
            <CourseMap
              sections={sections}
              draft={[]}
              drawing={false}
              samples={measurement.samples}
              fitRequest={fitRequest}
              focusPoint={focusPoint}
              onMapClick={() => {}}
              riskMarkers={markers}
            />
          </div>

          <div className="table-wrapper" style={{ marginTop: 24 }}>
            <table>
              <thead>
                <tr>
                  <th>유형</th>
                  <th>검출 시작</th>
                  <th>최대 기록값</th>
                  <th>관련 구간·시설</th>
                  <th>위치</th>
                </tr>
              </thead>

              <tbody>
                {(result?.events ?? []).map((event) => (
                  <tr key={event.id}>
                    <td>{event.name} 후보</td>
                    <td>{event.startedAt}</td>
                    <td>
                      {event.peakValue} {event.unit}
                    </td>
                    <td>
                      {event.relatedPlaces.join(", ") || "추가 구간 정보 없음"}
                    </td>
                    <td>
                      {event.position ? (
                        <button
                          className="text-button"
                          onClick={() =>
                            setFocusPoint({ ...event.position! })
                          }
                        >
                          지도 보기
                        </button>
                      ) : (
                        "위치 확인 불가"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 style={{ marginTop: 28 }}>정지 요구 구역 관측</h3>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>시설</th>
                  <th>첫 관측</th>
                  <th>마지막 관측</th>
                  <th>관측 결과</th>
                </tr>
              </thead>
              <tbody>
                {(result?.stopObservations ?? []).map((item) => (
                  <tr key={item.id}>
                    <td>{item.zoneName}</td>
                    <td>{item.startedAt}</td>
                    <td>{item.endedAt}</td>
                    <td>{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="analysis-notes">
            <h3>분석 제한</h3>
            <ul>
              {(result?.notes ?? []).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}