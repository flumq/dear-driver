import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import AssessmentWorkspaceProvider from "@/components/AssessmentWorkspaceProvider";

export const metadata: Metadata = {
  title: "Dear Driver | 운전행동 분석",
  description: "차량 측정 데이터 관리 및 운전행동 분석 플랫폼",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>
        <AssessmentWorkspaceProvider>{children}</AssessmentWorkspaceProvider>
      </body>
    </html>
  );
}