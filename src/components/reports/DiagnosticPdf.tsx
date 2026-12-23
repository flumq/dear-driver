import path from "node:path";

import {
  Circle,
  Document,
  Font,
  Image,
  Line,
  Path,
  Rect,
  Page,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";

import { formatCohortDisplay, type DiagnosticReport } from "@/lib/assessment/identity";
import type {
  CoachingCard,
  DrivingReportData,
  PassengerPersonaFeedback,
  ReportEvent,
} from "@/lib/report-builder";
import { reportTemplate as tpl } from "@/lib/reports/report-template";

Font.register({
  family: "ReportKR",
  src: path.join(process.cwd(), "public/fonts/NotoSansKR-Regular.ttf"),
});

const C = tpl.colors;

const s = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingHorizontal: 30,
    paddingBottom: 40,
    fontFamily: "ReportKR",
    fontSize: 8.2,
    lineHeight: 1.5,
    color: C.text,
    backgroundColor: "#FFFFFF",
  },
  // ── Header ──
  topBrandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  brandMark: {
    fontSize: 9,
    color: C.primary,
    letterSpacing: 0.4,
  },
  docTag: {
    fontSize: 7.2,
    color: C.muted,
  },
  accentBar: {
    height: 3,
    backgroundColor: C.navy,
    marginBottom: 14,
  },
  mainTitle: {
    fontSize: 19,
    color: C.navy,
    textAlign: "center",
    marginBottom: 4,
  },
  subTitle: {
    fontSize: 8.5,
    color: C.muted,
    textAlign: "center",
    marginBottom: 14,
  },
  // ── Section Title ──
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    marginBottom: 8,
  },
  sectionNum: {
    width: 18,
    height: 15,
    backgroundColor: C.navy,
    borderRadius: 2,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
  },
  sectionNumText: {
    color: "#FFFFFF",
    fontSize: 7.5,
  },
  sectionTitle: {
    fontSize: 11,
    color: C.navy,
  },
  sectionSub: {
    fontSize: 7.2,
    color: C.muted,
    marginLeft: 8,
  },
  // ── Info Grid Table ──
  infoTable: {
    borderWidth: 0.8,
    borderColor: C.border,
    marginBottom: 10,
  },
  infoRow: {
    flexDirection: "row",
    borderBottomWidth: 0.6,
    borderBottomColor: C.border,
  },
  infoRowLast: {
    flexDirection: "row",
  },
  infoLabel: {
    width: "17%",
    backgroundColor: C.light,
    paddingVertical: 5,
    paddingHorizontal: 7,
    fontSize: 7.8,
    color: C.navy,
    borderRightWidth: 0.6,
    borderRightColor: C.border,
  },
  infoValue: {
    width: "33%",
    paddingVertical: 5,
    paddingHorizontal: 8,
    fontSize: 8,
    color: C.text,
    borderRightWidth: 0.6,
    borderRightColor: C.border,
  },
  infoValueLast: {
    width: "33%",
    paddingVertical: 5,
    paddingHorizontal: 8,
    fontSize: 8,
    color: C.text,
  },
  // ── Summary Score Row ──
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  scoreCard: {
    width: "40%",
    borderWidth: 0.8,
    borderColor: C.border,
    borderRadius: 4,
    padding: 10,
    backgroundColor: "#FAFBFD",
  },
  typeCard: {
    width: "60%",
    borderWidth: 0.8,
    borderColor: C.border,
    borderRadius: 4,
    padding: 10,
    backgroundColor: "#FFFFFF",
  },
  cardTinyLabel: {
    fontSize: 7.3,
    color: C.muted,
    marginBottom: 4,
  },
  bigScoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  bigScore: {
    fontSize: 22,
    color: C.navy,
  },
  bigScoreUnit: {
    fontSize: 9,
    color: C.muted,
  },
  gradeBadge: {
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 3,
    fontSize: 7.5,
  },
  typeLabel: {
    fontSize: 13,
    color: C.navy,
    marginBottom: 5,
  },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  miniTag: {
    width: 30,
    fontSize: 7.2,
    color: C.primary,
    marginRight: 6,
  },
  miniTagText: {
    fontSize: 7.8,
    color: C.text,
    flex: 1,
  },
  // ── Insight Callout ──
  insightBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: C.lightBlue,
    borderWidth: 0.7,
    borderColor: "#CBDDF5",
    borderRadius: 4,
    padding: 8,
    marginBottom: 6,
    gap: 8,
  },
  insightIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 0.6,
    borderColor: "#CBDDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  insightText: {
    flex: 1,
    fontSize: 7.9,
    lineHeight: 1.48,
    color: C.text,
  },
  // ── Table ──
  table: {
    borderWidth: 0.8,
    borderColor: C.border,
  },
  tableHeadRow: {
    flexDirection: "row",
    backgroundColor: C.light,
    borderBottomWidth: 0.8,
    borderBottomColor: C.border,
    paddingVertical: 5,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.6,
    borderBottomColor: C.border,
    paddingVertical: 6,
    alignItems: "center",
  },
  tableRowLast: {
    flexDirection: "row",
    paddingVertical: 6,
    alignItems: "center",
  },
  thText: {
    fontSize: 7.6,
    color: C.navy,
    textAlign: "center",
  },
  progressTrack: {
    width: 44,
    height: 4,
    backgroundColor: "#E2E8F0",
    borderRadius: 2,
    marginTop: 3,
    overflow: "hidden",
  },
  // ── Histogram ──
  histWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: 18,
    gap: 1.5,
    paddingHorizontal: 4,
    borderBottomWidth: 0.6,
    borderBottomColor: "#CBD5E1",
  },
  // ── Event Card (Pages 3-4) ──
  eventCard: {
    borderWidth: 0.8,
    borderColor: C.border,
    borderRadius: 4,
    marginBottom: 11,
    overflow: "hidden",
  },
  eventHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.light,
    borderBottomWidth: 0.6,
    borderBottomColor: C.border,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  eventTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  eventTitle: {
    fontSize: 9.2,
    color: C.navy,
  },
  eventBadge: {
    paddingVertical: 1.5,
    paddingHorizontal: 5,
    borderRadius: 2,
    fontSize: 6.7,
  },
  timePill: {
    fontSize: 7.4,
    color: C.subtext,
    backgroundColor: "#FFFFFF",
    borderWidth: 0.5,
    borderColor: C.border,
    borderRadius: 3,
    paddingVertical: 1.5,
    paddingHorizontal: 6,
  },
  eventBody: {
    flexDirection: "row",
    padding: 8,
    gap: 10,
  },
  eventMapCol: {
    width: 218,
  },
  eventMapImg: {
    width: 218,
    height: 154,
    borderRadius: 3,
    borderWidth: 0.5,
    borderColor: C.border,
  },
  eventDetailCol: {
    flex: 1,
    justifyContent: "space-between",
  },
  detailBlock: {
    marginBottom: 5,
  },
  detailLabel: {
    fontSize: 7.5,
    color: C.navy,
    marginBottom: 1,
  },
  detailText: {
    fontSize: 7.7,
    lineHeight: 1.44,
    color: C.text,
  },
  actionBox: {
    backgroundColor: "#F8FAFC",
    borderLeftWidth: 2.5,
    borderLeftColor: C.accent,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  // ── Coaching Card (Page 5) ──
  coachCard: {
    flexDirection: "row",
    borderWidth: 0.8,
    borderColor: C.border,
    borderRadius: 5,
    padding: 12,
    marginBottom: 11,
    gap: 12,
    backgroundColor: "#FAFBFD",
  },
  coachIconBox: {
    width: 58,
    height: 58,
    borderRadius: 6,
    backgroundColor: C.lightBlue,
    borderWidth: 0.7,
    borderColor: "#CBDDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  coachBody: {
    flex: 1,
  },
  coachTitle: {
    fontSize: 10.5,
    color: C.navy,
    marginBottom: 6,
  },
  coachRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  coachRowLabel: {
    width: 68,
    fontSize: 7.8,
    color: C.primary,
  },
  coachRowText: {
    flex: 1,
    fontSize: 8,
    lineHeight: 1.48,
    color: C.text,
  },
  // ── Passenger Cards (Page 6) ──
  personaCard: {
    flexDirection: "row",
    borderWidth: 0.8,
    borderColor: C.border,
    borderRadius: 5,
    marginBottom: 10,
    overflow: "hidden",
  },
  personaLeft: {
    width: 82,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRightWidth: 0.6,
    borderRightColor: C.border,
  },
  personaName: {
    marginTop: 5,
    fontSize: 9,
    color: C.navy,
  },
  personaRight: {
    flex: 1,
    padding: 10,
  },
  personaHead: {
    fontSize: 9.2,
    color: C.primary,
    marginBottom: 5,
  },
  personaLine: {
    fontSize: 7.7,
    lineHeight: 1.44,
    color: C.text,
    marginBottom: 3,
  },
  // ── Footer ──
  footer: {
    position: "absolute",
    bottom: 16,
    left: 30,
    right: 30,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.6,
    borderTopColor: C.border,
    paddingTop: 5,
    fontSize: 7,
    color: C.muted,
  },
  footnote: {
    fontSize: 6.9,
    color: C.muted,
    marginTop: 6,
    lineHeight: 1.4,
  },
  opinionBox: {
    borderWidth: 0.8,
    borderColor: C.border,
    borderLeftWidth: 3,
    borderLeftColor: C.navy,
    borderRadius: 4,
    padding: 10,
    backgroundColor: "#FAFBFD",
  },
});

function formatDateTime(value: string | null | undefined) {
  if (!value) return "미등록";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatClock(sec: number) {
  const whole = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function gradeColors(grade: string) {
  switch (grade) {
    case "우수":
      return { bg: C.goodBg, fg: C.goodText, bar: "#16a34a" };
    case "양호":
      return { bg: C.fairBg, fg: C.fairText, bar: "#2563eb" };
    case "보통":
      return { bg: C.warnBg, fg: C.warnText, bar: "#d97706" };
    case "미흡":
      return { bg: C.dangerBg, fg: C.dangerText, bar: "#dc2626" };
    default:
      return { bg: "#F1F5F9", fg: "#64748B", bar: "#94A3B8" };
  }
}

function Footer({ evaluator }: { evaluator?: string | null }) {
  return (
    <View style={s.footer} fixed>
      <Text>{tpl.notices.footer}</Text>
      <Text
        render={({ pageNumber, totalPages }) =>
          `${evaluator ? `확인자: ${evaluator}  |  ` : ""}${pageNumber} / ${totalPages}`
        }
      />
    </View>
  );
}

function PageTopBar({ label }: { label: string }) {
  return (
    <>
      <View style={s.topBrandRow}>
        <Text style={s.brandMark}>DEAR DRIVER · 운전행동 분석</Text>
        <Text style={s.docTag}>{label}</Text>
      </View>
      <View style={s.accentBar} />
    </>
  );
}

function SectionHeading({
  num,
  title,
  sub,
}: {
  num: string;
  title: string;
  sub?: string;
}) {
  return (
    <View style={s.sectionHead}>
      <View style={s.sectionNum}>
        <Text style={s.sectionNumText}>{num}</Text>
      </View>
      <Text style={s.sectionTitle}>{title}</Text>
      {sub ? <Text style={s.sectionSub}>{sub}</Text> : null}
    </View>
  );
}

function CoachIcon({ type }: { type: CoachingCard["iconType"] }) {
  if (type === "turn") {
    return (
      <Svg width="30" height="30" viewBox="0 0 24 24">
        <Path
          d="M6 19V11a4 4 0 0 1 4-4h8"
          stroke={C.primary}
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
        <Path
          d="M15 4l3 3-3 3"
          stroke={C.accent}
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (type === "brake" || type === "stop") {
    return (
      <Svg width="30" height="30" viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="8" stroke={C.dangerText} strokeWidth="2" fill="none" />
        <Rect x="8.5" y="8.5" width="7" height="7" rx="1" fill={C.dangerText} />
      </Svg>
    );
  }
  if (type === "accel" || type === "speed") {
    return (
      <Svg width="30" height="30" viewBox="0 0 24 24">
        <Path
          d="M5 17a7 7 0 1 1 14 0"
          stroke={C.primary}
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
        <Line x1="12" y1="14" x2="16.5" y2="9.5" stroke={C.accent} strokeWidth="2.2" strokeLinecap="round" />
        <Circle cx="12" cy="14" r="1.6" fill={C.navy} />
      </Svg>
    );
  }
  return (
    <Svg width="30" height="30" viewBox="0 0 24 24">
      <Path
        d="M5 12h14M13 6l6 6-6 6"
        stroke={C.primary}
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function PersonaAvatar({ persona }: { persona: PassengerPersonaFeedback["persona"] }) {
  const accent = persona === "고령자" ? "#2563EB" : persona === "일반인" ? "#475569" : "#D97706";
  return (
    <Svg width="34" height="34" viewBox="0 0 24 24">
      <Circle cx="12" cy="12" r="11" fill="#FFFFFF" stroke={accent} strokeWidth="1.2" />
      <Circle cx="12" cy="9" r="3.4" fill={accent} />
      <Path d="M6.2 19c.6-3.2 2.9-5 5.8-5s5.2 1.8 5.8 5" fill={accent} />
    </Svg>
  );
}

function EventCard({ event, index }: { event: ReportEvent; index: number }) {
  const isDanger = event.category === "risk10";
  const badgeBg = isDanger ? C.dangerBg : C.warnBg;
  const badgeFg = isDanger ? C.dangerText : C.warnText;

  return (
    <View style={s.eventCard} wrap={false}>
      <View style={s.eventHeader}>
        <View style={s.eventTitleRow}>
          <Text style={s.eventTitle}>
            {index + 1}. {event.name}
          </Text>
          <Text style={[s.eventBadge, { backgroundColor: badgeBg, color: badgeFg }]}>
            {isDanger ? "10대 위험행동" : "승객 배려 주의"}
          </Text>
        </View>
        <Text style={s.timePill}>
          관찰시간 {formatClock(event.offsetStartSec)} ~ {formatClock(event.offsetEndSec)}
        </Text>
      </View>

      <View style={s.eventBody}>
        <View style={s.eventMapCol}>
          {event.mapDataUrl ? (
            <Image src={event.mapDataUrl} style={s.eventMapImg} />
          ) : (
            <View
              style={[
                s.eventMapImg,
                {
                  backgroundColor: C.light,
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Text style={{ fontSize: 7.5, color: C.muted }}>
                지도 위치 정보 없음
              </Text>
            </View>
          )}
        </View>

        <View style={s.eventDetailCol}>
          <View>
            <View style={s.detailBlock}>
              <Text style={s.detailLabel}>■ 운행 특징 (속도 흐름)</Text>
              <Text style={s.detailText}>
                {event.speedFlowLabel}
              </Text>
              <Text style={[s.detailText, { color: C.subtext }]}>
                {event.featureSummary}
              </Text>
            </View>

            <View style={s.detailBlock}>
              <Text style={s.detailLabel}>■ 피드백</Text>
              <Text style={s.detailText}>{event.feedbackText}</Text>
            </View>
          </View>

          <View style={s.actionBox}>
            <Text style={[s.detailLabel, { color: C.primary }]}>■ 실천 방법</Text>
            <Text style={s.detailText}>{event.actionSteps}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function HistogramBars({
  bins,
  highlightValue100,
}: {
  bins: number[];
  highlightValue100: number | null;
}) {
  const maxVal = Math.max(1, ...bins);
  const myBin =
    highlightValue100 !== null ? Math.min(9, Math.floor(Math.max(0, highlightValue100) / 10)) : -1;

  return (
    <View style={s.histWrap}>
      {bins.map((count, idx) => {
        const h = count > 0 ? Math.max(3, Math.round((count / maxVal) * 16)) : 1;
        const active = idx === myBin;
        return (
          <View
            key={idx}
            style={{
              width: 5.5,
              height: h,
              backgroundColor: active ? C.navy : count > 0 ? "#B8C7DC" : "#E5EAF0",
            }}
          />
        );
      })}
    </View>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export default function DiagnosticPdf({
  data,
}: {
  data: DiagnosticReport | DrivingReportData;
}) {
  const diagnostic = "driving" in data;
  const report = diagnostic ? data.driving : data;
  const observation = diagnostic ? data.observation : null;
  const peerStats = diagnostic ? data.peerStats : null;

  const cohortLabel = diagnostic
    ? formatCohortDisplay(data.student.cohortId)
    : data.cohortLabel ?? "미등록";
  const studentNumber = diagnostic
    ? data.student.cohortId === "unassigned" && data.student.studentNumber === "000"
      ? "미지정"
      : data.student.studentNumber
    : data.studentNumber ?? "미등록";
  const evaluatorName = diagnostic
    ? data.instructorOpinions[0]?.evaluatorName ?? data.evaluatorName
    : data.evaluatorName;
  const instructorOpinions = diagnostic
    ? data.instructorOpinions
    : typeof data.instructorComment === "string" && data.instructorComment.trim()
      ? [{ evaluatedAt: null, evaluatorName: data.evaluatorName ?? null, text: data.instructorComment }]
      : [];

  // 관찰일지 영역을 핵심 영역 표에 합쳐서 표시
  const obsScore100 =
    observation && observation.score !== null && observation.maxScore > 0
      ? Number(((observation.score / observation.maxScore) * 100).toFixed(1))
      : null;

  const allDomains = [
    ...report.domainScores,
    ...(observation && observation.totalItemCount > 0
      ? [
          {
            id: "observation",
            label: "승객보호 관찰일지",
            weightLabel: `원점수 ${observation.maxScore}점`,
            score: obsScore100,
            grade:
              obsScore100 === null
                ? ("미평가" as const)
                : obsScore100 >= 90
                  ? ("우수" as const)
                  : obsScore100 >= 80
                    ? ("양호" as const)
                    : obsScore100 >= 70
                      ? ("보통" as const)
                      : ("미흡" as const),
            observation:
              observation.score !== null
                ? `관찰일지 ${observation.score} / ${observation.maxScore}점 (평가 ${observation.evaluatedItemCount}/${observation.totalItemCount}항목)`
                : `일부 항목만 입력됨 (${observation.evaluatedItemCount}/${observation.totalItemCount}항목)`,
            action: "정차 위치·방향지시등·시선처리 항목 중 감점된 습관을 집중 연습하세요.",
          },
        ]
      : []),
  ];

  // 페이지 3~4: 10대 위험행동 이벤트만 표시 (최대 6개 카드, 페이지당 3개)
  const featuredEvents = report.events.slice(0, 6);
  const eventPages = chunk(featuredEvents, 3);

  const primaryScore = obsScore100 ?? report.metrics.smoothnessScore;
  const primaryScoreLabel =
    obsScore100 !== null ? "승객보호 관찰일지 환산" : "가감속 완만성 참고 지표";
  const primaryGrade =
    primaryScore === null
      ? "미평가"
      : primaryScore >= 90
        ? "우수"
        : primaryScore >= 80
          ? "양호"
          : primaryScore >= 70
            ? "보통"
            : "미흡";
  const primaryGradeColor = gradeColors(primaryGrade);

  const distKm = (report.metrics.totalDistanceM / 1000).toFixed(2);
  const limitLabel = report.defaultSpeedLimitKph
    ? `기본 ${report.defaultSpeedLimitKph} km/h`
    : "미설정 (상세구역 기준)";

  return (
    <Document title={tpl.title}>
      {/* ══ PAGE 1: 종합 결과 및 소견 + 핵심 영역별 평가 ══ */}
      <Page size="A4" style={s.page}>
        <PageTopBar label="종합 결과 리포트" />
        <Text style={s.mainTitle}>{tpl.title}</Text>
        <Text style={s.subTitle}>{tpl.subtitle}</Text>

        <View style={s.infoTable}>
          <View style={s.infoRow}>
            <Text style={s.infoLabel}>교육기수</Text>
            <Text style={s.infoValue}>{cohortLabel}</Text>
            <Text style={s.infoLabel}>교육생 번호</Text>
            <Text style={s.infoValueLast}>{studentNumber}</Text>
          </View>
          <View style={s.infoRow}>
            <Text style={s.infoLabel}>발급일시</Text>
            <Text style={s.infoValue}>{formatDateTime(report.issuedAt)}</Text>
            <Text style={s.infoLabel}>주행거리 · 시간</Text>
            <Text style={s.infoValueLast}>
              {distKm} km · {formatClock(report.metrics.durationSeconds)}
            </Text>
          </View>
          <View style={s.infoRowLast}>
            <Text style={s.infoLabel}>최고 · 평균 속도</Text>
            <Text style={s.infoValue}>
              {report.metrics.maxSpeedKph ?? "-"} km/h · {report.metrics.avgMovingSpeedKph ?? "-"} km/h
            </Text>
            <Text style={s.infoLabel}>제한속도 기준</Text>
            <Text style={s.infoValueLast}>{limitLabel}</Text>
          </View>
        </View>

        <SectionHeading num="01" title={tpl.sections.summary} />

        <View style={s.summaryGrid}>
          <View style={s.scoreCard}>
            <Text style={s.cardTinyLabel}>{primaryScoreLabel}</Text>
            <View style={s.bigScoreRow}>
              <Text style={s.bigScore}>
                {primaryScore !== null ? primaryScore.toFixed(1) : "-"}
              </Text>
              <Text style={s.bigScoreUnit}>/ 100점</Text>
              <Text
                style={[
                  s.gradeBadge,
                  { backgroundColor: primaryGradeColor.bg, color: primaryGradeColor.fg },
                ]}
              >
                {primaryGrade}
              </Text>
            </View>
            <Text style={{ fontSize: 7.2, color: C.muted, marginTop: 4 }}>
              10대 위험행동 {report.events.length}건 · 정차 {report.metrics.stopCount}회 · 최고 {report.metrics.maxSpeedKph ?? "-"}km/h
            </Text>
          </View>

          <View style={s.typeCard}>
            <Text style={s.cardTinyLabel}>운전행동 진단 요약</Text>
            <Text style={s.typeLabel}>{report.drivingType.label}</Text>
            <View style={s.tagRow}>
              <Text style={s.miniTag}>강점</Text>
              <Text style={s.miniTagText}>{report.drivingType.strength}</Text>
            </View>
            <View style={s.tagRow}>
              <Text style={[s.miniTag, { color: C.warnText }]}>보완</Text>
              <Text style={s.miniTagText}>{report.drivingType.improve}</Text>
            </View>
          </View>
        </View>

        {report.keyInsights.map((insight, idx) => (
          <View style={s.insightBox} key={idx}>
            <View style={s.insightIconWrap}>
              <Svg width="12" height="12" viewBox="0 0 24 24">
                {idx === 0 ? (
                  <Circle cx="12" cy="12" r="8" stroke={C.accent} strokeWidth="2.4" fill="none" />
                ) : (
                  <Path d="M5 12h14M13 6l6 6-6 6" stroke={C.primary} strokeWidth="2.4" fill="none" />
                )}
              </Svg>
            </View>
            <Text style={s.insightText}>{insight}</Text>
          </View>
        ))}

        <SectionHeading num="02" title={tpl.sections.domains} />

        <View style={s.table}>
          <View style={s.tableHeadRow}>
            <Text style={[s.thText, { width: "20%" }]}>영역 · 구분</Text>
            <Text style={[s.thText, { width: "16%" }]}>참고 점수</Text>
            <Text style={[s.thText, { width: "64%", textAlign: "left", paddingLeft: 8 }]}>
              관찰소견 및 실천방향
            </Text>
          </View>

          {allDomains.map((domain, idx) => {
            const gc = gradeColors(domain.grade);
            const isLast = idx === allDomains.length - 1;
            return (
              <View key={domain.id} style={isLast ? s.tableRowLast : s.tableRow}>
                <View style={{ width: "20%", alignItems: "center", paddingHorizontal: 4 }}>
                  <Text style={{ fontSize: 8.6, color: C.navy }}>{domain.label}</Text>
                  <Text style={{ fontSize: 6.8, color: C.muted }}>{domain.weightLabel}</Text>
                </View>

                <View style={{ width: "16%", alignItems: "center" }}>
                  <Text style={{ fontSize: 10.5, color: gc.fg }}>
                    {domain.score !== null ? domain.score.toFixed(1) : "미평가"}
                  </Text>
                  <Text style={{ fontSize: 6.8, color: gc.fg }}>{domain.grade}</Text>
                  <View style={s.progressTrack}>
                    <View
                      style={{
                        width: domain.score !== null ? `${Math.min(100, Math.max(4, domain.score))}%` : "0%",
                        height: 4,
                        backgroundColor: gc.bar,
                      }}
                    />
                  </View>
                </View>

                <View style={{ width: "64%", paddingHorizontal: 8 }}>
                  <Text style={{ fontSize: 7.7, color: C.text, marginBottom: 2 }}>
                    • 관찰소견: {domain.observation}
                  </Text>
                  <Text style={{ fontSize: 7.7, color: C.primary }}>
                    • 실천방향: {domain.action}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        <Text style={s.footnote}>
          등급 기준: 우수 ≥90 · 양호 ≥80 · 보통 ≥70 · 미흡 &lt;70 | {tpl.notices.score}
        </Text>
        <Footer evaluator={evaluatorName} />
      </Page>

      {/* ══ PAGE 2: 10대 위험운전행동 진단표 + 관찰일지 비교 분포 ══ */}
      <Page size="A4" style={s.page}>
        <PageTopBar label="10대 위험운전행동 및 세부지표" />

        <SectionHeading
          num="02"
          title="10대 위험운전행동 진단 결과"
          sub={`GPS 샘플 ${report.metrics.sampleCount}개 · 유효 위치 ${report.metrics.validGpsCount}개`}
        />

        <View style={s.table}>
          <View style={s.tableHeadRow}>
            <Text style={[s.thText, { width: "16%" }]}>위험행동</Text>
            <Text style={[s.thText, { width: "36%", textAlign: "left", paddingLeft: 6 }]}>판정 기준</Text>
            <Text style={[s.thText, { width: "10%" }]}>검출</Text>
            <Text style={[s.thText, { width: "14%" }]}>최대 측정치</Text>
            <Text style={[s.thText, { width: "10%" }]}>상태</Text>
            <Text style={[s.thText, { width: "14%" }]}>분석 근거</Text>
          </View>
          {report.risk10Summary.map((row, idx) => {
            const badge =
              row.status === "검출"
                ? { bg: C.dangerBg, fg: C.dangerText }
                : row.status === "판단보류"
                  ? { bg: "#F1F5F9", fg: "#64748B" }
                  : { bg: C.goodBg, fg: C.goodText };
            return (
              <View
                key={row.type}
                style={idx === report.risk10Summary.length - 1 ? s.tableRowLast : s.tableRow}
              >
                <Text style={{ width: "16%", fontSize: 7.8, color: C.navy, paddingLeft: 8 }}>
                  {row.label}
                </Text>
                <Text style={{ width: "36%", fontSize: 7.2, color: C.subtext, paddingLeft: 6 }}>
                  {row.criterion}
                </Text>
                <Text style={{ width: "10%", fontSize: 7.8, textAlign: "center" }}>
                  {row.status === "판단보류" ? "-" : `${row.count}건`}
                </Text>
                <Text style={{ width: "14%", fontSize: 7.5, textAlign: "center", color: C.text }}>
                  {row.maxMeasuredLabel}
                </Text>
                <View style={{ width: "10%", alignItems: "center" }}>
                  <Text
                    style={{
                      fontSize: 6.8,
                      paddingVertical: 1.5,
                      paddingHorizontal: 5,
                      borderRadius: 2,
                      backgroundColor: badge.bg,
                      color: badge.fg,
                    }}
                  >
                    {row.status}
                  </Text>
                </View>
                <Text style={{ width: "14%", fontSize: 6.8, textAlign: "center", color: C.muted }}>
                  {row.basisNote}
                </Text>
              </View>
            );
          })}
        </View>

        <SectionHeading
          num="02"
          title="승객보호 관찰일지 세부점수 및 기수 비교"
          sub={
            peerStats && peerStats.peerCount > 1
              ? `비교 대상: ${peerStats.cohortLabel} 총 ${peerStats.peerCount}명`
              : "단일 교육생 데이터 (엑셀 일괄 업로드 시 기수 분포가 표시됩니다)"
          }
        />

        {observation && observation.items.length > 0 ? (
          <View style={s.table}>
            <View style={s.tableHeadRow}>
              <Text style={[s.thText, { width: "38%", textAlign: "left", paddingLeft: 8 }]}>
                관찰 평가 항목
              </Text>
              <Text style={[s.thText, { width: "15%" }]}>내 점수 / 만점</Text>
              <Text style={[s.thText, { width: "22%" }]}>이 회차 점수 분포</Text>
              <Text style={[s.thText, { width: "13%" }]}>내 위치</Text>
              <Text style={[s.thText, { width: "12%" }]}>평균(환산)</Text>
            </View>
            {observation.items.map((item, idx) => {
              const peerItem = peerStats?.itemStats[idx];
              const score100 =
                item.score !== null && item.maxScore > 0
                  ? (item.score / item.maxScore) * 100
                  : null;
              return (
                <View
                  key={item.itemId}
                  style={idx === observation.items.length - 1 ? s.tableRowLast : s.tableRow}
                >
                  <Text style={{ width: "38%", fontSize: 7.9, color: C.text, paddingLeft: 8 }}>
                    {item.label}
                  </Text>
                  <Text style={{ width: "15%", fontSize: 8, textAlign: "center", color: C.navy }}>
                    {item.score !== null ? `${item.score} / ${item.maxScore}` : "미입력"}
                  </Text>
                  <View style={{ width: "22%", alignItems: "center" }}>
                    <HistogramBars
                      bins={peerItem?.histogram ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]}
                      highlightValue100={score100}
                    />
                  </View>
                  <Text style={{ width: "13%", fontSize: 7.4, textAlign: "center", color: C.primary }}>
                    {peerItem?.percentileTop != null
                      ? `상위 ${peerItem.percentileTop}%`
                      : "비교 없음"}
                  </Text>
                  <Text style={{ width: "12%", fontSize: 7.4, textAlign: "center", color: C.muted }}>
                    {peerItem?.mean100 != null ? `${peerItem.mean100}점` : "-"}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={[s.insightBox, { backgroundColor: "#F8FAFC", borderColor: C.border }]}>
            <Text style={s.insightText}>
              등록된 승객보호 관찰일지 엑셀 데이터가 없습니다. 진단지 생성 화면에서 9열 엑셀 파일을 업로드하면 항목별 점수와 기수 내 분포가 자동 표시됩니다.
            </Text>
          </View>
        )}

        <View style={{ marginTop: 12 }}>
          <Text style={{ fontSize: 8.5, color: C.navy, marginBottom: 4 }}>
            ■ 주행 통계 요약
          </Text>
          <View style={s.infoTable}>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>최대 가속도</Text>
              <Text style={s.infoValue}>
                {report.metrics.maxAccelKphPerSec !== null ? `+${report.metrics.maxAccelKphPerSec} (km/h)/s` : "-"}
              </Text>
              <Text style={s.infoLabel}>최대 감속도</Text>
              <Text style={s.infoValueLast}>
                {report.metrics.maxDecelKphPerSec !== null ? `${report.metrics.maxDecelKphPerSec} (km/h)/s` : "-"}
              </Text>
            </View>
            <View style={s.infoRowLast}>
              <Text style={s.infoLabel}>큰 속도변화 비율</Text>
              <Text style={s.infoValue}>{report.metrics.harshRatioPct}% (이동 시간 중)</Text>
              <Text style={s.infoLabel}>방향 산출 방식</Text>
              <Text style={s.infoValueLast}>
                {report.metrics.headingSource === "measured"
                  ? "센서 측정 방위각"
                  : report.metrics.headingSource === "gps-derived"
                    ? "GPS 궤적 방위각 추정"
                    : "산출 불가"}
              </Text>
            </View>
          </View>
        </View>

        <Text style={s.footnote}>
          • {report.limitations.slice(0, 3).join("\n• ")}
        </Text>
        <Footer evaluator={evaluatorName} />
      </Page>

      {/* ══ PAGES 3–4: 주요 구간 피드백 (오픈스트리트맵 + 속도 + 코칭) ══ */}
      {eventPages.length === 0 ? (
        <Page size="A4" style={s.page}>
          <PageTopBar label="주요 구간 피드백" />
          <SectionHeading num="03" title={tpl.sections.events} />
          <View style={s.insightBox}>
            <Text style={s.insightText}>
              이번 기록에서 10대 위험운전행동이 검출되지 않았습니다. 현재의 안정적인 속도 흐름을 유지하며 승하차 안전 확인을 지속하세요.
            </Text>
          </View>
          <Footer evaluator={evaluatorName} />
        </Page>
      ) : (
        eventPages.map((group, pageIdx) => (
          <Page key={`ev-page-${pageIdx}`} size="A4" style={s.page}>
            <PageTopBar label="주요 구간 피드백 및 일상 실천 안내" />
            <SectionHeading
              num="03"
              title={`${tpl.sections.events} (${pageIdx * 3 + 1}~${pageIdx * 3 + group.length} / 전체 ${featuredEvents.length}건)`}
              sub="오픈스트리트맵 경로 위 속도 표시 · 녹색(진입) / 적색·주황(발생) / 청색(진출)"
            />
            {group.map((event, idx) => (
              <EventCard
                key={`${event.sessionName}-${event.id}-${idx}`}
                event={event}
                index={pageIdx * 3 + idx}
              />
            ))}
            <Footer evaluator={evaluatorName} />
          </Page>
        ))
      )}

      {/* ══ PAGE 5: 맞춤형 버스 운행 코칭 ══ */}
      <Page size="A4" style={s.page}>
        <PageTopBar label="맞춤형 버스 운행 코칭" />
        <SectionHeading
          num="04"
          title={tpl.sections.coaching}
          sub="주행 데이터에서 확인된 핵심 보완 습관을 기준으로 구성한 실천 가이드"
        />

        {report.coachingCards.map((card) => (
          <View style={s.coachCard} key={card.id} wrap={false}>
            <View style={s.coachIconBox}>
              <CoachIcon type={card.iconType} />
            </View>
            <View style={s.coachBody}>
              <Text style={s.coachTitle}>{card.title}</Text>
              <View style={s.coachRow}>
                <Text style={s.coachRowLabel}>확인한 점</Text>
                <Text style={s.coachRowText}>{card.evidence}</Text>
              </View>
              <View style={s.coachRow}>
                <Text style={s.coachRowLabel}>다음 운행에서</Text>
                <Text style={s.coachRowText}>{card.nextAction}</Text>
              </View>
            </View>
          </View>
        ))}

        {report.zoneReviews.length > 0 && (
          <>
            <SectionHeading num="04" title={tpl.sections.zones} />
            {report.zoneReviews.slice(0, 3).map((zone, idx) => (
              <View
                key={`${zone.zoneName}-${idx}`}
                style={{
                  borderWidth: 0.7,
                  borderColor: C.border,
                  borderRadius: 4,
                  padding: 8,
                  marginBottom: 6,
                }}
              >
                <Text style={{ fontSize: 8.6, color: C.navy, marginBottom: 2 }}>
                  {zone.zoneName} · 최대 {zone.maxSpeedKph?.toFixed(1) ?? "-"} km/h
                </Text>
                <Text style={{ fontSize: 7.6, color: C.text }}>
                  • 개선: {zone.improvements.join(" ")}
                </Text>
                <Text style={{ fontSize: 7.6, color: C.primary }}>
                  • 실천: {zone.recommendedAction}
                </Text>
              </View>
            ))}
          </>
        )}

        <Footer evaluator={evaluatorName} />
      </Page>

      {/* ══ PAGE 6: 승객 관점 운행 피드백 & 교수 종합 의견 ══ */}
      <Page size="A4" style={s.page}>
        <PageTopBar label="승객 관점 운행 피드백 및 교수 의견" />
        <SectionHeading
          num="05"
          title={tpl.sections.passengers}
          sub={tpl.notices.passenger}
        />

        {report.passengerPersonas.map((p) => {
          const leftBg =
            p.persona === "고령자"
              ? C.elderBg
              : p.persona === "일반인"
                ? C.adultBg
                : C.childBg;
          return (
            <View style={s.personaCard} key={p.persona} wrap={false}>
              <View style={[s.personaLeft, { backgroundColor: leftBg }]}>
                <PersonaAvatar persona={p.persona} />
                <Text style={s.personaName}>{p.persona}</Text>
              </View>
              <View style={s.personaRight}>
                <Text style={s.personaHead}>{p.headline}</Text>
                <Text style={s.personaLine}>• 승객 특성: {p.trait}</Text>
                <Text style={s.personaLine}>• 운행 특성: {p.drivingPoint}</Text>
                <Text style={[s.personaLine, { color: C.navy }]}>
                  • 승객의 부탁: {p.requestQuote}
                </Text>
              </View>
            </View>
          );
        })}

        <SectionHeading
          num="05"
          title={tpl.sections.instructor}
          sub="관찰일지 엑셀 9열 원문 또는 직접 입력 의견"
        />

        {instructorOpinions.length === 0 ? (
          <View style={s.opinionBox}>
            <Text style={{ fontSize: 8, color: C.muted }}>
              등록된 교수 의견이 없습니다.
            </Text>
          </View>
        ) : (
          instructorOpinions.map((opinion, idx) => (
            <View style={[s.opinionBox, { marginBottom: 8 }]} key={idx}>
              <Text style={{ fontSize: 7.4, color: C.muted, marginBottom: 4 }}>
                {opinion.evaluatorName ? `평가자: ${opinion.evaluatorName}  ·  ` : ""}
                기록일시: {formatDateTime(opinion.evaluatedAt)}
              </Text>
              <Text style={{ fontSize: 8.4, lineHeight: 1.58, color: C.text }}>
                {opinion.text}
              </Text>
            </View>
          ))
        )}

        <Text style={s.footnote}>
          ※ 본 결과지는 스마트폰 GPS 측정치와 승객보호 관찰일지를 바탕으로 생성된 교육 피드백 참고 자료입니다. 실제 도로 환경, 기상 조건 및 차량 DTG·OBD 기록과 함께 종합 검토하세요.
        </Text>
        <Footer evaluator={evaluatorName} />
      </Page>
    </Document>
  );
}