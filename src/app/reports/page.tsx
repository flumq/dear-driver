"use client";

import { useState } from "react";

import ReportNav from "@/components/reports/ReportNav";

export default function StudentReportPage() {
  const [educationNumber, setEducationNumber] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function downloadReport() {
    setBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/reports/download", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          educationNumber,
          accessCode,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error ?? "다운로드 실패");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "개인별-운전행동-결과지.pdf";
      anchor.click();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("PDF를 다운로드했습니다.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "다운로드 중 오류가 발생했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="independent-analysis">
      <ReportNav current="/reports" />
      <section className="card">
        <h1>내 운전행동 결과지</h1>

        <p className="muted">
          교육번호와 개별 안내받은 조회코드를 입력하세요.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            downloadReport();
          }}
        >
          <div className="caution-form-grid">
            <label>
              교육번호
              <input
                required
                value={educationNumber}
                onChange={(event) =>
                  setEducationNumber(event.target.value)
                }
                placeholder="예: 2026-버스-29-007"
              />
            </label>

            <label>
              개인 조회코드
              <input
                required
                type="password"
                value={accessCode}
                onChange={(event) =>
                  setAccessCode(event.target.value)
                }
                autoComplete="off"
              />
            </label>
          </div>

          <button
            className="button primary"
            disabled={busy}
            type="submit"
          >
            {busy ? "PDF 생성 중..." : "내 PDF 다운로드"}
          </button>

          <p role="status">{message}</p>
        </form>
      </section>
    </main>
  );
}