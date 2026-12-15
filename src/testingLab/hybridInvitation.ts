/** One server invitation, with a LAN delivery origin and a redemption-only phone route. */
export function hybridInvitationUrl(serverUrl: string): string {
  const url = new URL(serverUrl);
  if (url.origin !== location.origin || !url.hash.startsWith('#invite=')) throw Error('Invalid invitation source.');
  const configured = import.meta.env.VITE_HYBRID_ORIGIN || location.origin;
  const origin = new URL(configured);
  if (!['http:','https:'].includes(origin.protocol) || origin.username || origin.password ||
      !/^(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(origin.hostname)) {
    throw Error('Start the LAN development command before creating an invitation.');
  }
  url.protocol = origin.protocol; url.host = origin.host; url.pathname = '/';
  url.search = '?hybrid=redeem';
  return url.href;
}

export function localRunId(): string {
  return crypto.randomUUID?.() || [...crypto.getRandomValues(new Uint8Array(16))].map(v=>v.toString(16).padStart(2,'0')).join('');
}
