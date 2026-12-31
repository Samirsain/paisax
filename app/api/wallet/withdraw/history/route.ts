import { getUserId } from "@/lib/session"
import { userWithdrawals } from "@/lib/withdrawal-records"

export async function GET() {
  const uid = await getUserId()
  try {
    if (!uid) return Response.json({ error: "Please log in to view your withdrawals." }, { status: 401 })
    const withdrawals = await userWithdrawals(uid)
    return Response.json({ withdrawals }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    console.error("[Withdrawal history]", error)
    return Response.json({ error: "Unable to load withdrawal history." }, { status: 500 })
  }
}
