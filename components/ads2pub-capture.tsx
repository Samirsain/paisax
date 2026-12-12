"use client"

import { useEffect } from "react"
import { ADS2PUB_CLICK_COOKIE, ADS2PUB_REF_COOKIE, isAds2PubClickId, isAds2PubRef } from "@/lib/ads2pub"

// Stores the Ads2Pub link code and click id from the landing URL for 30 days, first touch wins,
// so the signup API can credit the publisher even if the visitor browses before registering.
export function Ads2PubCapture() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const ref = params.get("ref")
    if (!isAds2PubRef(ref)) return
    if (document.cookie.split("; ").some((c) => c.startsWith(`${ADS2PUB_REF_COOKIE}=`))) return

    const attrs = `; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`
    document.cookie = `${ADS2PUB_REF_COOKIE}=${ref}${attrs}`
    const clickId = params.get("click_id")
    if (isAds2PubClickId(clickId)) document.cookie = `${ADS2PUB_CLICK_COOKIE}=${clickId}${attrs}`
  }, [])
  return null
}
