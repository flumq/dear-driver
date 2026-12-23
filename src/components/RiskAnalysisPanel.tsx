"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import {
  downloadJson,
  type CourseSection,
  type Measurement,
} from "@/lib/driving";

import {
  analyzeRisks,
  DEFAULT_ANALYSIS_OPTIONS,
  RISK_RULES,
  type RiskRuleId,
  type SectionRiskSetting,
} from "@/lib/risk-analysis";

const CourseMap = dynamic(() => import("@/components/CourseMap"), {
  ssr: false,
  loading: () => <div className="map-loading">지도 로딩 중</div>,
});

type Props = {
  measurement: Measurement | null;
  sections: CourseSection[];
};

const STORAGE_KEY = "dear-driver-risk-settings-v1";

function defaultSetting(sectionId: string): SectionRiskSetting {
  return {
    sectionId,
    speedLimitKph: null,
    enabledRules: RISK_RULES.map((rule) => rule.id),
  };
}

export default function RiskAnalysisPanel({
  measurement,
  sections,
}: Props) {
  const [settings, setSettings] = useState<SectionRiskSetting[]>([]);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [maxGapSeconds, setMaxGapSeconds] = useState(2);
  const [maxAccuracyM, setMaxAccuracyM] = useState(15);
  const [requireAccuracy, setRequireAccuracy] = useState(true);
  const [fitRequest, setFitRequest] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);

        if (stored) {
          const parsed: unknown = JSON.parse(stored);

          if (Array.isArray(parsed)) {
            const valid: SectionRiskSetting[] = [];

            for (const item of parsed) {
              if (
                !item ||
                typeof item.sectionId !== "string" ||
                !Array.isArray(item.enabledRules)
              ) {
                continue;
              }

              valid.push({
                sectionId: item.sectionId,
                speedLimitKph:
                  typeof item.speedLimitKph === "number" &&
                  Number.isFinite(item.speedLimitKph) &&
                  item.speedLimitKph > 0
                    ? item.speedLimitKph
                    : null,
                enabledRules: item.enabledRules.filter(
                  (id: unknown): id is RiskRuleId =>
                    RISK_RULES.some((rule) => rule.id === id),
                ),
              });
            }

            setSettings(valid);
          }
        }
      } catch {
        setStorageError("저장된 검사 설정을 읽지 못했습니다.");
      } finally {
        setReady(true);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      queueMicrotask(() => {
        setStorageError("설정을 저장하지 못했습니다. 결과를 JSON으로 백업하세요.");
      });
    }
  }, [settings, ready]);

  const effectiveSettings = useMemo(
    () =>
      sections.map(
        (section) =>
          settings.find((item) => item.sectionId === section.id) ??
          defaultSetting(section.id),
      ),
    [sections, settings],
  );

  const options = useMemo(
    () => ({
      ...DEFAULT_ANALYSIS_OPTIONS,
      maxGapSeconds,
      maxGpsAccuracyM: maxAccuracyM,
      requireGpsAccuracy: requireAccuracy,
    }),
    [maxGapSeconds, maxAccuracyM, requireAccuracy],
  );

  const result = useMemo(
    () =>
      measurement && ready
        ? analyzeRisks(
            measurement,
            sections,
            effectiveSettings,
            options,
          )
        : null,
    [measurement, sections, effectiveSettings, options, ready],
  );

  function updateSetting(
    sectionId: string,
    patch: Partial<SectionRiskSetting>,
  ) {
    setSettings((previous) => {
      const current =
        previous.find((item) => item.sectionId === sectionId) ??
        defaultSetting(sectionId);

      return [
        ...previous.filter((item) => item.sectionId !== sectionId),
        { ...current, ...patch, sectionId },
      ];
    });
  }

  if (!ready) {
    return <section className="card">검사 설정을 불러오는 중입니다.</section>;
  }

  return (
    <section className="card risk-panel">
      <div className="card-heading">
        <div>
          <h2>구간별 위험운전 후보 분석</h2>
          <p className="muted">
            설정 변경 시 결과가 다시 계산됩니다. 공식 판정용이 아닙니다.
          </p>
        </div>

        <button
          className="button secondary"
          disabled={!result || !measurement}
          onClick={() => {
            if (!result || !measurement) return;

            downloadJson(
              `${measurement.sessionId}-risk-analysis.json`,
              {
                analysisVersion: "prototype-0.1",
                sessionId: measurement.sessionId,
                participantCode: measurement.participantCode,
                options,
                settings: effectiveSettings,
                sections,
                result,
              },
            );
          }}
        >
          분석 결과 JSON
        </button>
      </div>

      {storageError && <p className="notice">{storageError}</p>}

      <div className="risk-options">
        <label>
          허용 최대 데이터 간격(초)
          <input
            type="number"
            min="0.1"
            step="0.1"
            value={maxGapSeconds}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value > 0) {
                setMaxGapSeconds(value);
              }
            }}
          />
        </label>

        <label>
          허용 GPS 정확도(m)
          <input
            type="number"
            min="1"
            value={maxAccuracyM}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value > 0) {
                setMaxAccuracyM(value);
              }
            }}
          />
        </label>

        <label className="risk-checkbox">
          <input
            type="checkbox"
            checked={requireAccuracy}
            onChange={(event) => setRequireAccuracy(event.target.checked)}
          />
          GPS 정확도 없는 샘플 제외
        </label>
      </div>

      <p className="helper-text">
        정확도 기준 15m는 예시입니다. 구간 폭과 센서 성능에 맞춰 조정하세요.
        정확도 값 자체도 위치 오차의 절대 보장을 뜻하지 않습니다.
      </p>

      <h3>구간별 검사 설정</h3>

      {sections.length === 0 && (
        <div className="info-panel">
          먼저 코스·구간 설정에서 구간을 만들어주세요.
        </div>
      )}

      {sections.map((section) => {
        const setting = effectiveSettings.find(
          (item) => item.sectionId === section.id,
        )!;

        return (
          <div className="risk-section-setting" key={section.id}>
            <div className="risk-section-header">
              <div>
                <strong>{section.name}</strong>
                <p className="muted">
                  {section.enabled ? "활성 구간" : "비활성: 분석 제외"}
                  {" · "}전체 폭 {section.widthM}m
                </p>
              </div>

              <label>
                도로 제한속도(km/h)
                <input
                  type="number"
                  min="1"
                  placeholder="미설정"
                  value={setting.speedLimitKph ?? ""}
                  onChange={(event) => {
                    const text = event.target.value;
                    const value = Number(text);

                    updateSetting(section.id, {
                      speedLimitKph:
                        text !== "" && Number.isFinite(value) && value > 0
                          ? value
                          : null,
                    });
                  }}
                />
              </label>
            </div>

            <div className="risk-rule-grid">
              {RISK_RULES.map((rule) => (
                <label className="risk-checkbox" key={rule.id}>
                  <input
                    type="checkbox"
                    checked={setting.enabledRules.includes(rule.id)}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...setting.enabledRules, rule.id]
                        : setting.enabledRules.filter(
                            (id) => id !== rule.id,
                          );

                      updateSetting(section.id, {
                        enabledRules: next,
                      });
                    }}
                  />
                  {rule.label}
                </label>
              ))}
            </div>
          </div>
        );
      })}

      <div className="info-panel">
        <strong>판정 보류 항목</strong>
        <p>
          급진로변경·급앞지르기: 5초 각도 조건 및 센서 규격 확인 필요.
          연속운전: 운행·휴식 세션 정의 및 장시간 기록 필요.
        </p>
      </div>

      {!measurement ? (
        <div className="empty-state">
          <strong>측정 JSON을 먼저 불러와주세요.</strong>
        </div>
      ) : result ? (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <p>위험운전 후보 이벤트</p>
              <strong>{result.events.length}건</strong>
            </div>

            <div className="stat-card">
              <p>구간 판정용 GPS 샘플</p>
              <strong>
                {result.eligibleGpsSamples}/{result.totalSamples}
              </strong>
            </div>
          </div>

          <p className="helper-text">
            후보 0건은 안전 운전을 확인했다는 뜻이 아닙니다.
            검사에 필요한 데이터와 활성 규칙을 함께 확인하세요.
          </p>

          <div className="map-toolbar">
            <button
              className="button secondary"
              onClick={() => setFitRequest((previous) => previous + 1)}
            >
              측정 경로에 지도 맞추기
            </button>
          </div>

          <CourseMap
            sections={sections}
            draft={[]}
            drawing={false}
            samples={measurement.samples}
            fitRequest={fitRequest}
            onMapClick={() => {}}
            riskMarkers={result.events.map((event) => ({
              id: event.id,
              lat: event.lat,
              lng: event.lng,
              title: `${event.ruleName} · ${event.sectionName}`,
              description: `${event.startedAt} ~ ${event.endedAt}`,
            }))}
          />

          <div className="table-wrapper risk-event-table">
            <table>
              <thead>
                <tr>
                  <th>유형</th>
                  <th>발생 구간</th>
                  <th>검출 시작</th>
                  <th>검출 종료</th>
                  <th>검출 구간 길이</th>
                  <th>최대 기록값</th>
                  <th>위도 / 경도</th>
                </tr>
              </thead>

              <tbody>
                {result.events.map((event) => (
                  <tr key={event.id}>
                    <td>
                      <span className="risk-badge">{event.ruleName}</span>
                    </td>
                    <td>{event.sectionName}</td>
                    <td>{event.startedAt}</td>
                    <td>{event.endedAt}</td>
                    <td>{event.durationSeconds}초</td>
                    <td>
                      {event.peakValue} {event.unit}
                    </td>
                    <td>
                      {event.lat.toFixed(7)} / {event.lng.toFixed(7)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="analysis-notes">
            <h3>분석 범위와 제한</h3>
            <ul>
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </section>
  );
}