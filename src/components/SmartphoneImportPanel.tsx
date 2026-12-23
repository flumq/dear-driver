"use client";

import { useState } from "react";
import type { ChangeEvent } from "react";

import {
  downloadJson,
  type Measurement,
} from "@/lib/driving";

import {
  importMeasurements,
  type ImportedSession,
} from "@/lib/smartphone-import";

type Props = {
  onSelectMeasurement: (measurement: Measurement) => void;
};

function numberText(
  value: number | null,
  unit: string,
): string {
  return value === null ? "확인 불가" : `${value.toFixed(2)}${unit}`;
}

export default function SmartphoneImportPanel({
  onSelectMeasurement,
}: Props) {
  const [participantCode, setParticipantCode] = useState("");
  const [assumeKoreaTime, setAssumeKoreaTime] = useState(true);
  const [sessions, setSessions] = useState<ImportedSession[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [message, setMessage] = useState("");

  const selected = sessions[selectedIndex];

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("현재는 10MB 이하 파일만 지원합니다.");
      }

      const raw: unknown = JSON.parse(await file.text());

      const imported = importMeasurements(raw, {
        participantCode,
        assumeKoreaTime,
      });

      setSessions(imported);
      setSelectedIndex(0);

      onSelectMeasurement(imported[0].measurement);

      setMessage(`${imported.length}개 기록을 불러왔습니다.`);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "측정 파일을 읽지 못했습니다.",
      );
    } finally {
      event.target.value = "";
    }
  }

  function selectSession(index: number) {
    setSelectedIndex(index);
    onSelectMeasurement(sessions[index].measurement);
    setMessage("선택한 기록을 지도와 진단 화면에 연결했습니다.");
  }

  return (
    <section className="card smartphone-import">
      <div className="card-heading">
        <div>
          <h2>스마트폰 GPS 기록 가져오기</h2>
          <p className="muted">
            스마트폰 원본 배열과 웹 표준 JSON을 모두 지원합니다.
          </p>
        </div>
      </div>

      <div className="phone-import-options">
        <label className="phone-field">
          대상자 코드
          <input
            value={participantCode}
            onChange={(event) => setParticipantCode(event.target.value)}
            placeholder="예: 2026-버스-12-007"
          />
          <small>파일에 코드가 없을 때 적용됩니다.</small>
        </label>

        <label className="risk-checkbox">
          <input
            type="checkbox"
            checked={assumeKoreaTime}
            onChange={(event) => setAssumeKoreaTime(event.target.checked)}
          />
          시간대 없는 시각을 한국 시간으로 해석
        </label>

        <label className="button primary file-label">
          GPS JSON 선택
          <input
            type="file"
            accept=".json,application/json"
            onChange={handleUpload}
          />
        </label>
      </div>

      {message && (
        <p className="notice phone-message" role="status">
          {message}
        </p>
      )}

      {sessions.length > 0 && (
        <div className="phone-session-select">
          <label htmlFor="phone-session">분석할 기록 선택</label>

          <select
            id="phone-session"
            value={selectedIndex}
            onChange={(event) => selectSession(Number(event.target.value))}
          >
            {sessions.map((session, index) => (
              <option
                key={`${session.measurement.sessionId}-${index}`}
                value={index}
              >
                {session.measurement.name} ·{" "}
                {session.quality.sampleCount}개 샘플
              </option>
            ))}
          </select>
        </div>
      )}

      {selected && (
        <>
          <div className="info-panel">
            <strong>{selected.measurement.name}</strong>
            <p>
              대상자: {selected.measurement.participantCode}
              <br />
              차속 출처:{" "}
              {selected.measurement.metadata?.speedSource ?? "unknown"}
              <br />
              세션: {selected.measurement.sessionId}
            </p>
          </div>

          <div className="stats-grid">
            <QualityStat
              label="측정 구간 길이"
              value={`${selected.quality.durationSeconds.toFixed(2)}초`}
            />

            <QualityStat
              label="샘플 간격 중앙값"
              value={numberText(
                selected.quality.medianIntervalSeconds,
                "초",
              )}
            />

            <QualityStat
              label="가장 긴 샘플 간격"
              value={numberText(
                selected.quality.maxIntervalSeconds,
                "초",
              )}
            />

            <QualityStat
              label="GPS 정확도 중앙값"
              value={numberText(
                selected.quality.medianAccuracyM,
                "m",
              )}
            />

            <QualityStat
              label="2초 초과 공백"
              value={`${selected.quality.gapCountOver2Seconds}개`}
            />

            <QualityStat
              label="중복 시각"
              value={`${selected.quality.duplicateTimestampCount}개`}
            />
          </div>

          <p className="helper-text">
            GPS 정확도는 측정기가 제공한 추정값입니다.
            실제 위치 오차가 반드시 이 범위 안이라는 보장은 아닙니다.
          </p>

          {selected.warnings.length > 0 && (
            <div className="analysis-notes">
              <h3>확인할 사항</h3>
              <ul>
                {selected.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="phone-download-actions">
            <button
              className="button secondary"
              onClick={() =>
                downloadJson(
                  `${selected.measurement.sessionId}-normalized.json`,
                  selected.measurement,
                )
              }
            >
              표준 JSON 다운로드
            </button>

            <button
              className="button secondary"
              onClick={() =>
                downloadJson(
                  `${selected.measurement.sessionId}-quality.json`,
                  {
                    sessionId: selected.measurement.sessionId,
                    quality: selected.quality,
                    warnings: selected.warnings,
                  },
                )
              }
            >
              품질 검사 다운로드
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function QualityStat({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="stat-card">
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}