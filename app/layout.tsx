import type { Metadata, Viewport } from "next"
import { Plus_Jakarta_Sans, DM_Sans } from "next/font/google"
import { AppShell } from "@/components/app-shell"
import { Toaster } from "@/components/ui/sonner"
import { NotificationProvider } from "@/components/notification-provider"
import { AuthProvider } from "@/lib/auth"
import { Ads2PubCapture } from "@/components/ads2pub-capture"
import { FacebookChromePrompt } from "@/components/facebook-chrome-prompt"
import "./globals.css"

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
})

const dmSans = DM_Sans({
  variable: "--font-dm",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
})

export const metadata: Metadata = {
  title: "PaisaX Solar · 30-Day Daily Earning Plans",
  description:
    "Subscribe to 30-day solar plans and collect daily returns directly to your wallet.",
  applicationName: "PaisaX",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "PaisaX",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
}

export const viewport: Viewport = { themeColor: "#0B1220", viewportFit: "cover" }

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${dmSans.variable} antialiased`}
    >
      {/* Extensions such as ColorZilla add attributes to <body> before React loads. */}
      <body className="min-h-dvh" suppressHydrationWarning>
        <AuthProvider>
          <NotificationProvider />
          <Ads2PubCapture />
          <FacebookChromePrompt />
          <AppShell>{children}</AppShell>
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  )
}
