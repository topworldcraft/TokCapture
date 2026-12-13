import dns from 'node:dns/promises';
import net from 'node:net';

const TIKTOK_ALLOWED_DOMAINS = [
  'tiktok.com',
  'tiktokv.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'byteoversea.com',
  'muscdn.com',
  'ibytedtos.com',
  'ibyteimg.com',
];

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (net.isIPv4(normalized)) {
    return isPrivateIPv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) {
        return isPrivateIPv4(mapped);
      }
    }
    // Unique local (fc00::/7) and link-local (fe80::/10)
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export function isAllowedDomain(hostname: string, suffixes: string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

export async function assertSafePublicUrl(
  rawUrl: string,
  options?: { allowAnyPublicDomain?: boolean; allowedDomains?: string[] }
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Local or internal hostnames are not allowed.');
  }

  if (net.isIP(hostname) !== 0 && isPrivateIp(hostname)) {
    throw new Error('Private or loopback IP addresses are not allowed.');
  }

  if (!options?.allowAnyPublicDomain) {
    const domains = options?.allowedDomains ?? TIKTOK_ALLOWED_DOMAINS;
    if (!isAllowedDomain(hostname, domains)) {
      throw new Error(`Domain "${hostname}" is not in the TikTok broadcast allowlist.`);
    }
  }

  if (net.isIP(hostname) === 0) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`Could not resolve hostname "${hostname}".`);
    }
    if (!records.length || records.some((rec) => isPrivateIp(rec.address))) {
      throw new Error('Resolved destination IP is private or unreachable.');
    }
  }

  return parsed;
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options?: { allowAnyPublicDomain?: boolean; allowedDomains?: string[]; maxRedirects?: number }
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = options?.maxRedirects ?? 5;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertSafePublicUrl(currentUrl, options);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(validated.toString(), {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Redirect response missing Location header.');
        }
        const nextUrl = new URL(location, validated.toString()).toString();
        currentUrl = nextUrl;
        continue;
      }

      return { response, finalUrl: validated.toString() };
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('Too many redirects while resolving TikTok link.');
}
