import sharp from "sharp";

import type { RiskClipSample } from "@/lib/report-builder";

const MAP_WIDTH = 768;
const MAP_HEIGHT = 300;

function tilePoint(lat: number, lng: number, zoom: number) {
  const sin = Math.sin((lat * Math.PI) / 180);
  const scale = 256 * 2 ** zoom;

  return {
    x: ((lng + 180) / 360) * scale,
    y:
      (0.5 -
        Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) *
      scale,
  };
}

function mapZoom(samples: RiskClipSample[]) {
  const latitudes = samples.flatMap((sample) =>
    sample.lat === null ? [] : [sample.lat],
  );
  const longitudes = samples.flatMap((sample) =>
    sample.lng === null ? [] : [sample.lng],
  );

  if (latitudes.length === 0 || longitudes.length === 0) return 16;

  const latSpan = Math.max(...latitudes) - Math.min(...latitudes);
  const lngSpan = Math.max(...longitudes) - Math.min(...longitudes);
  const span = Math.max(latSpan, lngSpan);

  if (span > 0.02) return 13;
  if (span > 0.008) return 14;
  if (span > 0.003) return 15;
  if (span > 0.001) return 16;
  return 17;
}

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function createRiskMapDataUrl(
  samples: RiskClipSample[],
  eventName: string,
): Promise<string | null> {
  const valid = samples.filter(
    (sample): sample is RiskClipSample & { lat: number; lng: number } =>
      sample.lat !== null && sample.lng !== null,
  );

  if (valid.length === 0) return null;

  const zoom = mapZoom(valid);
  const lats = valid.map((sample) => sample.lat);
  const lngs = valid.map((sample) => sample.lng);
  const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const centerLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const center = tilePoint(centerLat, centerLng, zoom);
  const viewLeft = center.x - MAP_WIDTH / 2;
  const viewTop = center.y - MAP_HEIGHT / 2;

  const minTileX = Math.floor(viewLeft / 256);
  const maxTileX = Math.floor((viewLeft + MAP_WIDTH) / 256);
  const minTileY = Math.floor(viewTop / 256);
  const maxTileY = Math.floor((viewTop + MAP_HEIGHT) / 256);

  const composites: Array<{
    input: Buffer;
    left: number;
    top: number;
  }> = [];

  for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
    for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
      try {
        const response = await fetch(
          `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`,
          { headers: { "User-Agent": "dear-driver-pdf/1.0" } },
        );

        if (!response.ok) continue;

        composites.push({
          input: Buffer.from(await response.arrayBuffer()),
          left: tileX * 256 - minTileX * 256,
          top: tileY * 256 - minTileY * 256,
        });
      } catch {
        // 타일 하나가 실패해도 나머지 지도와 경로는 계속 표시합니다.
      }
    }
  }

  if (composites.length === 0) return null;

  const points = valid.map((sample) => {
    const point = tilePoint(sample.lat, sample.lng, zoom);
    return {
      x: point.x - viewLeft,
      y: point.y - viewTop,
      speed: sample.speedKph,
    };
  });

  const polyline = points
    .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");

  const markers = points
    .map((point, index) => {
      const showLabel = index === 0 || index === points.length - 1 || index % 2 === 0;
      const speed = point.speed === null ? "속도 확인 불가" : `${point.speed.toFixed(1)} km/h`;
      const fill = index === 0 ? "#15803d" : index === points.length - 1 ? "#2563eb" : "#ef4444";

      return `
        <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${showLabel ? 8 : 5}" fill="${fill}" stroke="#ffffff" stroke-width="3" />
        ${showLabel ? `
          <rect x="${(point.x + 10).toFixed(1)}" y="${(point.y - 22).toFixed(1)}" width="82" height="20" rx="6" fill="#ffffff" stroke="#334155" stroke-width="1" />
          <text x="${(point.x + 16).toFixed(1)}" y="${(point.y - 8).toFixed(1)}" font-family="sans-serif" font-size="11" font-weight="bold" fill="#1f2937">${escapeXml(speed)}</text>
        ` : ""}
      `;
    })
    .join("");

  const overlay = Buffer.from(`
    <svg width="${MAP_WIDTH}" height="${MAP_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${MAP_WIDTH}" height="${MAP_HEIGHT}" rx="8" fill="none" stroke="#94a3b8" stroke-width="2" />
      <polyline points="${polyline}" fill="none" stroke="#2563eb" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="0.9" />
      ${markers}
      <rect x="8" y="${MAP_HEIGHT - 30}" width="420" height="22" rx="5" fill="#ffffff" opacity="0.92" />
      <text x="18" y="${MAP_HEIGHT - 14}" font-family="sans-serif" font-size="10" fill="#334155">${escapeXml(eventName)} · © OpenStreetMap 기여자</text>
    </svg>
  `);

  const stitchWidth = (maxTileX - minTileX + 1) * 256;
  const stitchHeight = (maxTileY - minTileY + 1) * 256;
  const cutLeft = viewLeft - minTileX * 256;
  const cutTop = viewTop - minTileY * 256;

  const base = sharp({
    create: {
      width: stitchWidth,
      height: stitchHeight,
      channels: 3,
      background: "#e5e7eb",
    },
  }).composite(composites);

  const png = await base
    .extract({
      left: Math.max(0, Math.round(cutLeft)),
      top: Math.max(0, Math.round(cutTop)),
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
    })
    .composite([{ input: overlay, left: 0, top: 0 }])
    .png()
    .toBuffer()
    .catch(() => null);

  return png ? `data:image/png;base64,${png.toString("base64")}` : null;
}
