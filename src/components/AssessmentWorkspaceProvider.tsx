"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type { CourseSection, Measurement } from "@/lib/driving";
import type { DetailZone } from "@/lib/global-risk-analysis";
import type { ImportedSession } from "@/lib/smartphone-import";
import type { ParsedExcelObservation } from "@/lib/assessment/excel-import";

const COURSE_STORAGE_KEY = "dear-driver-settings-v1";
const ZONE_STORAGE_KEY = "dear-driver-independent-zones-v1";

const VALID_ZONE_TYPES: DetailZone["type"][] = [
  "bus-stop",
  "stop-line",
  "school-zone",
  "construction",
  "roundabout",
  "other",
];

function isValidSection(value: unknown): value is CourseSection {
  if (typeof value !== "object" || value === null) return false;
  const s = value as Partial<CourseSection>;
  return (
    typeof s.id === "string" &&
    typeof s.name === "string" &&
    typeof s.widthM === "number" &&
    Number.isFinite(s.widthM) &&
    s.widthM > 0 &&
    typeof s.speedReferenceKph === "number" &&
    Number.isFinite(s.speedReferenceKph) &&
    s.speedReferenceKph > 0 &&
    typeof s.enabled === "boolean" &&
    Array.isArray(s.points) &&
    s.points.length >= 2
  );
}

function isValidZone(value: unknown): value is DetailZone {
  if (!value || typeof value !== "object") return false;
  const z = value as Partial<DetailZone>;
  return (
    typeof z.id === "string" &&
    typeof z.name === "string" &&
    z.name.trim().length > 0 &&
    typeof z.type === "string" &&
    VALID_ZONE_TYPES.includes(z.type as DetailZone["type"]) &&
    typeof z.lat === "number" &&
    Number.isFinite(z.lat) &&
    Math.abs(z.lat) <= 90 &&
    typeof z.lng === "number" &&
    Number.isFinite(z.lng) &&
    Math.abs(z.lng) <= 180 &&
    typeof z.radiusM === "number" &&
    Number.isFinite(z.radiusM) &&
    z.radiusM > 0 &&
    (z.speedLimitKph === null ||
      (typeof z.speedLimitKph === "number" &&
        Number.isFinite(z.speedLimitKph) &&
        z.speedLimitKph > 0)) &&
    typeof z.stopRequired === "boolean" &&
    typeof z.stopSpeedThresholdKph === "number" &&
    Number.isFinite(z.stopSpeedThresholdKph) &&
    z.stopSpeedThresholdKph >= 0 &&
    typeof z.minimumStopSeconds === "number" &&
    Number.isFinite(z.minimumStopSeconds) &&
    z.minimumStopSeconds > 0 &&
    typeof z.note === "string" &&
    (z.shape === undefined || z.shape === "circle" || z.shape === "line") &&
    (z.shape !== "line" ||
      (Array.isArray(z.points) &&
        z.points.length >= 2 &&
        z.points.every(
          (pt) =>
            pt &&
            typeof pt.lat === "number" &&
            Number.isFinite(pt.lat) &&
            Math.abs(pt.lat) <= 90 &&
            typeof pt.lng === "number" &&
            Number.isFinite(pt.lng) &&
            Math.abs(pt.lng) <= 180,
        )))
  );
}

type WorkspaceContextValue = {
  // 업로드된 주행 GPS 기록 (데이터 입력 <-> 진단하기 <-> 코스·주의시설 설정 실시간 공유)
  drivingSessions: ImportedSession[];
  setDrivingSessions: (sessions: ImportedSession[]) => void;
  addDrivingSessions: (sessions: ImportedSession[]) => void;
  activeSessionIndex: number;
  setActiveSessionIndex: (index: number) => void;
  activeMeasurement: Measurement | null;

  // 관찰일지 엑셀 일괄 데이터 (수동 입력 제거, 엑셀 전용)
  excelRows: ParsedExcelObservation[];
  setExcelRows: (rows: ParsedExcelObservation[]) => void;
  excelFileName: string;
  setExcelFileName: (name: string) => void;
  excelWarnings: string[];
  setExcelWarnings: (warnings: string[]) => void;

  // 통합 코스 구간(선) + 주의시설(원형 구역)
  sections: CourseSection[];
  setSections: React.Dispatch<React.SetStateAction<CourseSection[]>>;
  zones: DetailZone[];
  setZones: React.Dispatch<React.SetStateAction<DetailZone[]>>;

  // 기본 제한속도 (과속 판정 기준, 선택)
  defaultLimitInput: string;
  setDefaultLimitInput: (value: string) => void;
  defaultSpeedLimitKph: number | null;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export default function AssessmentWorkspaceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [drivingSessions, setDrivingSessions] = useState<ImportedSession[]>([]);
  const [activeSessionIndex, setActiveSessionIndex] = useState(0);

  const [excelRows, setExcelRows] = useState<ParsedExcelObservation[]>([]);
  const [excelFileName, setExcelFileName] = useState("");
  const [excelWarnings, setExcelWarnings] = useState<string[]>([]);

  const [sections, setSections] = useState<CourseSection[]>([]);
  const [zones, setZones] = useState<DetailZone[]>([]);
  const [storageReady, setStorageReady] = useState(false);

  const [defaultLimitInput, setDefaultLimitInput] = useState("40");

  useEffect(() => {
    let loadedSections: CourseSection[] | null = null;
    let loadedZones: DetailZone[] | null = null;
    try {
      const savedCourses = localStorage.getItem(COURSE_STORAGE_KEY);
      if (savedCourses) {
        const parsed = JSON.parse(savedCourses);
        if (Array.isArray(parsed.sections)) {
          loadedSections = parsed.sections.filter(isValidSection);
        }
      }

      const savedZones = localStorage.getItem(ZONE_STORAGE_KEY);
      if (savedZones) {
        const parsed: unknown = JSON.parse(savedZones);
        if (Array.isArray(parsed)) {
          loadedZones = parsed.filter(isValidZone);
        }
      }
    } catch {
      // 손상된 로컬 저장 값은 무시하고 빈 상태로 시작
    }

    queueMicrotask(() => {
      if (loadedSections) setSections(loadedSections);
      if (loadedZones) setZones(loadedZones);
      setStorageReady(true);
    });
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try {
      localStorage.setItem(COURSE_STORAGE_KEY, JSON.stringify({ sections }));
    } catch {
      // 저장 실패 무시
    }
  }, [sections, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    try {
      localStorage.setItem(ZONE_STORAGE_KEY, JSON.stringify(zones));
    } catch {
      // 저장 실패 무시
    }
  }, [zones, storageReady]);

  const addDrivingSessions = useCallback((next: ImportedSession[]) => {
    setDrivingSessions((prev) => {
      const merged = [...prev, ...next];
      return merged;
    });
  }, []);

  const safeIndex =
    drivingSessions.length === 0
      ? 0
      : Math.min(activeSessionIndex, drivingSessions.length - 1);
  const activeMeasurement = drivingSessions[safeIndex]?.measurement ?? null;

  const trimmedLimit = defaultLimitInput.trim();
  const numericLimit = Number(trimmedLimit);
  const defaultSpeedLimitKph =
    trimmedLimit !== "" && Number.isFinite(numericLimit) && numericLimit > 0
      ? numericLimit
      : null;

  return (
    <WorkspaceContext.Provider
      value={{
        drivingSessions,
        setDrivingSessions,
        addDrivingSessions,
        activeSessionIndex: safeIndex,
        setActiveSessionIndex,
        activeMeasurement,
        excelRows,
        setExcelRows,
        excelFileName,
        setExcelFileName,
        excelWarnings,
        setExcelWarnings,
        sections,
        setSections,
        zones,
        setZones,
        defaultLimitInput,
        setDefaultLimitInput,
        defaultSpeedLimitKph,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useAssessmentWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("AssessmentWorkspaceProvider 내부에서 사용해야 합니다.");
  }
  return ctx;
}
