import sharp from "sharp";

import type { RiskClipSample } from "@/lib/report-builder";

const MAP_WIDTH = 440;
const MAP_HEIGHT = 310;

function tilePoint(lat: number, lng: number, zoom: number) {
  const sin = Math.sin((lat * Math.PI) / 180);
  const scale = 256 * 2 ** zoom;

  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function mapZoom(samples: { lat: number; lng: number }[]) {
  const latitudes = samples.map((s) => s.lat);
  const longitudes = samples.map((s) => s.lng);

  if (latitudes.length === 0 || longitudes.length === 0) return 17;

  const latSpan = Math.max(...latitudes) - Math.min(...latitudes);
  const lngSpan = Math.max(...longitudes) - Math.min(...longitudes);
  const span = Math.max(latSpan, lngSpan);

  if (span > 0.025) return 13;
  if (span > 0.01) return 14;
  if (span > 0.004) return 15;
  if (span > 0.0016) return 16;
  if (span > 0.0007) return 17;
  return 18;
}

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildOverlaySvg(
  valid: (RiskClipSample & { lat: number; lng: number })[],
  routeContext: { lat: number; lng: number }[],
  zoom: number,
  viewLeft: number,
  viewTop: number,
  eventName: string,
  severity: "danger" | "caution" = "danger",
  isOffline = false,
) {
  const toXY = (lat: number, lng: number) => {
    const p = tilePoint(lat, lng, zoom);
    return { x: p.x - viewLeft, y: p.y - viewTop };
  };

  const routeLine =
    routeContext.length >= 2
      ? routeContext
          .map((pt) => {
            const p = toXY(pt.lat, pt.lng);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(" ")
      : "";

  const clipPts = valid.map((s) => ({
    ...toXY(s.lat, s.lng),
    speed: s.speedKph,
    isFocus: s.isFocus ?? true,
  }));

  const fullClipLine = clipPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const focusPts = clipPts.filter((p) => p.isFocus);
  const focusLine =
    focusPts.length >= 2
      ? focusPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
      : fullClipLine;

  const accentColor = severity === "danger" ? "#dc2626" : "#ea580c";
  const midPt =
    focusPts.length > 0
      ? focusPts[Math.floor(focusPts.length / 2)]
      : clipPts[Math.floor(clipPts.length / 2)];
  const startPt = focusPts[0] ?? clipPts[0];
  const endPt = focusPts[focusPts.length - 1] ?? clipPts[clipPts.length - 1];

  const keyMarkers: { x: number; y: number; color: string; label: string; dx: number; dy: number }[] = [];
  if (startPt) {
    keyMarkers.push({
      x: startPt.x,
      y: startPt.y,
      color: "#15803d",
      label: startPt.speed !== null ? `진입 ${startPt.speed.toFixed(1)}` : "진입",
      dx: 10,
      dy: -16,
    });
  }
  if (midPt && midPt !== startPt && midPt !== endPt) {
    keyMarkers.push({
      x: midPt.x,
      y: midPt.y,
      color: accentColor,
      label: midPt.speed !== null ? `${midPt.speed.toFixed(1)} km/h` : eventName,
      dx: -36,
      dy: -28,
    });
  }
  if (endPt && endPt !== startPt) {
    keyMarkers.push({
      x: endPt.x,
      y: endPt.y,
      color: "#1d4ed8",
      label: endPt.speed !== null ? `진출 ${endPt.speed.toFixed(1)}` : "진출",
      dx: 10,
      dy: 20,
    });
  }

  const clampedBadge = (m: (typeof keyMarkers)[number]) => {
    const w = Math.max(66, m.label.length * 6.5 + 14);
    const bx = Math.max(6, Math.min(MAP_WIDTH - w - 6, m.x + m.dx));
    const by = Math.max(6, Math.min(MAP_HEIGHT - 44, m.y + m.dy));
    return `
      <circle cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="6.5" fill="${m.color}" stroke="#ffffff" stroke-width="2.5" />
      <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(0)}" height="18" rx="4" fill="#ffffff" fill-opacity="0.95" stroke="${m.color}" stroke-width="1.2" />
      <text x="${(bx + w / 2).toFixed(1)}" y="${(by + 12.5).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="9.5" font-weight="bold" fill="#1e293b">${escapeXml(m.label)}</text>
    `;
  };

  const gridBg = isOffline
    ? `<rect x="0" y="0" width="${MAP_WIDTH}" height="${MAP_HEIGHT}" fill="#eef2f6" />` +
      `<g stroke="#d7e0ea" stroke-width="1">` +
      Array.from({ length: 10 }, (_, i) => `<line x1="${i * 44}" y1="0" x2="${i * 44}" y2="${MAP_HEIGHT}" />`).join("") +
      Array.from({ length: 8 }, (_, i) => `<line x1="0" y1="${i * 44}" x2="${MAP_WIDTH}" y2="${i * 44}" />`).join("") +
      `</g>`
    : "";

  return Buffer.from(`
    <svg width="${MAP_WIDTH}" height="${MAP_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      ${gridBg}
      ${routeLine ? `<polyline points="${routeLine}" fill="none" stroke="#64748b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.45" />` : ""}
      ${fullClipLine ? `<polyline points="${fullClipLine}" fill="none" stroke="#2563eb" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />` : ""}
      ${focusLine ? `<polyline points="${focusLine}" fill="none" stroke="${accentColor}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />` : ""}
      ${keyMarkers.map(clampedBadge).join("")}
      <rect x="0" y="${MAP_HEIGHT - 22}" width="${MAP_WIDTH}" height="22" fill="#ffffff" fill-opacity="0.9" />
      <text x="10" y="${MAP_HEIGHT - 7}" font-family="sans-serif" font-size="8.5" fill="#334155">● 녹색: 진입  ● ${severity === "danger" ? "적색" : "주황"}: 발생구간  ● 청색: 진출  |  © OpenStreetMap${isOffline ? " (오프라인 궤적)" : ""}</text>
      <rect x="0.5" y="0.5" width="${MAP_WIDTH - 1}" height="${MAP_HEIGHT - 1}" rx="6" fill="none" stroke="#cbd5e1" stroke-width="1.5" />
    </svg>
  `);
}

export async function createRiskMapDataUrl(
  samples: RiskClipSample[],
  eventName: string,
  options?: {
    severity?: "danger" | "caution";
    routeContext?: { lat: number; lng: number }[];
  },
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

  const tilePromises: Promise<{ input: Buffer; left: number; top: number } | null>[] = [];

  for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
    for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
      tilePromises.push(
        (async () => {
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 3500);
            const response = await fetch(
              `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`,
              {
                headers: { "User-Agent": "dear-driver-pdf/1.0" },
                signal: controller.signal,
              },
            );
            clearTimeout(timer);

            if (!response.ok) return null;

            return {
              input: Buffer.from(await response.arrayBuffer()),
              left: tileX * 256 - minTileX * 256,
              top: tileY * 256 - minTileY * 256,
            };
          } catch {
            return null;
          }
        })(),
      );
    }
  }

  const resolvedTiles = await Promise.all(tilePromises);
  const composites = resolvedTiles.filter(
    (item): item is { input: Buffer; left: number; top: number } => item !== null,
  );

  const severity = options?.severity ?? "danger";
  const routeContext = options?.routeContext ?? [];

  if (composites.length === 0) {
    const offlineSvg = buildOverlaySvg(
      valid,
      routeContext,
      zoom,
      viewLeft,
      viewTop,
      eventName,
      severity,
      true,
    );
    const fallbackPng = await sharp(offlineSvg).png().toBuffer().catch(() => null);
    return fallbackPng ? `data:image/png;base64,${fallbackPng.toString("base64")}` : null;
  }

  const overlay = buildOverlaySvg(
    valid,
    routeContext,
    zoom,
    viewLeft,
    viewTop,
    eventName,
    severity,
    false,
  );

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
