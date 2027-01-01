const PRODUCTION_SHOP_ORIGIN = 'https://swarnavyapar.in';
const LOCAL_SHOP_ORIGIN = 'http://localhost:9002';

function parseOrigin(raw: string | undefined): URL | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    return new URL(value.includes('://') ? value : `https://${value}`);
  } catch {
    return null;
  }
}

function adminHosts(): Set<string> {
  const hosts = new Set(['admin.swarnavyapar.in']);
  const app = parseOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (app?.host) hosts.add(app.host.toLowerCase());
  return hosts;
}

function usableShopOrigin(raw: string | undefined): string | null {
  const url = parseOrigin(raw);
  if (!url) return null;
  const host = url.host.toLowerCase();
  if (host.startsWith('admin.') || adminHosts().has(host)) return null;
  return url.origin;
}

/** Customer shop app origin. Admin and the shop app are different sites. */
export function shopAppOrigin(): string {
  return (
    usableShopOrigin(process.env.NEXT_PUBLIC_SHOP_URL) ||
    usableShopOrigin(process.env.NEXT_PUBLIC_MAIN_APP_URL) ||
    (process.env.NODE_ENV === 'production' ? PRODUCTION_SHOP_ORIGIN : LOCAL_SHOP_ORIGIN)
  );
}
