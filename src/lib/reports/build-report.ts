import {
  studentKey,
  type DiagnosticReport,
  type DiagnosticRequest,
} from "@/lib/assessment/identity";

import { buildDrivingReport } from "@/lib/report-builder";

export function buildDiagnosticReport(
  input: DiagnosticRequest,
): DiagnosticReport {
  const selectedKey = studentKey(input.student);

  if (
    input.sources.some(
      (source) => studentKey(source.student) !== selectedKey,
    )
  ) {
    throw new Error("다른 교육생의 자료가 섞여 있습니다.");
  }

  const drivingSources = input.sources.filter(
    (source) => source.kind === "driving-json",
  );

  const observationSources = input.sources.filter(
    (source) => source.kind === "observation",
  );

  const items = observationSources.flatMap(
    (source) => source.data.items,
  );

  const evaluated = items.filter(
    (item) => item.score !== null,
  );

  const driving = buildDrivingReport({
    educationNumber:
      `${input.student.cohortId} / ${input.student.studentNumber}`,
    studentName: input.student.studentName || "",

    measurements: drivingSources.map(
      (source) => source.data,
    ),

    zones: input.zones,
    defaultSpeedLimitKph: input.defaultSpeedLimitKph,
  });

  const evaluatedAt =
    observationSources.find((s) => s.data.evaluatedAt)?.data.evaluatedAt ?? null;

  return {
    schemaVersion: "diagnostic-report-1",
    analysisVersion: "GLOBAL-10F-01",

    student: input.student,
    driving,

    observation: {
      score:
        items.length > 0 && evaluated.length === items.length
          ? evaluated.reduce(
              (sum, item) => sum + item.score!,
              0,
            )
          : null,

      maxScore: items.reduce(
        (sum, item) => sum + item.maxScore,
        0,
      ),

      evaluatedItemCount: evaluated.length,
      totalItemCount: items.length,
      evaluatedAt,
      items: items.map((item) => ({
        itemId: item.itemId,
        label: item.label,
        score: item.score,
        maxScore: item.maxScore,
      })),
    },

    peerStats: input.peerStats ?? null,

    instructorOpinions: observationSources
      .filter(
        (source) =>
          source.data.instructorComment.trim().length > 0,
      )
      .map((source) => ({
        evaluatedAt: source.data.evaluatedAt,
        evaluatorName: source.data.evaluatorName,
        text: source.data.instructorComment,
      })),
  };
}