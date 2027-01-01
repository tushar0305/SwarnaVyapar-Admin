import { NextRequest, NextResponse } from 'next/server';
import { shopAppOrigin } from '@/lib/shop-app-url';
import { createShopSupportSession } from '@/services/shop-support-session.service';

export const dynamic = 'force-dynamic';

function openedFromAdmin(request: NextRequest): boolean {
  // Block cross-site CSRF. Same-origin clicks, same-site localhost, and
  // direct navigations (Sec-Fetch-Site: none) are allowed for signed-in admins.
  return request.headers.get('sec-fetch-site') !== 'cross-site';
}

async function shopProfileRedirect(request: NextRequest, shopId: string) {
  if (!shopId) {
    return NextResponse.redirect(new URL('/shops', request.url));
  }

  const result = await createShopSupportSession(shopId);
  if (!result.success) {
    return new NextResponse(result.error, {
      status: 400,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'private, no-store',
      },
    });
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(result.data.url);
  } catch {
    return new NextResponse('Could not open the shop profile', {
      status: 500,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  if (targetUrl.origin !== shopAppOrigin()) {
    return new NextResponse('Could not open the shop profile', {
      status: 500,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const response = NextResponse.redirect(targetUrl);
  response.headers.set('cache-control', 'private, no-store');
  response.headers.set('referrer-policy', 'no-referrer');
  return response;
}

/** Open a shop profile in a new window from the shops table. */
export async function GET(request: NextRequest) {
  if (!openedFromAdmin(request)) {
    return NextResponse.redirect(new URL('/shops', request.url));
  }
  return shopProfileRedirect(
    request,
    request.nextUrl.searchParams.get('shopId')?.trim() || ''
  );
}

export async function POST(request: NextRequest) {
  if (!openedFromAdmin(request)) {
    return NextResponse.redirect(new URL('/shops', request.url));
  }
  const form = await request.formData();
  return shopProfileRedirect(request, String(form.get('shopId') || '').trim());
}
