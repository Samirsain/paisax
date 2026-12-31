import { type NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifySignature } from "@/lib/aeropay"
import { AEROPAY_CALLBACK_IP } from "@/lib/gateway-config"
import { creditOrderToUser } from "@/lib/order-credit"
import { recordGatewayPayout } from "@/lib/withdrawals"

/**
 * POST /api/payment/webhook
 *
 * Unified AeroPay callback for deposits, user payouts, and merchant payouts.
 * AeroPay sends { code, msg, data: { orderNo, orderState, amount, sign, ... } }
 *
 * Signature is verified on data{} fields only.
 *
 * Deposit state mapping is separate from payout state mapping.
 *
 * Routing by orderNo prefix:
 * - W_...  → payout (user withdrawal)
 * - MW_... → merchant payout (logged, not saved to DB)
 * - ORD_.. → deposit
 *
 * Responses:
 * - 200 "ok"  → processed, duplicate, or order not found
 * - 403 "invalid signature" → signature mismatch
 * - 500 "error" → wallet credit transaction failure
 */
export async function POST(req: NextRequest) {
  // ── Parse body (JSON or form-encoded) ───────────────────────────────
  let rawBody: Record<string, unknown>
  try {
    const ct = req.headers.get("content-type") ?? ""
    if (ct.includes("application/json")) {
      rawBody = await req.json()
    } else {
      const text = await req.text()
      rawBody = Object.fromEntries(new URLSearchParams(text))
    }
  } catch {
    return new NextResponse("error", { status: 400 })
  }
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return new NextResponse("error", { status: 400 })
  }

  // ── IP check (log-only, not hard block) ─────────────────────────────
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"

  if (clientIp !== AEROPAY_CALLBACK_IP) {
    console.warn(`[Webhook] Non-AeroPay IP: ${clientIp} (expected ${AEROPAY_CALLBACK_IP})`)
  }

  // ── Extract data{} (AeroPay wraps real data inside data field) ──────
  const data: Record<string, string> =
    typeof rawBody.data === "object" && rawBody.data !== null
      ? (rawBody.data as Record<string, string>)
      : (rawBody as Record<string, string>)

  const orderNo = String(data.orderNo ?? data.order_no ?? "")
  const orderState = Number(data.orderState ?? data.order_state ?? 0)
  const amount = String(data.amount ?? "0")
  // UTR: try businessNo → tradeNo → trade_no
  const utr = String(data.businessNo ?? data.tradeNo ?? data.trade_no ?? "")

  if (!orderNo) {
    console.warn("[Webhook] Missing orderNo in callback")
    return new NextResponse("ok", { status: 200 })
  }

  // ── Verify signature on data{} ──────────────────────────────────────
  if (!verifySignature(data)) {
    console.error(`[Webhook] Invalid signature for ${orderNo}`)
    return new NextResponse("invalid signature", { status: 403 })
  }
  if (data.merchNo && String(data.merchNo) !== process.env.AEROPAY_MERCHANT_ID) {
    return new NextResponse("merchant mismatch", { status: 403 })
  }

  console.log(`[Webhook] Received: orderNo=${orderNo}, state=${orderState}, amount=${amount}, utr=${utr}`)

  // ── Route by orderNo prefix ─────────────────────────────────────────
  try {
    if (orderNo.startsWith("W_")) {
      if (String(data.merchNo ?? "") !== process.env.AEROPAY_MERCHANT_ID) {
        return new NextResponse("merchant mismatch", { status: 403 })
      }
      await recordGatewayPayout(orderNo, {
        orderNo,
        orderState: String(data.orderState ?? data.order_state ?? ""),
        amount: String(data.amount ?? ""),
        currency: String(data.currency ?? ""),
        tradeNo: String(data.tradeNo ?? data.trade_no ?? ""),
        utr: String(data.utr ?? data.businessNo ?? ""),
        message: String(data.msg ?? "").slice(0, 500),
      }, "WEBHOOK")
      return new NextResponse("ok", { status: 200 })
    } else if (orderNo.startsWith("MW_")) {
      // Merchant withdrawals are not saved to DB; just log
      console.log(`[Webhook] Merchant payout ${orderNo}: state=${orderState}, utr=${utr}`)
      return new NextResponse("ok", { status: 200 })
    } else {
      return await handleDeposit(orderNo, orderState, amount, utr, data)
    }
  } catch (err) {
    console.error(`[Webhook] Error processing ${orderNo}:`, err)
    return new NextResponse("error", { status: 500 })
  }
}

// ── Deposit handler ───────────────────────────────────────────────────────

async function handleDeposit(
  orderNo: string,
  orderState: number,
  _amount: string,
  utr: string,
  rawData: Record<string, string>
) {
  // Fetch order from DB
  const [order] = await db`
    SELECT id, user_id, plan_id, amount, status, credited_to_wallet
    FROM orders WHERE id = ${orderNo} LIMIT 1
  `.catch(() => [undefined])

  if (!order) {
    console.warn(`[Webhook] Deposit order not found: ${orderNo}`)
    return new NextResponse("ok", { status: 200 })
  }

  // Save raw webhook data regardless of outcome
  await db`
    UPDATE orders
    SET webhook_payload = ${JSON.stringify(rawData)}::jsonb,
        webhook_received_at = now(),
        txn_id = ${utr || null},
        updated_at = now()
    WHERE id = ${orderNo}
  `.catch(() => {})

  // orderState = 1 → success
  if (orderState === 1) {
    // Idempotency: only credit if not already credited
    if (order.credited_to_wallet) {
      console.log(`[Webhook] Deposit ${orderNo} already credited — skipping`)
      return new NextResponse("ok", { status: 200 })
    }

    try {
      await creditOrderToUser(orderNo, utr)
      console.log(`[Webhook] Deposit ${orderNo} SUCCESS — credited to user ${order.user_id}`)
    } catch (creditErr) {
      console.error(`[Webhook] Failed to credit ${orderNo}:`, creditErr)
      return new NextResponse("error", { status: 500 })
    }

    return new NextResponse("ok", { status: 200 })
  } else {
    // Any non-1 state = failure — but don't overwrite a successful credit
    if (!order.credited_to_wallet) {
      await db`
        UPDATE orders SET status = 'FAILED', updated_at = now()
        WHERE id = ${orderNo} AND credited_to_wallet = false
      `.catch(() => {})
    }

    console.log(`[Webhook] Deposit ${orderNo} FAILED (state=${orderState})`)
    return new NextResponse("ok", { status: 200 })
  }
}

// Some gateways send GET for verification
export async function GET() {
  return new NextResponse("ok", { status: 200 })
}
