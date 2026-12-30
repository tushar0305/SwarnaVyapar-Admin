/** Customer shop app origin. Admin and the shop app are different sites. */
export function shopAppOrigin(): string {
  const raw =
    process.env.NEXT_PUBLIC_SHOP_URL?.trim() ||
    process.env.NEXT_PUBLIC_MAIN_APP_URL?.trim() ||
    (process.env.NODE_ENV === 'production' ? 'https://swarnavyapar.in' : 'http://localhost:9002');
  return raw.replace(/\/$/, '');
}
