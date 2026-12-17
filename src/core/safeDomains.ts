import type { BrowserTabSession } from './schemas';

export const DEFAULT_SAFE_DOMAIN_PATTERNS = [
  'bank',
  'sparkasse',
  'dkb.de',
  'n26.com',
  'paypal',
  'stripe.com',
  'accounts.google.com',
  'login.microsoftonline.com',
  'auth0.com',
  'okta.com',
  'checkout',
  'sso.',
  'oauth',
];

export interface SafeDomainCheckResult {
  protected: boolean;
  reasons: Array<
    | 'whitelisted'
    | 'auth_or_banking_pattern'
    | 'pinned_tab'
    | 'active_media'
    | 'dirty_form'
    | 'quarantined'
  >;
}

export function normalizeOriginHost(originOrUrl: string): string {
  try {
    const withProto = originOrUrl.includes('://') ? originOrUrl : `https://${originOrUrl}`;
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return originOrUrl.toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  }
}

export function matchesDomainPattern(originOrUrl: string, pattern: string): boolean {
  const host = normalizeOriginHost(originOrUrl);
  const cleanPattern = pattern.trim().toLowerCase();
  if (!cleanPattern) return false;
  if (cleanPattern.startsWith('*.')) {
    const suffix = cleanPattern.slice(2);
    return host === suffix || host.endsWith(`.${suffix}`);
  }
  return host === cleanPattern || host.includes(cleanPattern);
}

export function isSensitiveAuthOrBankingUrl(urlOrOrigin: string): boolean {
  const lower = urlOrOrigin.toLowerCase();
  return DEFAULT_SAFE_DOMAIN_PATTERNS.some((p) => lower.includes(p));
}

export function checkSafeDomainProtection(
  originOrUrl: string,
  whitelists: string[],
  domainPolicies: Record<string, 'protected' | 'monitored' | 'quarantined'>,
  tab?: BrowserTabSession
): SafeDomainCheckResult {
  const reasons: SafeDomainCheckResult['reasons'] = [];
  const host = normalizeOriginHost(originOrUrl);

  if (whitelists.some((w) => matchesDomainPattern(host, w)) || domainPolicies[host] === 'protected') {
    reasons.push('whitelisted');
  }
  if (domainPolicies[host] === 'quarantined') {
    reasons.push('quarantined');
  }
  if (isSensitiveAuthOrBankingUrl(tab?.url || originOrUrl)) {
    reasons.push('auth_or_banking_pattern');
  }
  if (tab?.pinned) {
    reasons.push('pinned_tab');
  }
  if (tab?.activeMedia) {
    reasons.push('active_media');
  }
  if (tab?.dirtyForm) {
    reasons.push('dirty_form');
  }

  return {
    protected: reasons.length > 0,
    reasons,
  };
}
