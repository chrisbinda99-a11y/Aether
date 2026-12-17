import type { AuditFinding, BrowserTabSession } from './schemas';

/**
 * Sustainable Web Design Model v4 (SWDM v4) constants:
 * Operational + embodied intensity across Data Centers, Networks, and User Devices
 * totals ~0.30 kWh per GB transferred, multiplied by global grid carbon intensity (494 gCO2e/kWh).
 */
export const SWDM_V4_KWH_PER_GB = 0.30;
export const SWDM_V4_GRID_GCO2_PER_KWH = 494;
export const BYTES_PER_GB = 1024 * 1024 * 1024;

// SWDM v4 segmented intensity (kWh/GB)
const OP_DC = 0.055;
const OP_NET = 0.059;
const OP_DEV = 0.080;
const EMB_DC = 0.012;
const EMB_NET = 0.013;
const EMB_DEV = 0.081;

export interface SwdmMetrics {
  megabytes: number;
  energyKwh: number;
  energyWh: number;
  co2Grams: number;
  segments: {
    opDcGrams: number;
    opNetGrams: number;
    opDevGrams: number;
    embodiedGrams: number;
  };
}

export interface SwdmOptions {
  greenHosting?: boolean;
  returnVisitorRatio?: number;
  dataCacheRatio?: number;
}

export function calculateSwdmV4(
  transferBytes: number,
  options?: SwdmOptions
): SwdmMetrics {
  const safeBytes = Number.isFinite(transferBytes) && transferBytes > 0 ? transferBytes : 0;
  const greenFactor = options?.greenHosting ? 1.0 : 0.0;
  const rawReturn = options?.returnVisitorRatio;
  const returnRatio =
    typeof rawReturn === 'number' && Number.isFinite(rawReturn)
      ? Math.max(0, Math.min(1, rawReturn))
      : 0.0;
  const rawCache = options?.dataCacheRatio;
  const dataCacheRatio =
    typeof rawCache === 'number' && Number.isFinite(rawCache)
      ? Math.max(0, Math.min(1, rawCache))
      : 0.02;
  const effectiveBytes = safeBytes * ((1 - returnRatio) + returnRatio * dataCacheRatio);
  const gigabytes = effectiveBytes / BYTES_PER_GB;

  const opDcGrams = gigabytes * OP_DC * SWDM_V4_GRID_GCO2_PER_KWH * (1 - greenFactor);
  const opNetGrams = gigabytes * OP_NET * SWDM_V4_GRID_GCO2_PER_KWH;
  const opDevGrams = gigabytes * OP_DEV * SWDM_V4_GRID_GCO2_PER_KWH;
  const embodiedGrams =
    gigabytes * (EMB_DC + EMB_NET + EMB_DEV) * SWDM_V4_GRID_GCO2_PER_KWH;

  const energyKwh =
    gigabytes * (OP_DC * (1 - greenFactor) + OP_NET + OP_DEV + EMB_DC + EMB_NET + EMB_DEV);
  const energyWh = energyKwh * 1000;
  const co2Grams = opDcGrams + opNetGrams + opDevGrams + embodiedGrams;

  return {
    megabytes: safeBytes / (1024 * 1024),
    energyKwh,
    energyWh,
    co2Grams,
    segments: {
      opDcGrams,
      opNetGrams,
      opDevGrams,
      embodiedGrams,
    },
  };
}

export function computeTabHealthScore(tab: BrowserTabSession, openFindings: AuditFinding[]): number {
  const tabFindings = openFindings.filter((f) => f.origin === tab.origin && f.status === 'open');
  const loafPenalty = Math.min(35, tab.loafBlockingMs / 25);
  const domPenalty = tab.domNodes > 1500 ? Math.min(18, (tab.domNodes - 1500) / 180) : 0;
  const bfcachePenalty = tab.bfcacheBlockedReasons.length * 4;
  const findingPenalty = tabFindings.reduce((acc, f) => {
    if (f.classification === 'redundant_or_broken') return acc + f.impactScore * 0.22;
    if (f.classification === 'mixed') return acc + f.impactScore * 0.1;
    if (f.classification === 'conditional') return acc + f.impactScore * 0.06;
    return acc;
  }, 0);
  const raw = 100 - loafPenalty - domPenalty - bfcachePenalty - findingPenalty;
  return Math.max(12, Math.min(100, Math.round(raw)));
}

export function computeGlobalHealthIndex(tabs: BrowserTabSession[], findings: AuditFinding[]): number {
  if (tabs.length === 0) return 100;
  const sum = tabs.reduce((acc, tab) => acc + computeTabHealthScore(tab, findings), 0);
  return Math.round(sum / tabs.length);
}

export function summarizeEcoSavings(
  findings: AuditFinding[],
  options?: SwdmOptions
): {
  wastedBytes: number;
  wastedLoafMs: number;
  savedBytes: number;
  savedLoafMs: number;
  wastedSwdm: SwdmMetrics;
  savedSwdm: SwdmMetrics;
} {
  let wastedBytes = 0;
  let wastedLoafMs = 0;
  let savedBytes = 0;
  let savedLoafMs = 0;

  for (const f of findings) {
    if (f.classification === 'essential') continue;
    const bytes = Number.isFinite(f.metrics.transferBytes) ? Math.max(0, f.metrics.transferBytes) : 0;
    const loaf = Number.isFinite(f.metrics.loafBlockingMs) ? Math.max(0, f.metrics.loafBlockingMs) : 0;
    if (f.status === 'fixed' || f.status === 'canary') {
      savedBytes += bytes;
      savedLoafMs += loaf;
    } else if (f.status === 'open') {
      wastedBytes += bytes;
      wastedLoafMs += loaf;
    }
  }

  return {
    wastedBytes,
    wastedLoafMs,
    savedBytes,
    savedLoafMs,
    wastedSwdm: calculateSwdmV4(wastedBytes, options),
    savedSwdm: calculateSwdmV4(savedBytes, options),
  };
}
