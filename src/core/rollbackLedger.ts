import type {
  BreakageReport,
  LedgerStateSnapshot,
  TransactionSnapshot,
} from './schemas';

export function cloneLedgerState(state: LedgerStateSnapshot): LedgerStateSnapshot {
  return JSON.parse(JSON.stringify(state)) as LedgerStateSnapshot;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256PureBytes(data: Uint8Array): string {
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data, 0);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export function sha256PureHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return sha256PureBytes(bytes);
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256PureBytes(bytes);
}

export async function computeTransactionHash(
  tx: Omit<TransactionSnapshot, 'sha256Hash'>
): Promise<string> {
  const payload = stableStringify({
    txId: tx.txId,
    parentTxId: tx.parentTxId,
    timestamp: tx.timestamp,
    trigger: tx.trigger,
    actionSummary: tx.actionSummary,
    origin: tx.origin,
    reversible: tx.reversible,
    preState: tx.preState,
    postState: tx.postState,
  });
  return sha256Hex(payload);
}

export async function createTransactionSnapshot(params: {
  parentTxId: string | null;
  trigger: TransactionSnapshot['trigger'];
  actionSummary: string;
  origin: string;
  reversible: boolean;
  preState: LedgerStateSnapshot;
  postState: LedgerStateSnapshot;
  status: TransactionSnapshot['status'];
  breakageReport?: BreakageReport;
  timestamp?: number;
  txId?: string;
}): Promise<TransactionSnapshot> {
  const timestamp = params.timestamp ?? Date.now();
  const txId =
    params.txId ??
    `tx_${timestamp.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const base: Omit<TransactionSnapshot, 'sha256Hash'> = {
    txId,
    parentTxId: params.parentTxId,
    timestamp,
    trigger: params.trigger,
    actionSummary: params.actionSummary,
    origin: params.origin,
    reversible: params.reversible,
    preState: cloneLedgerState(params.preState),
    postState: cloneLedgerState(params.postState),
    status: params.status,
    breakageReport: params.breakageReport,
  };

  const sha256Hash = await computeTransactionHash(base);
  return { ...base, sha256Hash };
}

export interface ChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenTxId: string | null;
  reason: string | null;
}

export async function verifyLedgerIntegrity(
  transactions: TransactionSnapshot[]
): Promise<ChainVerificationResult> {
  if (transactions.length === 0) {
    return { valid: true, checkedCount: 0, brokenTxId: null, reason: null };
  }

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    const expectedParent = i === 0 ? null : transactions[i - 1].txId;
    if (tx.parentTxId !== expectedParent) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenTxId: tx.txId,
        reason: `Parent link mismatch at ${tx.txId}: expected ${expectedParent ?? 'null'}, got ${tx.parentTxId ?? 'null'}`,
      };
    }

    const { sha256Hash, ...rest } = tx;
    const recomputed = await computeTransactionHash(rest);
    if (recomputed !== sha256Hash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenTxId: tx.txId,
        reason: `SHA-256 digest mismatch at ${tx.txId}`,
      };
    }
  }

  return {
    valid: true,
    checkedCount: transactions.length,
    brokenTxId: null,
    reason: null,
  };
}

export async function resealLedgerChain(
  transactions: TransactionSnapshot[]
): Promise<TransactionSnapshot[]> {
  const sealed: TransactionSnapshot[] = [];
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    const cleanSummary = tx.actionSummary.replace(/ \[TAMPERED_BIT\]/g, '');
    const parentTxId = i === 0 ? null : sealed[i - 1].txId;
    const base: Omit<TransactionSnapshot, 'sha256Hash'> = {
      txId: tx.txId,
      parentTxId,
      timestamp: tx.timestamp,
      trigger: tx.trigger,
      actionSummary: cleanSummary,
      origin: tx.origin,
      reversible: tx.reversible,
      preState: cloneLedgerState(tx.preState),
      postState: cloneLedgerState(tx.postState),
      status: tx.status,
      breakageReport: tx.breakageReport,
    };
    const sha256Hash = await computeTransactionHash(base);
    sealed.push({ ...base, sha256Hash });
  }
  return sealed;
}

export interface StateDiffEntry {
  field: string;
  added: string[];
  removed: string[];
}

export function computeLedgerDiff(
  pre: LedgerStateSnapshot,
  post: LedgerStateSnapshot
): StateDiffEntry[] {
  const diffs: StateDiffEntry[] = [];

  const preRules = pre.dynamicRules.map((r) => `${r.id}:${r.origin}:${r.phase}:${r.enabled}`);
  const postRules = post.dynamicRules.map((r) => `${r.id}:${r.origin}:${r.phase}:${r.enabled}`);
  diffs.push({
    field: 'dynamicRules',
    added: postRules.filter((x) => !preRules.includes(x)),
    removed: preRules.filter((x) => !postRules.includes(x)),
  });

  const arrayFields: Array<
    keyof Pick<
      LedgerStateSnapshot,
      | 'disabledExtensions'
      | 'archivedBookmarks'
      | 'cleanedStorageKeys'
      | 'whitelists'
      | 'blacklists'
      | 'closedDuplicateTabs'
    >
  > = [
    'disabledExtensions',
    'archivedBookmarks',
    'cleanedStorageKeys',
    'whitelists',
    'blacklists',
    'closedDuplicateTabs',
  ];

  for (const field of arrayFields) {
    const a = pre[field];
    const b = post[field];
    const added = b.filter((x) => !a.includes(x));
    const removed = a.filter((x) => !b.includes(x));
    if (added.length > 0 || removed.length > 0) {
      diffs.push({ field, added, removed });
    }
  }

  const preTabs = pre.discardedTabs.map(String);
  const postTabs = post.discardedTabs.map(String);
  if (preTabs.join(',') !== postTabs.join(',')) {
    diffs.push({
      field: 'discardedTabs',
      added: postTabs.filter((x) => !preTabs.includes(x)),
      removed: preTabs.filter((x) => !postTabs.includes(x)),
    });
  }

  const policyKeys = Array.from(
    new Set([...Object.keys(pre.domainPolicies), ...Object.keys(post.domainPolicies)])
  );
  const policyAdded: string[] = [];
  const policyRemoved: string[] = [];
  for (const k of policyKeys) {
    if (pre.domainPolicies[k] !== post.domainPolicies[k]) {
      if (post.domainPolicies[k]) policyAdded.push(`${k}=${post.domainPolicies[k]}`);
      if (pre.domainPolicies[k]) policyRemoved.push(`${k}=${pre.domainPolicies[k]}`);
    }
  }
  if (policyAdded.length > 0 || policyRemoved.length > 0) {
    diffs.push({ field: 'domainPolicies', added: policyAdded, removed: policyRemoved });
  }

  return diffs.filter((d) => d.added.length > 0 || d.removed.length > 0);
}

export async function executePanicCircuitBreaker(params: {
  currentState: LedgerStateSnapshot;
  transactions: TransactionSnapshot[];
  originScope?: string;
}): Promise<{
  nextState: LedgerStateSnapshot;
  panicTx: TransactionSnapshot;
  latencyMs: number;
  pausedRuleCount: number;
}> {
  const start = performance.now();
  const nextState = cloneLedgerState(params.currentState);
  let pausedRuleCount = 0;

  nextState.dynamicRules = nextState.dynamicRules.map((rule) => {
    if (!params.originScope || rule.origin === params.originScope) {
      if (rule.enabled) {
        pausedRuleCount += 1;
      }
      return { ...rule, enabled: false, phase: 'paused' as const };
    }
    return rule;
  });

  if (params.originScope && !nextState.whitelists.includes(params.originScope)) {
    nextState.whitelists.push(params.originScope);
  }

  const parentTxId =
    params.transactions.length > 0
      ? params.transactions[params.transactions.length - 1].txId
      : null;

  const panicTx = await createTransactionSnapshot({
    parentTxId,
    trigger: 'panic',
    actionSummary: params.originScope
      ? `Emergency Panic Circuit Breaker (${params.originScope}): ${pausedRuleCount} rules paused`
      : `Global Emergency Panic Circuit Breaker: ${pausedRuleCount} rules paused`,
    origin: params.originScope ?? 'global',
    reversible: true,
    preState: params.currentState,
    postState: nextState,
    status: 'committed',
  });

  const latencyMs = Math.max(0.2, Number((performance.now() - start).toFixed(2)));
  return { nextState, panicTx, latencyMs, pausedRuleCount };
}
