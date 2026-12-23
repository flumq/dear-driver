"use client";

import { useEffect, useState } from "react";
import type { DiagnosticRequest } from "@/lib/assessment/identity";

export default function DiagnoseButton({
  request,
}: {
  request: DiagnosticRequest;
}) {
  const [busy, setBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  async function createPdf(preview: boolean) {
    const response = await fetch(
      `/api/reports/preview${preview ? "?preview=true" : ""}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request),
      },
    );

    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || "PDF 생성 실패");
    }

    if (
      !response.headers
        .get("Content-Type")
        ?.includes("application/pdf")
    ) {
      throw new Error("서버가 PDF가 아닌 응답을 반환했습니다.");
    }

    return response.blob();
  }

  async function previewPdf() {
    setPreviewBusy(true);
    setError("");

    try {
      const blob = await createPdf(true);
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return nextUrl;
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "PDF 미리보기 오류");
    } finally {
      setPreviewBusy(false);
    }
  }

  async function downloadPdf() {
    setBusy(true);
    setError("");

    try {
      const blob = await createPdf(false);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download =
        `${request.student.cohortId}-${request.student.studentNumber}-진단지.pdf`;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "진단지 생성 오류",
      );
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || previewBusy ||
    !request.student.cohortId ||
    !request.student.studentNumber ||
    request.sources.length === 0;

  return (
    <div>
      <div className="map-toolbar">
        <button
          type="button"
          className="button secondary"
          onClick={previewPdf}
          disabled={disabled}
        >
          {previewBusy ? "미리보기 생성 중..." : "PDF 미리보기"}
        </button>

        <button
          type="button"
          className="button primary"
          onClick={downloadPdf}
          disabled={disabled}
        >
          {busy ? "PDF 생성 중..." : "진단지 PDF 발급"}
        </button>
      </div>

      {previewUrl && (
        <section className="pdf-preview-panel">
          <div className="card-heading">
            <div>
              <h3>PDF 미리보기</h3>
              <p className="muted">오픈스트리트맵 지도와 10대 위험행동 진단 내용을 확인한 뒤 발급하세요.</p>
            </div>
            <button
              type="button"
              className="button secondary"
              onClick={() => setPreviewUrl("")}
            >
              미리보기 닫기
            </button>
          </div>
          <iframe
            title="진단지 PDF 미리보기"
            src={previewUrl}
            className="pdf-preview-frame"
          />
        </section>
      )}

      {error && <p role="alert" style={{ color: "#b42318", fontWeight: 600 }}>{error}</p>}
    </div>
  );
}