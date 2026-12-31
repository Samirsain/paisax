import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { clearSession, getUserId } from "@/lib/session"

export async function GET() {
  const uid = await getUserId()
  if (!uid) return NextResponse.json({ user: null })

  try {
    const [user] = await db`SELECT id, name, phone, invite_code FROM users WHERE id = ${uid} LIMIT 1`
    if (!user) {
      // User no longer exists in DB (wiped) — force logout by clearing cookie
      await clearSession("user")
      return NextResponse.json({ user: null, forceLogout: true })
    }
    return NextResponse.json({ user: { id: user.id, name: user.name, phone: user.phone, inviteCode: user.invite_code } })
  } catch {
    return NextResponse.json({ user: null })
  }
}
