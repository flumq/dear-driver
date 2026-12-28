"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, TrendingUp } from "lucide-react";

import type { CourseSection, Measurement } from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";
import {
  buildProgressionAnalysis,
  compareRuns,
  type ChangeStatus,
  type RunSnapshot,
} from "@/lib/progression-analysis";

function formatRunTime(timestamp: string | null) {
  if (!timestamp) return "시각 없음";
  const ms = Date.parse(timestamp);
  if (!Number.isFinite(ms)) return "시각 없음";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function formatDuration(sec: number) {
  const whole = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function statusBadgeLabel(status: ChangeStatus) {
  switch (status) {
    case "improved":
      return "개선";
    case "worsened":
      return "악화";
    case "unchanged":
      return "유지";
    default:
      return "보류";
  }
}

function StatusIcon({ status }: { status: ChangeStatus }) {
  if (status === "improved") return <ArrowDownRight size={14} />;
  if (status === "worsened") return <ArrowUpRight size={14} />;
  return <Minus size={14} />;
}

export default function DrivingProgressionPanel({
  measurements,
  sections = [],
  zones,
  defaultSpeedLimitKph,
  studentLabel,
}: {
  measurements: Measurement[];
  sections?: CourseSection[];
  zones: DetailZone[];
  defaultSpeedLimitKph: number | null;
  studentLabel: string;
}) {
  const [baselineId, setBaselineId] = useState<string>("");
  const [targetId, setTargetId] = useState<string>("");

  const progression = useMemo(
    () =>
      buildProgressionAnalysis(
        measurements,
        sections,
        zones,
        defaultSpeedLimitKph,
      ),
    [measurements, sections, zones, defaultSpeedLimitKph],
  );

  const { runs } = progression;

  const resolvedBaseline = useMemo<RunSnapshot | null>(() => {
    if (runs.length < 2) return null;
    return runs.find((r) => r.sessionId === baselineId) ?? runs[0];
  }, [runs, baselineId]);

  const resolvedTarget = useMemo<RunSnapshot | null>(() => {
    if (runs.length < 2) return null;
    const found = runs.find((r) => r.sessionId === targetId);
    if (found && resolvedBaseline && found.sessionId !== resolvedBaseline.sessionId) {
      return found;
    }
    return runs[runs.length - 1].sessionId !== resolvedBaseline?.sessionId
      ? runs[runs.length - 1]
      : runs[0];
  }, [runs, targetId, resolvedBaseline]);

  const comparison = useMemo(() => {
    if (!resolvedBaseline || !resolvedTarget) return null;
    // 항상 앞선 회차를 기준으로 두고 뒤 회차를 비교 대상으로 표시
    if (resolvedBaseline.runIndex <= resolvedTarget.runIndex) {
      return compareRuns(resolvedBaseline, resolvedTarget);
    }
    return compareRuns(resolvedTarget, resolvedBaseline);
  }, [resolvedBaseline, resolvedTarget]);

  if (runs.length < 2) {
    return (
      <section className="card">
        <div className="card-heading" style={{ marginBottom: 10 }}>
          <div>
            <h2>반복 주행 변화·추이 분석</h2>
            <p className="muted">
              같은 교육생의 주행 JSON 파일이 2건 이상 업로드되면 시간순으로 자동
              정렬해 개선된 점과 악화된 점을 비교 분석합니다.
            </p>
          </div>
          <span className="pill">현재 {runs.length}회차</span>
        </div>
        <div className="empty-state" style={{ padding: "22px 16px" }}>
          <TrendingUp size={26} />
          <strong>비교할 추가 주행 JSON이 없습니다.</strong>
          <p className="muted">
            같은 기수·번호의 JSON 파일을 2개 이상(또는 여러 트랙이 담긴 통합 JSON)
            업로드해 주세요.
          </p>
        </div>
      </section>
    );
  }

  const verdictClass =
    comparison?.overallVerdict === "개선"
      ? "is-improved"
      : comparison?.overallVerdict === "악화"
        ? "is-worsened"
        : comparison?.overallVerdict === "혼재"
          ? "is-mixed"
          : "is-neutral";

  const riskChartPoints = runs.map((r) => ({
    label: `${r.runIndex}회`,
    value: r.eventsCount,
    display: `${r.eventsCount}건`,
  }));

  const smoothnessChartPoints = runs
    .filter((r) => r.metrics.smoothnessScore !== null)
    .map((r) => ({
      label: `${r.runIndex}회`,
      value: r.metrics.smoothnessScore ?? 0,
      display: `${r.metrics.smoothnessScore}점`,
    }));

  return (
    <section className="card">
      <div className="card-heading" style={{ marginBottom: 16 }}>
        <div>
          <h2>반복 주행 변화·추이 분석 ({runs.length}회차)</h2>
          <p className="muted">
            {studentLabel} · 측정 시각 기준으로 자동 정렬되어 회차별 개선·악화를
            비교합니다.
          </p>
        </div>
        {comparison && (
          <span className={`prog-verdict ${verdictClass}`}>
            종합 판정: {comparison.overallVerdict}
          </span>
        )}
      </div>

      {/* 회차 비교 선택 바 */}
      <div className="prog-compare-bar">
        <div className="prog-presets">
          <button
            type="button"
            className="button secondary"
            style={{ minHeight: 36, padding: "6px 12px", fontSize: 12 }}
            onClick={() => {
              setBaselineId(runs[0].sessionId);
              setTargetId(runs[runs.length - 1].sessionId);
            }}
          >
            1회차 vs 최신({runs.length}회차)
          </button>
          {runs.length >= 3 && (
            <button
              type="button"
              className="button secondary"
              style={{ minHeight: 36, padding: "6px 12px", fontSize: 12 }}
              onClick={() => {
                setBaselineId(runs[runs.length - 2].sessionId);
                setTargetId(runs[runs.length - 1].sessionId);
              }}
            >
              직전({runs.length - 1}회차) vs 최신({runs.length}회차)
            </button>
          )}
        </div>

        <div className="prog-selects">
          <label>
            기준 회차
            <select
              value={resolvedBaseline?.sessionId ?? ""}
              onChange={(e) => setBaselineId(e.target.value)}
            >
              {runs.map((run) => (
                <option key={`b-${run.sessionId}`} value={run.sessionId}>
                  {run.runIndex}회차 · {formatRunTime(run.startedAt)} ({run.sessionName})
                </option>
              ))}
            </select>
          </label>
          <span className="prog-arrow">→</span>
          <label>
            비교 회차
            <select
              value={resolvedTarget?.sessionId ?? ""}
              onChange={(e) => setTargetId(e.target.value)}
            >
              {runs.map((run) => (
                <option key={`t-${run.sessionId}`} value={run.sessionId}>
                  {run.runIndex}회차 · {formatRunTime(run.startedAt)} ({run.sessionName})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* 핵심 변화 요약 배너 */}
      {comparison && (
        <div className={`prog-summary-box ${verdictClass}`}>
          <strong>{comparison.headline}</strong>
          <ul>
            {comparison.insights.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 회차별 추이 SVG 차트 2개 */}
      <div className="prog-chart-grid">
        <MiniTrendChart
          title="회차별 10대 위험행동 건수"
          subtitle="낮아질수록 안전 운전으로 개선"
          color="#dc2626"
          fillColor="#fee2e2"
          points={riskChartPoints}
          forceMinZero
        />
        {smoothnessChartPoints.length >= 2 && (
          <MiniTrendChart
            title="회차별 가감속 부드러움 점수"
            subtitle="높아질수록 승차감·안정성 개선 (100점 만점)"
            color="#6336ef"
            fillColor="#ede9fe"
            points={smoothnessChartPoints}
            fixedMax={100}
            forceMinZero
          />
        )}
      </div>

      {/* 핵심 지표 개선·악화 카드 */}
      {comparison && (
        <>
          <h3 className="prog-section-title">
            핵심 지표 변화 ({comparison.baseline.runIndex}회차 → {comparison.target.runIndex}회차)
          </h3>
          <div className="prog-metric-grid">
            {comparison.metricDeltas.map((item) => (
              <div key={item.id} className={`prog-metric-card status-${item.status}`}>
                <div className="prog-metric-top">
                  <span>{item.label}</span>
                  <span className={`prog-badge status-${item.status}`}>
                    <StatusIcon status={item.status} />
                    {statusBadgeLabel(item.status)}
                  </span>
                </div>
                <strong>
                  {item.baselineLabel} → {item.targetLabel}
                </strong>
                <small>
                  {item.deltaLabel} · {item.directionHint}
                </small>
              </div>
            ))}
          </div>

          {/* 10대 위험행동 항목별 비교 표 */}
          <h3 className="prog-section-title">10대 위험행동 항목별 개선·악화 비교</h3>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>위험행동 항목</th>
                  <th>판정 기준</th>
                  <th>{comparison.baseline.runIndex}회차</th>
                  <th>{comparison.target.runIndex}회차</th>
                  <th>증감</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {comparison.risk10Deltas.map((item) => (
                  <tr key={item.type}>
                    <td>
                      <strong>{item.label}</strong>
                    </td>
                    <td className="muted" style={{ fontSize: 12 }}>
                      {item.criterion}
                    </td>
                    <td>
                      {item.baselineStatus === "판단보류"
                        ? "보류"
                        : `${item.baselineCount}건`}
                    </td>
                    <td>
                      {item.targetStatus === "판단보류"
                        ? "보류"
                        : `${item.targetCount}건`}
                    </td>
                    <td>
                      <strong>
                        {item.status === "unavailable"
                          ? "-"
                          : item.delta === 0
                            ? "0건"
                            : `${item.delta > 0 ? "+" : ""}${item.delta}건`}
                      </strong>
                    </td>
                    <td>
                      <span className={`prog-badge status-${item.status}`}>
                        {statusBadgeLabel(item.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* 회차별 전체 타임라인 */}
      <h3 className="prog-section-title">시간순 회차별 요약 타임라인</h3>
      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>회차</th>
              <th>측정 시각</th>
              <th>세션명</th>
              <th>주행 거리</th>
              <th>시간</th>
              <th>10대 위험</th>
              <th>1km당</th>
              <th>부드러움</th>
              <th>최대 감속</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => {
              const isSelected =
                run.sessionId === resolvedBaseline?.sessionId ||
                run.sessionId === resolvedTarget?.sessionId;
              return (
                <tr
                  key={run.sessionId}
                  style={isSelected ? { background: "#f5f3ff" } : undefined}
                >
                  <td>
                    <span className="pill">{run.runIndex}회차</span>
                  </td>
                  <td>{formatRunTime(run.startedAt)}</td>
                  <td>{run.sessionName}</td>
                  <td>{(run.metrics.totalDistanceM / 1000).toFixed(2)} km</td>
                  <td>{formatDuration(run.metrics.durationSeconds)}</td>
                  <td>
                    <strong
                      style={{
                        color: run.eventsCount > 0 ? "#dc2626" : "#15803d",
                      }}
                    >
                      {run.eventsCount}건
                    </strong>
                  </td>
                  <td>{run.eventsPerKm !== null ? `${run.eventsPerKm}` : "-"}</td>
                  <td>
                    {run.metrics.smoothnessScore !== null
                      ? `${run.metrics.smoothnessScore}점`
                      : "-"}
                  </td>
                  <td>
                    {run.metrics.maxDecelKphPerSec !== null
                      ? `${run.metrics.maxDecelKphPerSec} (km/h)/s`
                      : "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MiniTrendChart({
  title,
  subtitle,
  color,
  fillColor,
  points,
  fixedMax,
  forceMinZero = false,
}: {
  title: string;
  subtitle: string;
  color: string;
  fillColor: string;
  points: { label: string; value: number; display: string }[];
  fixedMax?: number;
  forceMinZero?: boolean;
}) {
  const width = 460;
  const height = 180;
  const padL = 36;
  const padR = 24;
  const padT = 28;
  const padB = 34;

  const rawMax = points.reduce((m, p) => Math.max(m, p.value), 0);
  const rawMin = points.reduce((m, p) => Math.min(m, p.value), Infinity);
  const maxVal = fixedMax ?? Math.max(rawMax * 1.25, 2);
  const minVal = forceMinZero ? 0 : Math.min(0, rawMin);
  const range = Math.max(maxVal - minVal, 1);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padL + (idx / (points.length - 1)) * (width - padL - padR);
    const y =
      padT + (1 - (p.value - minVal) / range) * (height - padT - padB);
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x} ${c.y}`)
    .join(" ");

  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x} ${height - padB} L ${coords[0].x} ${height - padB} Z`
      : "";

  return (
    <div className="prog-chart-card">
      <div className="prog-chart-head">
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="prog-svg-chart"
        role="img"
        aria-label={title}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padT + ratio * (height - padT - padB);
          const v = Math.round(maxVal - ratio * range);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#e3e8f2"
                strokeDasharray="3 3"
              />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#78879d">
                {v}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={fillColor} opacity={0.45} />}
        <path d={linePath} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />

        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r={4.5} fill="#ffffff" stroke={color} strokeWidth={2.5} />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="#192b43"
            >
              {c.display}
            </text>
            <text
              x={c.x}
              y={height - 12}
              textAnchor="middle"
              fontSize="11"
              fill="#596c84"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
