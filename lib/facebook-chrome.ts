export function facebookChromeLink(userAgent: string, href: string) {
  if (!/\b(?:FBAN|FBAV|FB_IAB)\//i.test(userAgent)) return null
  if (/Instagram|Messenger|Orca-Android/i.test(userAgent)) return null

  const url = new URL(href)
  if (!["https:", "http:"].includes(url.protocol)) return null
  if (/^\/(admin|payment|api)(\/|$)/i.test(url.pathname)) return null

  // Preserve the original path, invite code, tracking parameters and fragment.
  const target = url.href.slice(url.protocol.length)
  if (/Android/i.test(userAgent)) {
    if (target.includes("#Intent;")) return null
    const scheme = url.protocol.slice(0, -1)
    return `intent:${target}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`
  }
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return `${url.protocol === "https:" ? "googlechromes" : "googlechrome"}:${target}`
  }
  return null
}
