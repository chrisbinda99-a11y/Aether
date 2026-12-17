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

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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
