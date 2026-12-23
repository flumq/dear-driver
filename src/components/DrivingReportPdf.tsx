import path from "node:path";

import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import type { DrivingReportData } from "@/lib/report-builder";

Font.register({
  family: "ReportKorean",
  src: path.join(
    process.cwd(),
    "public/fonts/NotoSansKR-Regular.ttf",
  ),
});

const styles = StyleSheet.create({
  page: {
    paddingTop: 48,
    paddingHorizontal: 34,
    paddingBottom: 50,
    fontFamily: "ReportKorean",
    fontSize: 10,
    lineHeight: 1.6,
    color: "#20334a",
  },

  runningHeader: {
    position: "absolute",
    top: 18,
    left: 34,
    right: 34,
    fontSize: 8,
    color: "#6d7c8e",
  },

  title: {
    fontSize: 20,
    marginBottom: 18,
  },

  sectionTitle: {
    fontSize: 13,
    marginTop: 18,
    marginBottom: 10,
    color: "#164f85",
  },

  box: {
    borderWidth: 1,
    borderColor: "#d4dfeb",
    borderRadius: 4,
    padding: 12,
    marginBottom: 10,
  },

  label: {
    color: "#60758d",
    fontSize: 9,
  },

  body: {
    marginBottom: 6,
  },

  footer: {
    position: "absolute",
    bottom: 22,
    left: 34,
    right: 34,
    fontSize: 8,
    color: "#6d7c8e",
  },
});

function timeLabel(value: string) {
  return new Date(value).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
  });
}

function identityLine(data: DrivingReportData) {
  if (data.cohortLabel && data.studentNumber) {
    return `${data.cohortLabel} · 교육생번호 ${data.studentNumber}`;
  }

  return data.educationNumber;
}

function SheetChrome({ data }: { data: DrivingReportData }) {
  return (
    <>
      <Text style={styles.runningHeader} fixed>
        {identityLine(data)}
      </Text>
      <Text
        style={styles.footer}
        fixed
        render={({ pageNumber, totalPages }) =>
          `${pageNumber} / ${totalPages} · 같은 교육생의 진단지 · 개발용 교육 참고 자료`
        }
      />
    </>
  );
}

export default function DrivingReportPdf({
  data,
}: {
  data: DrivingReportData;
}) {
  return (
    <Document
      title={
        data.cohortLabel && data.studentNumber
          ? `${data.cohortLabel} ${data.studentNumber} 진단지`
          : `${data.educationNumber} 운전행동 결과지`
      }
    >
      <Page size="A4" style={styles.page}>
        <SheetChrome data={data} />
        <Text style={styles.title}>개인별 운전행동 분석 결과지</Text>

        <View style={styles.box}>
          {data.cohortLabel && data.studentNumber ? (
            <>
              <Text>교육기수: {data.cohortLabel}</Text>
              <Text>교육생번호: {data.studentNumber}</Text>
            </>
          ) : (
            <Text>교육번호: {data.educationNumber}</Text>
          )}
          {data.studentName ? <Text>교육생: {data.studentName}</Text> : null}
          <Text>발급 일시: {timeLabel(data.issuedAt)}</Text>
          <Text>
            분석 기록: {data.recordCount}개 / 샘플: {data.sampleCount}개
          </Text>
          <Text>종합점수: 미산출</Text>
        </View>

        <Text style={styles.sectionTitle}>01. 종합 결과</Text>
        <Text>{data.summary}</Text>

        <Text style={styles.sectionTitle}>02. 위험운전 후보 발생 내역</Text>

        {data.events.length === 0 && (
          <Text>
            검사 가능한 범위에서 후보가 검출되지 않았습니다.
            전체 항목의 정상 판정을 의미하지 않습니다.
          </Text>
        )}

        {data.events.map((event, index) => (
          <View style={styles.box} key={`${event.sessionName}-${event.id}`}>
            <Text>{index + 1}. {event.name} 후보</Text>
            <Text style={styles.label}>기록: {event.sessionName}</Text>
            <Text>시작: {timeLabel(event.startedAt)}</Text>
            <Text>종료: {timeLabel(event.endedAt)}</Text>
            <Text>
              최대 기록값: {event.peakValue} {event.unit}
            </Text>
            <Text>
              위치: {event.position
                ? `${event.position.lat.toFixed(7)}, ${event.position.lng.toFixed(7)}`
                : "확인 불가"}
            </Text>
            <Text>
              관련 구역: {event.relatedPlaces.join(", ") || "별도 설정 없음"}
            </Text>
            <Text>{event.description}</Text>
          </View>
        ))}

      </Page>

      <Page size="A4" style={styles.page}>
        <SheetChrome data={data} />
        <Text style={styles.title}>사전 설정 구역 통과 피드백</Text>

        {data.zoneReviews.length === 0 && (
          <Text>
            분석 가능한 상세구역 통과 기록이 없습니다.
            구역 설정 여부와 GPS 정확도를 확인하세요.
          </Text>
        )}

        {data.zoneReviews.map((review, index) => (
          <View style={styles.box} key={`${review.sessionName}-${index}`}>
            <Text>{index + 1}. {review.zoneName}</Text>
            <Text style={styles.label}>기록: {review.sessionName}</Text>

            <Text>
              관측 샘플: {review.sampleCount}개
            </Text>

            <Text>
              최대 차속: {review.maxSpeedKph === null
                ? "미수신"
                : `${review.maxSpeedKph.toFixed(1)}km/h`}
            </Text>

            <Text>
              표본 평균 차속: {review.meanSpeedKph === null
                ? "미수신"
                : `${review.meanSpeedKph.toFixed(1)}km/h`}
            </Text>

            <Text style={styles.sectionTitle}>관측된 긍정 항목</Text>
            {review.strengths.map((text, itemIndex) => (
              <Text style={styles.body} key={itemIndex}>• {text}</Text>
            ))}

            <Text style={styles.sectionTitle}>검토·개선할 항목</Text>
            {review.improvements.map((text, itemIndex) => (
              <Text style={styles.body} key={itemIndex}>• {text}</Text>
            ))}

            <Text style={styles.sectionTitle}>다음 통과 시 실천 방법</Text>
            <Text>{review.recommendedAction}</Text>
          </View>
        ))}

      </Page>

      <Page size="A4" style={styles.page}>
        <SheetChrome data={data} />
        <Text style={styles.title}>승객 관점 운행 안내</Text>

        {data.passengerAdvice.map((text, index) => (
          <View style={styles.box} key={index}>
            <Text>{text}</Text>
          </View>
        ))}

        <Text style={styles.sectionTitle}>분석 범위와 제한</Text>

        {data.limitations.map((text, index) => (
          <Text style={styles.body} key={index}>• {text}</Text>
        ))}

        {typeof data.instructorComment === "string" && (
          <>
            <Text style={styles.sectionTitle}>교수 의견</Text>
            {data.evaluatorName ? (
              <Text>평가자: {data.evaluatorName}</Text>
            ) : null}
            <Text>
              {data.instructorComment.trim()
                ? data.instructorComment
                : "입력된 교수 의견이 없습니다."}
            </Text>
          </>
        )}
      </Page>
    </Document>
  );
}