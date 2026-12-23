import { access } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";

import { renderToBuffer } from "@react-pdf/renderer";

import DiagnosticPdf from "@/components/reports/DiagnosticPdf";
import { buildDiagnosticReport } from "@/lib/reports/build-report";
import type { DiagnosticRequest } from "@/lib/assessment/identity";
import { createRiskMapDataUrl } from "@/lib/report-map";

export async function POST(request: Request) {
  // 관리자 인증을 연결하기 전에는 운영 환경 사용 차단
  if (process.env.NODE_ENV === "production") {
    return Response.json(
      { error: "운영 환경에서는 관리자 인증 연결 후 사용하세요." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json() as DiagnosticRequest;

    if (
      !body.student?.cohortId?.trim() ||
      !body.student?.studentNumber?.trim() ||
      !Array.isArray(body.sources) ||
      !Array.isArray(body.zones)
    ) {
      return Response.json(
        { error: "교육기수·교육생번호·입력 자료를 확인하세요." },
        { status: 400 },
      );
    }

    const fontPath = path.join(
      process.cwd(),
      "public/fonts/NotoSansKR-Regular.ttf",
    );

    try {
      await access(fontPath);
    } catch {
      return Response.json(
        { error: "한글 PDF 폰트 파일이 없습니다." },
        { status: 500 },
      );
    }

    const report = buildDiagnosticReport(body);

    const featured = [
      ...report.driving.events,
      ...report.driving.comfortEvents.slice(
        0,
        Math.max(0, 6 - report.driving.events.length),
      ),
    ].slice(0, 6);

    await Promise.all(
      featured.map(async (event) => {
        event.mapDataUrl =
          (await createRiskMapDataUrl(event.clipSamples, event.name, {
            severity: event.severity,
            routeContext: report.driving.allRoutePoints,
          })) ?? undefined;
      }),
    );

    const buffer = await renderToBuffer(
      createElement(DiagnosticPdf, { data: report }) as Parameters<
        typeof renderToBuffer
      >[0],
    );

    const preview = new URL(request.url).searchParams.get("preview") === "true";

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          `${preview ? "inline" : "attachment"}; filename="diagnostic-report.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[PDF_PREVIEW_ERROR]", error);

    return Response.json(
      {
        error: error instanceof Error
          ? error.message
          : "PDF 생성에 실패했습니다.",
      },
      { status: 500 },
    );
  }
}