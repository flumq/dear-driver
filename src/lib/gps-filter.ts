import { hasGps, type DrivingSample } from "@/lib/driving";

export type GpsFilterOptions = {
  maxAccuracyM?: number;
  maxImpliedSpeedKph?: number;
  maxJumpDistanceM?: number;
  maxGapSplitSec?: number;
  maxSegmentSplitDistanceM?: number;
};

export type FilteredGpsResult = {
  segments: DrivingSample[][];
  cleanSamples: DrivingSample[];
  removedCount: number;
  rawGpsCount: number;
  splitCount: number;
};

const DEFAULT_OPTIONS: Required<GpsFilterOptions> = {
  maxAccuracyM: 20,
  maxImpliedSpeedKph: 140,
  maxJumpDistanceM: 80,
  maxGapSplitSec: 10,
  maxSegmentSplitDistanceM: 120,
};

function haversineM(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isUnrealisticJump(
  prev: DrivingSample & { lat: number; lng: number },
  curr: DrivingSample & { lat: number; lng: number },
  opts: Required<GpsFilterOptions>,
): boolean {
  const distM = haversineM(prev.lat, prev.lng, curr.lat, curr.lng);
  const dtSec = (Date.parse(curr.timestamp) - Date.parse(prev.timestamp)) / 1000;

  // 시간 정보가 같거나 비정상이면 거리 기준만으로 급점프 판단
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return distM > opts.maxJumpDistanceM;
  }

  // 짧은 시간 내 과도한 이동(스파이크)
  if (dtSec <= 3 && distM > opts.maxJumpDistanceM) {
    return true;
  }

  // 순간 추정 속도가 현실적 주행 속도 상한을 초과(기본 140km/h)
  const impliedKph = (distM / dtSec) * 3.6;
  if (dtSec <= 30 && impliedKph > opts.maxImpliedSpeedKph) {
    return true;
  }

  return false;
}

/**
 * GPS 좌표 중 정확도가 낮거나 순간적으로 크게 튀는 이상치를 제거하고,
 * 시간 공백·장거리 단절 지점에서 polyline 세그먼트를 끊어 직선 왜곡을 방지합니다.
 */
export function filterGpsOutliers(
  samples: DrivingSample[],
  options: GpsFilterOptions = {},
): FilteredGpsResult {
  const opts: Required<GpsFilterOptions> = { ...DEFAULT_OPTIONS, ...options };

  const candidates = samples.filter(hasGps);
  const rawGpsCount = candidates.length;

  // 1) GPS 정확도 기준 선제 필터링
  const accurate = candidates.filter((s) => {
    if (typeof s.gpsAccuracyM !== "number" || !Number.isFinite(s.gpsAccuracyM)) {
      return true;
    }
    return s.gpsAccuracyM >= 0 && s.gpsAccuracyM <= opts.maxAccuracyM;
  });

  // 2) 첫 번째 샘플 자체가 튐(콜드스타트 오차)인 경우 제거
  const startCandidates = [...accurate];
  if (startCandidates.length >= 3) {
    const first = startCandidates[0];
    const second = startCandidates[1];
    const third = startCandidates[2];
    const jump12 = isUnrealisticJump(first, second, opts);
    const jump23 = isUnrealisticJump(second, third, opts);
    if (jump12 && !jump23) {
      startCandidates.shift();
    }
  }

  // 3) 이전 정상 좌표를 기준으로 비정상 점프 스파이크 제거
  const cleanSamples: (DrivingSample & { lat: number; lng: number })[] = [];
  for (const sample of startCandidates) {
    if (cleanSamples.length === 0) {
      cleanSamples.push(sample);
      continue;
    }

    const prev = cleanSamples[cleanSamples.length - 1];
    if (isUnrealisticJump(prev, sample, opts)) {
      continue;
    }
    cleanSamples.push(sample);
  }

  // 4) 시간 공백 또는 거리 단절 지점에서 선을 끊어 엉뚱한 직선 연결 방지
  const segments: DrivingSample[][] = [];
  let currentSegment: DrivingSample[] = [];
  let splitCount = 0;

  for (const sample of cleanSamples) {
    if (currentSegment.length === 0) {
      currentSegment.push(sample);
      continue;
    }

    const prev = currentSegment[currentSegment.length - 1] as DrivingSample & {
      lat: number;
      lng: number;
    };
    const dtSec = (Date.parse(sample.timestamp) - Date.parse(prev.timestamp)) / 1000;
    const distM = haversineM(prev.lat, prev.lng, sample.lat, sample.lng);

    if (
      (Number.isFinite(dtSec) && dtSec > opts.maxGapSplitSec) ||
      distM > opts.maxSegmentSplitDistanceM
    ) {
      segments.push(currentSegment);
      currentSegment = [sample];
      splitCount += 1;
    } else {
      currentSegment.push(sample);
    }
  }

  if (currentSegment.length > 0) {
    segments.push(currentSegment);
  }

  return {
    segments,
    cleanSamples,
    removedCount: Math.max(0, rawGpsCount - cleanSamples.length),
    rawGpsCount,
    splitCount,
  };
}

/**
 * 원본 샘플 배열 길이를 유지한 채 이상치 GPS 좌표만 null로 마스킹합니다.
 * 속도·가속도 시간 계산을 망가뜨리지 않고 지도/분석 좌표 왜곡만 제거할 때 사용합니다.
 */
export function maskGpsOutliers(
  samples: DrivingSample[],
  options: GpsFilterOptions = {},
): { samples: DrivingSample[]; removedCount: number } {
  const { cleanSamples, removedCount } = filterGpsOutliers(samples, options);
  const keepSet = new Set(cleanSamples);

  const masked = samples.map((sample) => {
    if (!hasGps(sample)) return sample;
    if (keepSet.has(sample)) return sample;
    return { ...sample, lat: null, lng: null };
  });

  return { samples: masked, removedCount };
}
