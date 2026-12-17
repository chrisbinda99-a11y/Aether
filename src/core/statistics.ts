export interface WelchTTestResult {
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  meanDiff: number;
  stdA: number;
  stdB: number;
  tStat: number;
  degreesOfFreedom: number;
  pValue: number;
  cohensD: number;
  hedgesG: number;
  ci95Lower: number;
  ci95Upper: number;
  significant: boolean;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateNormalSamples(
  mean: number,
  stdDev: number,
  count: number,
  rng: () => number,
  minValue = 1
): number[] {
  const safeMean = Number.isFinite(mean) ? mean : 0;
  const safeStd = Number.isFinite(stdDev) && stdDev > 0 ? stdDev : 0;
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  const out: number[] = [];
  for (let i = 0; i < safeCount; i += 2) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    const z1 = Math.sqrt(-2.0 * Math.log(u1)) * Math.sin(2.0 * Math.PI * u2);
    out.push(Math.max(minValue, safeMean + z0 * safeStd));
    if (out.length < safeCount) {
      out.push(Math.max(minValue, safeMean + z1 * safeStd));
    }
  }
  return out;
}

function logGamma(z: number): number {
  const coeffs = [
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const t0 = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < coeffs.length; i++) {
    x += coeffs[i] / (t0 + i + 1);
  }
  const t = t0 + coeffs.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (t0 + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaContinuedFraction(x: number, a: number, b: number): number {
  const maxIter = 200;
  const eps = 3e-14;
  const fpMin = 1e-30;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1.0) < eps) break;
  }

  return h;
}

export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaContinuedFraction(x, a, b)) / a;
  }
  return 1 - (bt * betaContinuedFraction(1 - x, b, a)) / b;
}

export function studentTTwoTailedPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs)) return 0;
  if (tAbs === 0) return 1;
  const safeDf = Number.isFinite(df) && df > 0 ? df : 1;
  const x = safeDf / (safeDf + tAbs * tAbs);
  return Math.max(0, Math.min(1, regularizedIncompleteBeta(x, safeDf / 2, 0.5)));
}

export function studentTCritical95(df: number): number {
  const safeDf = Number.isFinite(df) && df > 0 ? df : 1;
  // Solve studentTTwoTailedPValue(t, df) = 0.05 by bisection
  let low = 1.9;
  let high = safeDf <= 1 ? 20.0 : 15.0;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    const p = studentTTwoTailedPValue(mid, safeDf);
    if (p > 0.05) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

export function welchTTest(samplesA: number[], samplesB: number[]): WelchTTestResult {
  const cleanA = samplesA.filter((v) => Number.isFinite(v));
  const cleanB = samplesB.filter((v) => Number.isFinite(v));
  const nA = cleanA.length;
  const nB = cleanB.length;
  if (nA < 2 || nB < 2) {
    throw new Error('Welch t-test requires at least 2 finite observations per group.');
  }

  const meanA = cleanA.reduce((s, v) => s + v, 0) / nA;
  const meanB = cleanB.reduce((s, v) => s + v, 0) / nB;
  const varA = cleanA.reduce((s, v) => s + (v - meanA) ** 2, 0) / (nA - 1);
  const varB = cleanB.reduce((s, v) => s + (v - meanB) ** 2, 0) / (nB - 1);
  const meanDiff = meanA - meanB;
  const pooledDf = nA + nB - 2;
  const correctionJ = 1 - 3 / (4 * (nA + nB) - 9);

  // Zero-variance guard: never emit NaN/Infinity for constant or identical samples
  if (varA <= 1e-18 && varB <= 1e-18) {
    if (Math.abs(meanDiff) <= 1e-15) {
      return {
        nA,
        nB,
        meanA,
        meanB,
        meanDiff: 0,
        stdA: 0,
        stdB: 0,
        tStat: 0,
        degreesOfFreedom: pooledDf,
        pValue: 1,
        cohensD: 0,
        hedgesG: 0,
        ci95Lower: 0,
        ci95Upper: 0,
        significant: false,
      };
    }
    const dir = Math.sign(meanDiff);
    const boundedSep = dir * 1000;
    return {
      nA,
      nB,
      meanA,
      meanB,
      meanDiff,
      stdA: 0,
      stdB: 0,
      tStat: boundedSep,
      degreesOfFreedom: pooledDf,
      pValue: 0,
      cohensD: boundedSep,
      hedgesG: boundedSep * correctionJ,
      ci95Lower: meanDiff,
      ci95Upper: meanDiff,
      significant: true,
    };
  }

  const termA = varA / nA;
  const termB = varB / nB;
  const se = Math.sqrt(termA + termB);
  const tStat = meanDiff / se;

  const denomDf =
    (termA * termA) / (nA - 1) + (termB * termB) / (nB - 1);
  const degreesOfFreedom = denomDf > 0 ? Math.max(1, ((termA + termB) ** 2) / denomDf) : pooledDf;

  const pValue = studentTTwoTailedPValue(Math.abs(tStat), degreesOfFreedom);

  const pooledVar = (((nA - 1) * varA) + ((nB - 1) * varB)) / pooledDf;
  const pooledSd = pooledVar > 0 ? Math.sqrt(pooledVar) : 0;
  const cohensD = pooledSd > 0 ? meanDiff / pooledSd : 0;
  const hedgesG = cohensD * correctionJ;

  const tCrit = studentTCritical95(degreesOfFreedom);
  const ci95Lower = meanDiff - tCrit * se;
  const ci95Upper = meanDiff + tCrit * se;

  return {
    nA,
    nB,
    meanA,
    meanB,
    meanDiff,
    stdA: Math.sqrt(varA),
    stdB: Math.sqrt(varB),
    tStat,
    degreesOfFreedom,
    pValue,
    cohensD,
    hedgesG,
    ci95Lower,
    ci95Upper,
    significant: pValue < 0.05,
  };
}

export function percentile95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx];
}
