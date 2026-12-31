import { isAdminSession } from "@/lib/session"
import { adminWithdrawals } from "@/lib/withdrawal-records"
import { payoutsEnabled, reviewWithdrawal, WithdrawalError } from "@/lib/withdrawals"

export const maxDuration = 60

export async function GET() {
  if (!(await isAdminSession())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  return Response.json({ ...await adminWithdrawals(), payoutsEnabled: payoutsEnabled() },
    { headers: { "Cache-Control": "private, no-store" } })
}

export async function POST(request: Request) {
  if (!(await isAdminSession())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "Expected JSON." }, { status: 415 })
  }
  const body = await request.json().catch(() => null)
  if (typeof body?.id !== "string" || !body.id || !["CONFIRM", "REJECT"].includes(body.action)) {
    return Response.json({ error: "Invalid withdrawal or action." }, { status: 400 })
  }
  try {
    await reviewWithdrawal(body.id, body.action)
    return Response.json({ success: true }, { status: body.action === "CONFIRM" ? 202 : 200 })
  } catch (error) {
    if (error instanceof WithdrawalError) return Response.json({ error: error.message }, { status: error.status })
    console.error("[Admin withdrawal]", error)
    return Response.json({ error: "Unable to verify the decision. Refresh withdrawals to check." }, { status: 500 })
  }
}
