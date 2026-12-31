import { type NextRequest, NextResponse } from "next/server"
import { clearSession, createSession, isAdminSession } from "@/lib/session"

const ADMIN_PASS = process.env.ADMIN_PASSWORD

export async function POST(req: NextRequest) {
  try {
    const { password } = await req.json().catch(() => ({}))

    if (!ADMIN_PASS || password !== ADMIN_PASS) {
      return NextResponse.json({ error: "Invalid admin password" }, { status: 401 })
    }

    await createSession("admin")

    return NextResponse.json({ success: true })
  } catch (err) {
    return NextResponse.json({ error: "Authentication failed" }, { status: 500 })
  }
}

export async function GET() {
  const authenticated = await isAdminSession()
  return NextResponse.json({ authenticated })
}

export async function DELETE() {
  await clearSession("admin")
  return NextResponse.json({ success: true })
}
