"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import Image from "next/image"
import { RegistrationView } from "@/components/registration-view"
import { isAds2PubRef } from "@/lib/ads2pub"

function RegisterPageContent() {
  const searchParams = useSearchParams()
  const ref = searchParams.get("ref")
  // An Ads2Pub link code (7+ chars) is tracking, not a PaisaX invite code (6 chars)
  const inviteParam = searchParams.get("invite") || (ref && !isAds2PubRef(ref) ? ref : "")

  return (
    <div className="relative min-h-screen bg-[#0B1220] flex flex-col items-center justify-start pb-14 overflow-x-hidden selection:bg-amber-400/30">
      {/* Subtle dusk radial backdrop */}
      <div className="fixed inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,#162238_0%,#0B1220_55%,#070C16_100%)] pointer-events-none" />

      {/* Top Banner */}
      <div className="relative w-full max-w-md h-52 sm:h-60 overflow-hidden z-10">
        <Image
          src="/dairymilk/bannerr.png"
          alt="PaisaX Solar Banner"
          fill
          className="object-cover object-center"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0B1220]/30 to-[#0B1220]" />
      </div>

      {/* Card Wrapper with Floating Circular Logo */}
      <div className="relative -mt-14 w-full max-w-[400px] px-3 sm:px-4 z-10">
        <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-20">
          <div className="relative size-22 rounded-full border-4 border-white bg-[#0B1220] shadow-[0_12px_28px_rgba(0,0,0,0.6)] overflow-hidden ring-2 ring-amber-400/60">
            <Image
              src="/dairymilk/logo.png"
              alt="PaisaX Solar"
              fill
              className="object-cover"
              priority
            />
          </div>
        </div>

        <RegistrationView initialInviteCode={inviteParam} />
      </div>
    </div>
  )
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0B1220]" />}>
      <RegisterPageContent />
    </Suspense>
  )
}
