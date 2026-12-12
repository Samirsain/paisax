"use client"

import { useEffect, useState, useRef } from "react"
import Image from "next/image"
import gsap from "gsap"
import { DownloadIcon, XIcon, ShareIcon, PlusSquareIcon } from "lucide-react"
import { useInstall } from "@/lib/install"

export function PwaInstallPrompt() {
  const { status, install } = useInstall()
  const [visible, setVisible] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (status === "installed") return

    try {
      const dismissed = localStorage.getItem("paisax_pwa_dismissed_at")
      if (dismissed) {
        const passed = Date.now() - parseInt(dismissed, 10)
        if (passed < 24 * 60 * 60 * 1000) return
      }
    } catch {}

    const timer = setTimeout(() => {
      setVisible(true)
    }, 2200)

    return () => clearTimeout(timer)
  }, [status])

  // GSAP smooth popup entrance
  useEffect(() => {
    if (!visible || !popupRef.current) return
    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        popupRef.current,
        { opacity: 0, y: 20, scale: 0.96 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.42,
          ease: "power3.out",
          clearProps: "transform",
        }
      )
    })
    return () => mm.revert()
  }, [visible, showGuide])

  const handleDismiss = () => {
    const dismiss = () => {
      setVisible(false)
      setShowGuide(false)
      try {
        localStorage.setItem("paisax_pwa_dismissed_at", Date.now().toString())
      } catch {}
    }

    if (!popupRef.current) {
      dismiss()
      return
    }

    const mm = gsap.matchMedia()
    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        reduced: "(prefers-reduced-motion: reduce)",
      },
      (ctx) => {
        const { reduced } = ctx.conditions as { reduced: boolean }
        if (reduced) {
          dismiss()
        } else {
          gsap.to(popupRef.current, {
            opacity: 0,
            y: 14,
            scale: 0.97,
            duration: 0.22,
            ease: "power2.in",
            onComplete: dismiss,
          })
        }
      }
    )
  }

  const handleInstall = async () => {
    if (status === "prompt") {
      try {
        await install()
        setVisible(false)
      } catch {}
    } else {
      setShowGuide(true)
    }
  }

  if (!visible || status === "installed") return null

  return (
    <div className="fixed bottom-20 inset-x-3.5 sm:inset-x-auto sm:right-6 sm:bottom-6 z-50 sm:w-[360px] mx-auto pointer-events-none">
      <div
        ref={popupRef}
        role="dialog"
        aria-label="Install PaisaX Solar App"
        className={
          showGuide
            ? "pointer-events-auto relative rounded-[26px] bg-white/95 backdrop-blur-xl ring-1 ring-slate-200/90 p-4 shadow-[0_16px_40px_-10px_rgba(11,18,32,0.18)] text-slate-900"
            : "pointer-events-auto relative rounded-full bg-white/95 backdrop-blur-xl ring-1 ring-slate-200/90 py-2 pl-2.5 pr-2.5 shadow-[0_14px_34px_-10px_rgba(11,18,32,0.18)] text-slate-900"
        }
      >
        {!showGuide ? (
          /* Minimal Light Pill Popup */
          <div className="flex items-center gap-2.5">
            {/* Circular App Logo */}
            <div className="relative size-10 shrink-0 rounded-full overflow-hidden ring-1 ring-slate-200 bg-[#0B1220]">
              <Image
                src="/icon-192.png"
                alt="PaisaX App Logo"
                width={40}
                height={40}
                className="size-full object-cover"
              />
            </div>

            {/* Minimal Copy */}
            <div className="flex-1 min-w-0">
              <p className="font-heading text-xs font-bold text-slate-900 tracking-tight truncate">
                PaisaX Solar
              </p>
              <p className="text-[11px] font-medium text-slate-500 truncate">
                1-tap daily income app
              </p>
            </div>

            {/* Rounded Pill Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleInstall}
                className="inline-flex items-center gap-1 rounded-full bg-[#0B1220] hover:bg-[#16223A] px-3.5 py-2 text-[11px] font-bold text-white shadow-xs active:scale-95 transition-all cursor-pointer"
              >
                <DownloadIcon className="size-3.5 text-amber-400" strokeWidth={2.2} />
                <span>Install</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Later"
                className="inline-flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-600 active:scale-95 transition-all cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
        ) : (
          /* Clean Light Install Guide Popup */
          <div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close"
              className="absolute top-3 right-3 flex size-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <XIcon className="size-3.5" />
            </button>

            <div className="flex items-center gap-2.5 pr-8 mb-3">
              <div className="relative size-9 shrink-0 rounded-full overflow-hidden ring-1 ring-slate-200 bg-[#0B1220]">
                <Image
                  src="/icon-192.png"
                  alt="PaisaX App Logo"
                  width={36}
                  height={36}
                  className="size-full object-cover"
                />
              </div>
              <div>
                <h4 className="font-heading text-xs font-bold text-slate-900">
                  {status === "ios" ? "Install on iPhone / iPad" : "Add PaisaX to Home Screen"}
                </h4>
                <p className="text-[11px] text-slate-500">Takes under 5 seconds</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 ring-1 ring-slate-200/80 p-3 text-[11px] text-slate-700 space-y-2">
              {status === "ios" ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      1
                    </span>
                    <span>
                      Tap Safari <strong className="text-slate-900">Share</strong>{" "}
                      <ShareIcon className="inline size-3.5 text-sky-600 ml-0.5" />
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      2
                    </span>
                    <span>
                      Tap <strong className="text-slate-900">Add to Home Screen</strong>{" "}
                      <PlusSquareIcon className="inline size-3.5 text-amber-600 ml-0.5" />
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                    1
                  </span>
                  <span>
                    Open browser menu (⋮) and tap{" "}
                    <strong className="text-slate-900">Install App</strong> or{" "}
                    <strong className="text-slate-900">Add to Home Screen</strong>
                  </span>
                </div>
              )}
            </div>

            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={handleDismiss}
                className="rounded-full bg-[#0B1220] hover:bg-[#16223A] px-4 py-1.5 text-[11px] font-bold text-white cursor-pointer active:scale-95 transition-all"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
