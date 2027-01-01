/**
 * Self-check for shop app origin selection.
 * Run: npx tsx src/lib/shop-app-url.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { shopAppOrigin } from './shop-app-url';

const original = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SHOP_URL: process.env.NEXT_PUBLIC_SHOP_URL,
  NEXT_PUBLIC_MAIN_APP_URL: process.env.NEXT_PUBLIC_MAIN_APP_URL,
};

try {
  process.env.NEXT_PUBLIC_APP_URL = 'https://admin.swarnavyapar.in';
  process.env.NEXT_PUBLIC_SHOP_URL = 'https://admin.swarnavyapar.in';
  process.env.NEXT_PUBLIC_MAIN_APP_URL = 'https://admin.swarnavyapar.in';
  assert.equal(
    shopAppOrigin(),
    process.env.NODE_ENV === 'production' ? 'https://swarnavyapar.in' : 'http://localhost:9002'
  );

  process.env.NEXT_PUBLIC_SHOP_URL = 'https://swarnavyapar.in';
  assert.equal(shopAppOrigin(), 'https://swarnavyapar.in');

  process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:9003';
  process.env.NEXT_PUBLIC_SHOP_URL = '';
  process.env.NEXT_PUBLIC_MAIN_APP_URL = 'http://localhost:9002';
  assert.equal(shopAppOrigin(), 'http://localhost:9002');

  console.log('shop-app-url selfcheck passed');
} finally {
  if (original.NEXT_PUBLIC_APP_URL === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = original.NEXT_PUBLIC_APP_URL;
  if (original.NEXT_PUBLIC_SHOP_URL === undefined) delete process.env.NEXT_PUBLIC_SHOP_URL;
  else process.env.NEXT_PUBLIC_SHOP_URL = original.NEXT_PUBLIC_SHOP_URL;
  if (original.NEXT_PUBLIC_MAIN_APP_URL === undefined) delete process.env.NEXT_PUBLIC_MAIN_APP_URL;
  else process.env.NEXT_PUBLIC_MAIN_APP_URL = original.NEXT_PUBLIC_MAIN_APP_URL;
}
