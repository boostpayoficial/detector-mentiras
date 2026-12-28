export const CHECKOUT_BASE_URL = 'https://checkout.instaboost.com.br/checkout/voxtruth';

/**
 * Builds the checkout URL forwarding EVERY query parameter present on the
 * current page URL (utm_source, utm_campaign, fbclid, src, sck, etc.)
 * so no tracking/attribution data is ever lost.
 */
export function buildTrackedCheckoutUrl(baseUrl = CHECKOUT_BASE_URL) {
  try {
    const target = new URL(baseUrl);
    if (typeof window !== 'undefined' && window.location?.search) {
      const incoming = new URLSearchParams(window.location.search);
      incoming.forEach((value, key) => {
        target.searchParams.set(key, value);
      });
    }
    return target.toString();
  } catch {
    const search = typeof window !== 'undefined' ? window.location?.search || '' : '';
    return search ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${search.slice(1)}` : baseUrl;
  }
}
