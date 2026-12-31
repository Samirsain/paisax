import { connection, NextResponse } from "next/server"
import { db } from "@/lib/db"

function maskName(raw: string): string {
  const trimmed = (raw || "").trim()
  if (!trimmed) return "Investor"
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) {
    if (trimmed.length <= 3) return trimmed + "***"
    return trimmed.slice(0, 3) + "***"
  }
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1)}.`
}

function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
  if (seconds < 60) return "Just now"
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString("en-IN", { month: "short", day: "numeric" })
}

export async function GET() {
  await connection()
  try {
    const rows = await db`
      SELECT w.id, w.method, w.net_amount, w.updated_at, u.name
      FROM withdrawals w
      JOIN users u ON u.id = w.user_id
      WHERE w.status = 'SUCCESS' AND w.gateway_checked_at IS NOT NULL
      ORDER BY w.updated_at DESC
      LIMIT 20
    `
    const items = rows.map((row) => ({
      id: row.id,
      name: maskName(row.name),
      amount: Number(row.net_amount),
      status: "Successful",
      time: timeAgo(new Date(row.updated_at)),
      method: row.method === "UPI" ? "UPI" : "Bank transfer",
    }))
    return NextResponse.json({ success: true, items })
  } catch (err) {
    console.error("[Withdrawal Activity API Error]:", err)
    return NextResponse.json({ error: "Failed to fetch activity" }, { status: 500 })
  }
}
