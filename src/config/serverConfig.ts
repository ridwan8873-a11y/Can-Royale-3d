/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

function isPrivateOrLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local')
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h)) return true;
  const m172 = /^172\.(\d+)\./.exec(h);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export interface ResolvedServerEndpoints {
  httpUrl: string;
  wsUrl: string;
  configured: boolean;
  error: string | null;
}

export function isNativeCapacitorApk(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return window.location.protocol === 'capacitor:' || window.location.protocol === 'file:';
}

/**
 * Resolves the multiplayer server endpoints from build-time VITE_SERVER_URL (sourced from SERVER_URL).
 * Never falls back to localhost or LAN IPs on native APK builds, and enforces WSS over HTTPS.
 */
export function resolveServerEndpoints(): ResolvedServerEndpoints {
  const envRaw = String(import.meta.env.VITE_SERVER_URL || '').trim().replace(/\/+$/, '');
  const isNative = isNativeCapacitorApk();

  let baseHttp = envRaw;

  if (!baseHttp && typeof window !== 'undefined' && !isNative) {
    const { protocol, hostname, origin } = window.location;
    // In hosted HTTPS preview (e.g., AI Studio / Cloud Run), reuse the same HTTPS/WSS host
    if ((protocol === 'https:' || protocol === 'http:') && !isPrivateOrLocalHost(hostname)) {
      baseHttp = origin;
    } else if (import.meta.env.DEV && !isNative) {
      // Dev mode inside Vite preview container runs Express+WS on same origin
      baseHttp = origin;
    }
  }

  if (!baseHttp) {
    return {
      httpUrl: '',
      wsUrl: '',
      configured: false,
      error: 'SERVER_URL belum dikonfigurasi untuk build produksi.',
    };
  }

  try {
    const parsed = new URL(baseHttp);
    if (isNative) {
      if (parsed.protocol !== 'https:') {
        return {
          httpUrl: '',
          wsUrl: '',
          configured: false,
          error: 'APK Android wajib menggunakan SERVER_URL HTTPS/WSS.',
        };
      }
      if (isPrivateOrLocalHost(parsed.hostname)) {
        return {
          httpUrl: '',
          wsUrl: '',
          configured: false,
          error: 'APK Android tidak boleh menggunakan localhost atau IP lokal.',
        };
      }
    }

    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    const cleanHttp = `${parsed.protocol}//${parsed.host}`;
    const cleanWs = `${wsProtocol}//${parsed.host}/ws`;

    return {
      httpUrl: cleanHttp,
      wsUrl: cleanWs,
      configured: true,
      error: null,
    };
  } catch {
    return {
      httpUrl: '',
      wsUrl: '',
      configured: false,
      error: 'Format SERVER_URL tidak valid.',
    };
  }
}
