// Pure helpers for Click-to-WhatsApp ads tracking (C17): labels and the report summary.

/** One line naming the ad: campaign / ad name, falling back to the ad id. */
export function adTitle(ad) {
  if (!ad) return ''
  const name = ad.adName || ad.headline || (ad.adId ? `Ad ${ad.adId}` : 'Click-to-WhatsApp ad')
  return ad.campaignName ? `${ad.campaignName} / ${name}` : name
}

export const money = (v) => (v == null ? '–' : new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(v) || 0))

/** True when the report has nothing to show. */
export const isEmptyReport = (r) => !r || !Array.isArray(r.ads) || r.ads.length === 0
