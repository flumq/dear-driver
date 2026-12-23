import { createHash, timingSafeEqual } from "node:crypto";
import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";

import { prisma } from "@/lib/prisma";
import DrivingReportPdf from "@/components/DrivingReportPdf";
import type { DrivingReportData } from "@/lib/report-builder";

export const runtime = "nodejs";

function hash(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    if (
      typeof body.educationNumber !== "string" ||
      typeof body.accessCode !== "string" ||
      body.educationNumber.length > 80 ||
      body.accessCode.length > 200
    ) {
      return Response.json(
        { error: "조회 정보를 확인해주세요." },
        { status: 400 },
      );
    }

    const record = await prisma.drivingReport.findUnique({
      where: {
        educationNumber: body.educationNumber.trim(),
      },
    });

    const valid =
      record &&
      record.expiresAt > new Date() &&
      timingSafeEqual(
        hash(body.accessCode.trim()),
        Buffer.from(record.accessCodeHash, "hex"),
      );

    if (!valid || !record) {
      return Response.json(
        { error: "조회 정보가 일치하지 않거나 조회 기간이 만료되었습니다." },
        { status: 401 },
      );
    }

    const data = JSON.parse(
      record.payloadJson,
    ) as DrivingReportData;

    const buffer = await renderToBuffer(
      createElement(DrivingReportPdf, { data }) as Parameters<typeof renderToBuffer>[0],
    );

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="driving-report.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json(
      { error: "PDF 생성 중 오류가 발생했습니다." },
      { status: 500 },
    );
  }
}