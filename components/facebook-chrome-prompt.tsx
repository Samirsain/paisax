"use client"

import { useEffect, useState } from "react"
import { ExternalLinkIcon, XIcon } from "lucide-react"
import { facebookChromeLink } from "@/lib/facebook-chrome"

const attemptKey = "paisax_facebook_chrome_attempted"

export function FacebookChromePrompt() {
  const [link, setLink] = useState<{ chrome: string; original: string } | null>(null)
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle")

  useEffect(() => {
    const original = window.location.href
    const chrome = facebookChromeLink(navigator.userAgent, original)
    if (!chrome) return

    // A WebView can silently block app launches until the visitor taps a link.
    const timer = window.setTimeout(() => setLink({ chrome, original }), 500)
    try {
      // Mark the tab first so an Android fallback or reload cannot loop.
      if (!sessionStorage.getItem(attemptKey)) {
        sessionStorage.setItem(attemptKey, "1")
        window.location.assign(chrome)
      }
    } catch {
      // Keep the manual options available when storage or navigation is blocked.
    }
    return () => window.clearTimeout(timer)
  }, [])

  if (!link) return null

  async function copyLink(original: string) {
    try {
      await navigator.clipboard.writeText(original)
      setCopyState("copied")
    } catch {
      setCopyState("manual")
    }
  }

  return (
    <aside aria-label="Open PaisaX outside Facebook" className="bg-[#0B1220] pt-[env(safe-area-inset-top)] text-white">
      <div className="mx-auto max-w-md p-3">
        <div className="flex items-center justify-between gap-2 text-sm font-bold">
          <a href={link.chrome} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-400 px-3 text-slate-950">
            Open in Chrome <ExternalLinkIcon className="size-4" aria-hidden />
          </a>
          <button type="button" className="min-h-11" onClick={() => copyLink(link.original)}>
            {copyState === "copied" ? "Copied!" : "Copy link"}
          </button>
          <button type="button" aria-label="Stay in Facebook" className="grid size-11 place-items-center" onClick={() => setLink(null)}>
            <XIcon className="size-5" aria-hidden />
          </button>
        </div>
        {copyState === "manual" && (
          <label className="mt-2 block text-xs">
            Copy this link and paste it in Chrome
            <input readOnly value={link.original} onFocus={(event) => event.target.select()}
              className="mt-1 w-full rounded bg-white p-2 text-base text-slate-950" />
          </label>
        )}
      </div>
    </aside>
  )
}
