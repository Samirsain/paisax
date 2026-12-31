import { createHash, timingSafeEqual } from "node:crypto"
import { db } from "@/lib/db"
import { reconcileWithdrawals } from "@/lib/withdrawals"

export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const authorization = request.headers.get("authorization")
  const digest = (value: string) => createHash("sha256").update(value).digest()
  if (!secret || !authorization || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return new Response("Unauthorized", { status: 401 })
  }

  await reconcileWithdrawals()
  await db`DELETE FROM auth_sessions WHERE expires_at <= now()`
  return Response.json({ ok: true })
}
