export const reportTemplate = {
  title: "개인별 운전행동 종합결과지",

  sections: {
    summary: "01. 종합 결과 및 소견",
    events: "02. 위험운전 후보 발생 내역",
    zones: "03. 주요 구간 피드백 및 실천 안내",
    passengers: "04. 승객 관점 운행 안내",
    instructor: "05. 교수 종합 의견",
  },

  notices: {
    score:
      "종합점수는 평가 기준과 가중치 확정 전이므로 산출하지 않았습니다.",
    passenger:
      "실제 승객 진술이 아닌 측정 결과 기반 교육 안내입니다.",
    footer:
      "교육 참고용 분석 결과 · 법규 위반 또는 안전성 확정 자료 아님",
  },

  colors: {
    text: "#20334A",
    primary: "#245C8B",
    border: "#CBD9E6",
    light: "#EDF4F8",
  },
};