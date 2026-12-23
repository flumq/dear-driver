import path from "node:path";

import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
  Image,
} from "@react-pdf/renderer";

import type { DiagnosticReport } from "@/lib/assessment/identity";
import type { DrivingReportData } from "@/lib/report-builder";
import { reportTemplate as template } from "@/lib/reports/report-template";

Font.register({
  family: "ReportKR",
  src: path.join(
    process.cwd(),
    "public/fonts/NotoSansKR-Regular.ttf",
  ),
});

const styles = StyleSheet.create({
  page: {
    padding: 34,
    paddingBottom: 52,
    fontFamily: "ReportKR",
    fontSize: 9,
    lineHeight: 1.65,
    color: template.colors.text,
  },

  title: {
    fontSize: 19,
    textAlign: "center",
    marginBottom: 20,
  },

  heading: {
    marginTop: 16,
    marginBottom: 9,
    padding: 7,
    backgroundColor: template.colors.light,
    color: template.colors.primary,
    fontSize: 12,
  },

  box: {
    borderWidth: 1,
    borderColor: template.colors.border,
    padding: 11,
    marginBottom: 10,
  },

  paragraph: {
    marginBottom: 6,
  },

  muted: {
    color: "#687D92",
    fontSize: 8,
  },

  mapLabel: {
    fontSize: 7,
    color: "#52667a",
  },

  footer: {
    position: "absolute",
    bottom: 22,
    left: 34,
    right: 34,
    fontSize: 8,
    color: "#687D92",
  },
});

function time(value: string) {
  return new Date(value).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
  });
}

function RiskRouteMap({
  mapDataUrl,
}: {
  mapDataUrl?: string;
}) {
  if (!mapDataUrl) {
    return <Text style={styles.muted}>지도 타일을 불러오지 못한 구간입니다.</Text>;
  }

  return (
    <View>
      <Image
        src={mapDataUrl}
        style={{ width: 480, height: 188, objectFit: "cover" }}
      />
      <Text style={styles.mapLabel}>지도 위 원형 마커와 숫자는 해당 위치의 기록 속도입니다.</Text>
      <Text style={styles.mapLabel}>© OpenStreetMap 기여자</Text>
    </View>
  );
}

function Footer() {
  return (
    <Text
      fixed
      style={styles.footer}
      render={({ pageNumber, totalPages }) =>
        `${template.notices.footer} · ${pageNumber}/${totalPages}`
      }
    />
  );
}

export default function DiagnosticPdf({
  data,
}: {
  data: DiagnosticReport | DrivingReportData;
}) {
  const diagnostic = "driving" in data;
  const report = diagnostic ? data.driving : data;
  const student = diagnostic
    ? data.student
    : {
        cohortId: data.cohortLabel ?? "미등록",
        studentNumber: data.studentNumber ?? "미등록",
        studentName: data.studentName,
      };
  const instructorOpinions = diagnostic
    ? data.instructorOpinions
    : typeof data.instructorComment === "string" && data.instructorComment.trim()
      ? [{
          evaluatedAt: null,
          evaluatorName: data.evaluatorName ?? null,
          text: data.instructorComment,
        }]
      : [];

  return (
    <Document title={template.title}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{template.title}</Text>

        <View style={styles.box}>
          <Text>교육기수: {student.cohortId}</Text>
          <Text>교육생번호: {student.studentNumber}</Text>
          <Text>교육생: {student.studentName || "미등록"}</Text>
          <Text>발급일: {time(report.issuedAt)}</Text>
        </View>

        <Text style={styles.heading}>
          {template.sections.events}
        </Text>

        {report.events.length === 0 && (
          <Text>
            검사 가능한 범위에서 위험운전 후보가 검출되지 않았습니다.
            모든 항목의 정상 판정을 의미하지 않습니다.
          </Text>
        )}

        {report.events.map((event, index) => (
          <View
            key={`${event.sessionName}-${event.id}-${index}`}
            style={styles.box}
          >
            <Text>{index + 1}. {event.name} 후보</Text>
            <Text style={styles.heading}>위반 구간 지도와 속도</Text>
            <RiskRouteMap mapDataUrl={event.mapDataUrl} />

            <Text style={styles.heading}>다음에는 이렇게 해보세요</Text>
            <Text>{event.improvementAdvice}</Text>
          </View>
        ))}

        <Footer />
      </Page>

      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{template.sections.zones}</Text>

        {report.zoneReviews.length === 0 && (
          <Text>
            분석 가능한 사전 설정 구역 통과 기록이 없습니다.
          </Text>
        )}

        {report.zoneReviews.map((zone, index) => (
          <View style={styles.box} key={index}>
            <Text>{index + 1}. {zone.zoneName}</Text>
            <Text style={styles.muted}>기록: {zone.sessionName}</Text>

            <Text>
              최대 관측 차속: {zone.maxSpeedKph === null
                ? "미수신"
                : `${zone.maxSpeedKph.toFixed(1)}km/h`}
            </Text>

            <Text style={styles.heading}>관측된 긍정 항목</Text>
            {zone.strengths.map((text, itemIndex) => (
              <Text style={styles.paragraph} key={itemIndex}>
                • {text}
              </Text>
            ))}

            <Text style={styles.heading}>검토·개선할 항목</Text>
            {zone.improvements.map((text, itemIndex) => (
              <Text style={styles.paragraph} key={itemIndex}>
                • {text}
              </Text>
            ))}

            <Text style={styles.heading}>다음 통과 시 실천 방법</Text>
            <Text>{zone.recommendedAction}</Text>
          </View>
        ))}

        <Footer />
      </Page>

      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{template.sections.passengers}</Text>
        <Text style={styles.muted}>{template.notices.passenger}</Text>

        {report.passengerAdvice.map((text, index) => (
          <View style={styles.box} key={index}>
            <Text>{text}</Text>
          </View>
        ))}

        <Footer />
      </Page>

      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{template.sections.instructor}</Text>

        <Text style={styles.muted}>
          아래 의견은 관찰평가에 입력된 교수 의견 원문입니다.
          자동 분석 소견과 구분합니다.
        </Text>

        {instructorOpinions.length === 0 ? (
          <View style={styles.box}>
            <Text>등록된 교수 의견이 없습니다.</Text>
          </View>
        ) : (
          instructorOpinions.map((opinion, index) => (
            <View style={styles.box} key={index}>
              <Text>
                평가자: {opinion.evaluatorName || "미등록"}
              </Text>
              <Text>
                평가일: {opinion.evaluatedAt
                  ? time(opinion.evaluatedAt)
                  : "미등록"}
              </Text>
              <Text style={styles.paragraph}>{opinion.text}</Text>
            </View>
          ))
        )}

        <Footer />
      </Page>
    </Document>
  );
}