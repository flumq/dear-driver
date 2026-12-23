"use client";

import { useState } from "react";

import ReportNav from "@/components/reports/ReportNav";

type Row = {
  file: File;
  educationNumber: string;
  studentName: string;
};

type Issued = {
  educationNumber: string;
  studentName: string;
  accessCode: string;
  expiresAt: string;
};

export default function ReportAdminPage() {
  const [adminKey, setAdminKey] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [defaultLimit, setDefaultLimit] = useState("");
  const [message, setMessage] = useState("");
  const [issued, setIssued] = useState<Issued[]>([]);
  const [busy, setBusy] = useState(false);

  async function issueReports() {
    setBusy(true);
    setMessage("");
    setIssued([]);

    try {
      const form = new FormData();

      rows.forEach((row) => {
        form.append("files", row.file);
      });

      form.append(
        "rows",
        JSON.stringify(
          rows.map((row) => ({
            educationNumber: row.educationNumber,
            studentName: row.studentName,
          })),
        ),
      );

      form.append("defaultLimit", defaultLimit);

      // 앞서 만든 /analysis 페이지의 상세구역 설정 사용
      form.append(
        "zones",
        localStorage.getItem(
          "dear-driver-independent-zones-v1",
        ) ?? "[]",
      );

      const response = await fetch("/api/reports/issue", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminKey}`,
        },
        body: form,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "발급 실패");
      }

      setIssued(data.issued);
      setMessage(
        "발급했습니다. 조회코드는 교육생별로 안전하게 전달하세요.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "발급 오류",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="independent-analysis">
      <ReportNav current="/reports/admin" />
      <section className="card">
        <h1>교육생별 PDF 리포트 발급</h1>

        <div className="caution-form-grid">
          <label>
            관리자 키
            <input
              type="password"
              value={adminKey}
              onChange={(event) => setAdminKey(event.target.value)}
              autoComplete="off"
            />
          </label>

          <label>
            기본 제한속도 — 선택
            <input
              type="number"
              min="1"
              value={defaultLimit}
              onChange={(event) =>
                setDefaultLimit(event.target.value)
              }
            />
          </label>

          <label>
            JSON 파일 여러 개 선택
            <input
              type="file"
              multiple
              accept=".json,application/json"
              onChange={(event) => {
                setRows(
                  Array.from(event.target.files ?? []).map((file) => ({
                    file,
                    educationNumber: "",
                    studentName: "",
                  })),
                );
              }}
            />
          </label>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>파일</th>
                <th>교육번호</th>
                <th>이름</th>
              </tr>
            </thead>

            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.file.name}-${index}`}>
                  <td>{row.file.name}</td>

                  <td>
                    <input
                      value={row.educationNumber}
                      onChange={(event) =>
                        setRows((previous) =>
                          previous.map((item, itemIndex) =>
                            itemIndex === index
                              ? {
                                  ...item,
                                  educationNumber: event.target.value,
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </td>

                  <td>
                    <input
                      value={row.studentName}
                      onChange={(event) =>
                        setRows((previous) =>
                          previous.map((item, itemIndex) =>
                            itemIndex === index
                              ? {
                                  ...item,
                                  studentName: event.target.value,
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          className="button primary"
          disabled={
            busy ||
            rows.length === 0 ||
            rows.some(
              (row) =>
                !row.educationNumber.trim() ||
                !row.studentName.trim(),
            )
          }
          onClick={issueReports}
        >
          {busy ? "분석·발급 중..." : "개인별 리포트 발급"}
        </button>

        <p className="helper-text">
          같은 교육번호의 파일은 이번 요청 내에서 합쳐집니다.
          기존 교육번호로 재발급하면 이전 리포트와 조회코드는 교체됩니다.
        </p>

        <p role="status">{message}</p>
      </section>

      {issued.length > 0 && (
        <section className="card">
          <h2>개인별 조회 정보</h2>

          <p className="helper-text">
            조회코드는 한 번만 표시됩니다.
            전체 목록을 교육생 단체방에 공유하지 마세요.
          </p>

          {issued.map((item) => (
            <div className="saved-section" key={item.educationNumber}>
              <strong>
                {item.studentName} · {item.educationNumber}
              </strong>
              <p>개인 조회코드: {item.accessCode}</p>
              <p>다운로드 페이지: /reports</p>
              <p>만료일: {item.expiresAt}</p>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}