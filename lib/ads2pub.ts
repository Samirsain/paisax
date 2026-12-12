// Ads2Pub affiliate tracking: visitors arrive as /register?ref=<link code>&click_id=<id>.
// See ADS2PUB_INTEGRATION.md for the full contract.

export const ADS2PUB_REF_COOKIE = "ads20_ref"
export const ADS2PUB_CLICK_COOKIE = "ads20_click"

// PaisaX invite codes are 6 characters; Ads2Pub link codes are 7-64. Never pin an exact length.
export function isAds2PubRef(value: string | null | undefined): value is string {
  return !!value && /^[A-Za-z0-9_-]{7,64}$/.test(value)
}

export function isAds2PubClickId(value: string | null | undefined): value is string {
  return !!value && /^[A-Za-z0-9_-]{1,64}$/.test(value)
}

/**
 * Tell Ads2Pub a visitor it sent has registered. Ads2Pub dedupes on uid, so a retry or a
 * second call for the same user never pays twice. Retries only transport failures and 5xx.
 */
export async function sendAds2PubPostback({ code, clickId, userId }: { code: string; clickId?: string; userId: string }) {
  const uid = `px_${userId}` // prefix keeps PaisaX ids apart from PaisaWin ids in Ads2Pub
  const secret = process.env.ADS20_POSTBACK_SECRET
  if (!secret) {
    console.error(`[ads2pub] ADS20_POSTBACK_SECRET is not set; postback skipped uid=${uid} code=${code}`)
    return
  }
  const base = (process.env.ADS20_POSTBACK_URL || "https://www.ads2pub.com").replace(/\/+$/, "")
  const body = JSON.stringify({ code, uid, type: "publisher", secret, ...(clickId ? { click_id: clickId } : {}) })

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`${base}/api/postback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(10_000),
      })
      const text = (await res.text()).slice(0, 300)
      if (res.status < 500) {
        console.log(`[ads2pub] uid=${uid} code=${code} attempt=${attempt} status=${res.status} body=${text}`)
        return
      }
      console.warn(`[ads2pub] uid=${uid} code=${code} attempt=${attempt} status=${res.status}`)
    } catch (err) {
      console.warn(`[ads2pub] uid=${uid} code=${code} attempt=${attempt} error=${err instanceof Error ? err.message : String(err)}`)
    }
    if (attempt < 4) await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)))
  }
  console.error(`[ads2pub] uid=${uid} code=${code} gave up after 4 attempts`)
}
