"use client";

import ReportNav from "@/components/reports/ReportNav";
import UnifiedCourseZoneEditor from "@/components/UnifiedCourseZoneEditor";

export default function AnalysisPage() {
  return (
    <main className="independent-analysis">
      <header>
        <p className="eyebrow">UNIFIED COURSE &amp; CAUTION ZONE EDITOR</p>
        <h1>코스·주의시설 통합 설정</h1>
        <p className="muted">
          코스 구간(선)과 주의시설(정류장·정지선·보호구역 등 원형 구역)을 한 지도에서 함께 관리합니다.
          설정은 데이터 입력 및 진단하기 화면과 실시간으로 연결됩니다.
        </p>
        <ReportNav current="/analysis" />
      </header>

      <UnifiedCourseZoneEditor />
    </main>
  );
}