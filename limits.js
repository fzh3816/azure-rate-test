export const rateHeaders = {
  rateKey: "x-ratelimit-key",
  rpm: "x-ratelimit-limit-requests",
  remainingRequests: "x-ratelimit-remaining-requests",
  requestPeriod: "x-ratelimit-renewalperiod-requests",
  tpm: "x-ratelimit-limit-tokens",
  remainingTokens: "x-ratelimit-remaining-tokens",
  tokenPeriod: "x-ratelimit-renewalperiod-tokens",
  penalty: "x-ratelimit-abusepenalty-active"
};

// Headers.get joins repeated response headers with commas. Ignore conflicting values.
export function singleHeader(headers, name) {
  const raw = headers.get(name);
  if (!raw) return null;
  const values = raw.split(",").map(value => value.trim());
  return values[0] && values.every(value => value === values[0]) ? values[0] : null;
}
export function numericHeader(headers, name) {
  const value = singleHeader(headers, name);
  return /^\d+$/.test(value) ? value : null;
}
export function azureLimits(headers, key) {
  const limits = {};
  for (const [field, name] of Object.entries(rateHeaders)) {
    let value;
    if (field === "rateKey") {
      value = singleHeader(headers, name);
      if (key && value === key) value = null;
    } else if (field === "penalty") {
      const active = singleHeader(headers, name)?.toLowerCase();
      value = active === "true" ? "True" : active === "false" ? "False" : null;
    } else {
      value = numericHeader(headers, name);
    }
    if (value != null) limits[field] = value;
  }
  return limits;
}
