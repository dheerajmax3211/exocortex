import dns from 'node:dns/promises';
import net from 'node:net';

const CLOUD_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
]);

export class UrlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UrlValidationError';
  }
}

function normalizeHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map(p => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some(n => n < 0 || n > 255)) return null;
  return nums;
}

function isMetadataIp(ip: string): boolean {
  const norm = normalizeHost(ip);
  if (CLOUD_METADATA_HOSTS.has(norm)) return true;
  if (norm.startsWith('::ffff:')) {
    const mapped = norm.slice('::ffff:'.length);
    if (CLOUD_METADATA_HOSTS.has(mapped)) return true;
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      if (CLOUD_METADATA_HOSTS.has(dotted)) return true;
    }
  }
  return false;
}

function isPrivateOrDisallowedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (includes 100.100.100.200)
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrDisallowedIp(ip: string): boolean {
  const norm = normalizeHost(ip);
  if (isMetadataIp(norm)) return true;

  const ipVersion = net.isIP(norm);
  if (ipVersion === 4) {
    return isPrivateOrDisallowedIpv4(norm);
  }
  if (ipVersion === 6) {
    if (norm === '::' || norm === '::1') return true;
    if (norm.startsWith('::ffff:')) {
      const rest = norm.slice('::ffff:'.length);
      if (net.isIP(rest) === 4) {
        return isPrivateOrDisallowedIpv4(rest);
      }
      const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrDisallowedIpv4(dotted);
      }
      return true;
    }
    const firstHextet = parseInt(norm.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((firstHextet & 0xff00) === 0xff00) return true; // multicast
    return false;
  }

  return true;
}

/** Reject addresses a customer must not be able to make the server call. */
export async function assertUrlSafeForFetch(targetUrl: URL): Promise<void> {
  if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
    throw new UrlValidationError('Only http and https URLs are supported');
  }

  const host = normalizeHost(targetUrl.hostname);
  if (!host) {
    throw new UrlValidationError('URL hostname is required');
  }

  // Unconditionally block cloud metadata endpoints in every environment
  if (CLOUD_METADATA_HOSTS.has(host) || isMetadataIp(host)) {
    throw new UrlValidationError('Access to cloud metadata endpoints is blocked');
  }

  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      throw new UrlValidationError('Access to private or local hosts is blocked');
    }

    if (net.isIP(host) !== 0) {
      if (isPrivateOrDisallowedIp(host)) {
        throw new UrlValidationError('Access to private or loopback IP addresses is blocked');
      }
      return;
    }

    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new UrlValidationError('Could not resolve target hostname');
    }

    if (!records || records.length === 0) {
      throw new UrlValidationError('Could not resolve target hostname');
    }

    for (const rec of records) {
      if (isPrivateOrDisallowedIp(rec.address)) {
        throw new UrlValidationError('Target hostname resolved to a private or disallowed IP');
      }
    }
  } else if (net.isIP(host) === 0 && host !== 'localhost') {
    // Even in development, guard against DNS rebinding directly to cloud metadata IPs
    try {
      const records = await dns.lookup(host, { all: true });
      for (const rec of records) {
        if (isMetadataIp(rec.address)) {
          throw new UrlValidationError('Target hostname resolved to a blocked metadata IP');
        }
      }
    } catch (err) {
      if (err instanceof UrlValidationError) throw err;
      // Ignore transient DNS failure in dev; fetch will handle it gracefully
    }
  }
}
