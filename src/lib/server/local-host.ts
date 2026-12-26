const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function stripPort(hostHeader: string | null): string {
  if (!hostHeader) return '';
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end >= 0 ? trimmed.slice(0, end + 1) : trimmed;
  }
  return trimmed.split(':')[0] || '';
}

/**
 * Verifies a request originates strictly from loopback (localhost / 127.0.0.1 / ::1),
 * rejecting LAN/Wi-Fi callers even when Next.js dev mode rewrites request.url to localhost.
 */
export function isStrictLoopbackRequest(request: Request): boolean {
  const { hostname } = new URL(request.url);
  if (!LOCAL_HOSTS.has(hostname.toLowerCase())) return false;

  const hostHeader = request.headers.get('host');
  if (hostHeader && !LOCAL_HOSTS.has(stripPort(hostHeader))) return false;

  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost && !LOCAL_HOSTS.has(stripPort(forwardedHost.split(',')[0]))) return false;

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0].trim().toLowerCase();
    if (firstIp && firstIp !== '127.0.0.1' && firstIp !== '::1' && firstIp !== '::ffff:127.0.0.1') {
      return false;
    }
  }

  return true;
}
