import { createHash, randomBytes } from "node:crypto"
import { cookies } from "next/headers"
import { db } from "@/lib/db"

type Role = "user" | "admin"

const cookieNames = { user: "paisax_uid", admin: "paisax_admin_session" }
const maxAges = { user: 30 * 86400, admin: 7 * 86400 }

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

async function getSession(role: Role) {
  const token = (await cookies()).get(cookieNames[role])?.value
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined

  const [session] = await db<{ user_id: string | null }[]>`
    SELECT user_id FROM auth_sessions
    WHERE token_hash = ${tokenHash(token)} AND role = ${role} AND expires_at > now()
  `
  return session
}

export async function getUserId() {
  return (await getSession("user"))?.user_id
}

export async function isAdminSession() {
  return Boolean(await getSession("admin"))
}

export async function createSession(role: Role, userId: string | null = null) {
  await clearSession(role)
  const token = randomBytes(32).toString("base64url")
  const maxAge = maxAges[role]
  await db`
    INSERT INTO auth_sessions (token_hash, role, user_id, expires_at)
    VALUES (${tokenHash(token)}, ${role}, ${userId}, now() + ${maxAge} * interval '1 second')
  `
  const cookieStore = await cookies()
  cookieStore.set(cookieNames[role], token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge,
    path: "/",
  })
}

export async function clearSession(role: Role) {
  const cookieStore = await cookies()
  const token = cookieStore.get(cookieNames[role])?.value
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
    await db`DELETE FROM auth_sessions WHERE token_hash = ${tokenHash(token)} AND role = ${role}`
  }
  cookieStore.delete(cookieNames[role])
}
