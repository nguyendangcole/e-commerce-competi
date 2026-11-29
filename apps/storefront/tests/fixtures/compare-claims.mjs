// Compares extracted Claims (lib/verify/claims.ts) with a sample's `expect`
// (tests/fixtures/claim-samples.json). Shared by the tests and scripts/eval-claims.mjs.

export const SCORED_FIELDS = ['orderNumbers', 'amounts', 'hosts', 'phones', 'accounts', 'requests'];

/** The comparable view of Claims: sorted sets of plain values. */
export function view(claims) {
  const sorted = (xs) => [...new Set(xs)].sort((a, b) => String(a).localeCompare(String(b)));
  return {
    orderNumbers: sorted(claims.orderNumbers),
    amounts: sorted(claims.amounts.map((a) => a.vnd)),
    hosts: sorted(claims.links.map((l) => l.host).filter(Boolean)),
    phones: sorted(claims.phones),
    accounts: sorted(claims.bankAccounts.map((a) => a.number)),
    requests: sorted(Object.keys(claims.requests)),
    topic: claims.topic,
  };
}

/** Fields that differ from the expectation: [{ field, got, want }]. Topic is reported, not scored. */
export function compareClaims(claims, expect, { withTopic = false } = {}) {
  const got = view(claims);
  const fields = withTopic ? [...SCORED_FIELDS, 'topic'] : SCORED_FIELDS;
  return fields
    .map((field) => {
      const want = Array.isArray(expect[field]) ? [...expect[field]].sort((a, b) => String(a).localeCompare(String(b))) : expect[field];
      return JSON.stringify(got[field]) === JSON.stringify(want) ? null : { field, got: got[field], want };
    })
    .filter(Boolean);
}
