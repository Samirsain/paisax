/**
 * AeroPay payment gateway client.
 * API base: https://api.aeropay11.live
 *
 * All requests are JSON POST with MD5 signature.
 * Response: { code: 0, msg: "success", data: { ... } }
 */

import crypto from "crypto"

// ── Config ──────────────────────────────────────────────────────────────────

const BASE_URL = process.env.AEROPAY_BASE_URL ?? "https://api.aeropay11.live"
const MERCHANT_ID = process.env.AEROPAY_MERCHANT_ID ?? ""
const API_KEY = process.env.AEROPAY_API_KEY ?? ""
const TIMEOUT_MS = parseInt(process.env.AEROPAY_TIMEOUT_MS ?? "20000", 10)

if (!MERCHANT_ID) console.warn("[AeroPay] AEROPAY_MERCHANT_ID is not set — API calls will fail")
if (!API_KEY) console.warn("[AeroPay] AEROPAY_API_KEY is not set — API calls will fail")

// ── MD5 helper ──────────────────────────────────────────────────────────────

function md5(input: string): string {
  return crypto.createHash("md5").update(input, "utf8").digest("hex").toLowerCase()
}

// ── Signature ───────────────────────────────────────────────────────────────

/**
 * Build MD5 signature for outgoing requests and incoming webhooks.
 * 1. Take all params, remove `sign` and empty values.
 * 2. Sort keys alphabetically.
 * 3. Join as k1=v1&k2=v2&…
 * 4. Append API_KEY directly (no separator).
 * 5. MD5 hex lowercase.
 */
export function buildSignature(params: Record<string, string | number | null | undefined>): string {
  const filtered: Record<string, string> = {}
  for (const [k, v] of Object.entries(params)) {
    if (k === "sign" || v === undefined || v === null || v === "") continue
    filtered[k] = String(v)
  }
  const sorted = Object.keys(filtered).sort()
  const source = sorted.map((k) => `${k}=${filtered[k]}`).join("&")
  return md5(source + API_KEY)
}

/**
 * Verify an incoming webhook signature.
 * Only the fields inside `data{}` are signed.
 */
export function verifySignature(data: Record<string, string | number | null | undefined>): boolean {
  const signature = String(data.sign ?? "")
  if (!API_KEY || !/^[a-f\d]{32}$/i.test(signature)) return false
  if (Object.values(data).some((value) => value != null && typeof value !== "string" && typeof value !== "number")) {
    return false
  }
  return crypto.timingSafeEqual(Buffer.from(buildSignature(data), "hex"), Buffer.from(signature, "hex"))
}

export class AeroPayResponseError extends Error {
  constructor(readonly code: number, readonly gatewayMessage: string) {
    super("AeroPay returned an error")
  }
}

// ── HTTP helper ─────────────────────────────────────────────────────────────

async function post<T = Record<string, unknown>>(
  path: string,
  body: Record<string, string | number>,
  idempotencyKey?: string,
  timeoutMs = TIMEOUT_MS
): Promise<{ code: number; msg: string; data: T }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
      redirect: "error",
    })

    const json = await res.json()
    if (!res.ok || !Number.isInteger(json?.code)) throw new Error("AeroPay returned an invalid response")
    return json as { code: number; msg: string; data: T }
  } finally {
    clearTimeout(timer)
  }
}

// ── AeropayService ──────────────────────────────────────────────────────────

export const AeropayService = {
  /**
   * Create a deposit (pay-in) order.
   * POST /api/payIn
   *
   * @returns Payment URL on success, throws on error/timeout.
   */
  async createPaymentSession(params: {
    orderNo: string
    amount: string          // e.g. "500.00"
    notifyUrl?: string
    returnUrl?: string
  }): Promise<{ payUrl: string; tradeNo?: string }> {
    const body: Record<string, string | number> = {
      merchNo: MERCHANT_ID,
      orderNo: params.orderNo,
      amount: params.amount,
      currency: "INR",
    }
    if (params.notifyUrl) body.notifyUrl = params.notifyUrl
    if (params.returnUrl) body.returnUrl = params.returnUrl
    body.sign = buildSignature(body)

    console.log("[AeroPay] payIn request:", { orderNo: params.orderNo, amount: params.amount })

    const res = await post<Record<string, string>>(
      "/api/payIn",
      body
    )

    if (res.code !== 0) {
      throw new Error(`AeroPay payIn failed: ${res.msg ?? "unknown error"} (code ${res.code})`)
    }

    // Payment URL can be in various fields
    const payUrl =
      res.data?.code_url ??
      res.data?.codeUrl ??
      res.data?.pay_url ??
      res.data?.payUrl ??
      res.data?.url ??
      ""

    if (!payUrl) {
      throw new Error("AeroPay payIn: no payment URL in response")
    }

    return {
      payUrl,
      tradeNo: res.data?.tradeNo ?? res.data?.trade_no ?? undefined,
    }
  },

  /**
   * Create a payout order (user withdrawal or merchant withdraw).
   * POST /api/payOut
   */
  async createPayoutOrder(params: {
    orderNo: string
    amount: string          // e.g. "500.00"
    acctName: string        // holder name — English letters and spaces only
    acctNo: string          // bank account number
    acctCode: string        // IFSC code
    mobile: string
    notifyUrl: string
  }): Promise<{ tradeNo?: string; code: number; message: string }> {
    const body: Record<string, string | number> = {
      merchNo: MERCHANT_ID,
      orderNo: params.orderNo,
      amount: params.amount,
      currency: "INR",
      acctName: params.acctName,
      acctNo: params.acctNo,
      acctCode: params.acctCode,
      mobile: params.mobile,
      notifyUrl: params.notifyUrl,
    }
    body.sign = buildSignature(body)

    console.log("[AeroPay] payOut request:", {
      orderNo: params.orderNo,
      amount: params.amount,
      acctNo: "***" + params.acctNo.slice(-4),
    })

    const res = await post<Record<string, string>>(
      "/api/payOut",
      body,
      params.orderNo
    )

    if (res.code !== 0) {
      throw new AeroPayResponseError(res.code, res.msg)
    }

    return {
      tradeNo: res.data?.tradeNo ?? res.data?.trade_no ?? undefined,
      code: res.code,
      message: res.msg,
    }
  },

  /**
   * Query merchant balance.
   * POST /api/balance
   */
  async getBalance(): Promise<{ balance: string; frozen?: string }> {
    const body: Record<string, string | number> = {
      merchNo: MERCHANT_ID,
      timestamp: String(Date.now()),
      currency: "INR",
    }
    body.sign = buildSignature(body)

    const res = await post<Record<string, string>>("/api/balance", body)
    if (res.code !== 0) {
      throw new Error(`AeroPay balance query failed: ${res.msg}`)
    }

    return {
      balance: res.data?.availBal ?? res.data?.balance ?? "0",
      frozen: res.data?.froBal ?? res.data?.frozen ?? "0",
    }
  },

  /**
   * Query deposit order status.
   * POST /api/payIn/query
   */
  async queryOrder(orderNo: string): Promise<{
    orderState: number
    amount: string
    tradeNo?: string
  }> {
    const body: Record<string, string | number> = {
      merchNo: MERCHANT_ID,
      orderNo,
    }
    body.sign = buildSignature(body)

    const res = await post<Record<string, string | number>>("/api/payIn/query", body)
    if (res.code !== 0) {
      throw new Error(`AeroPay query failed: ${res.msg}`)
    }

    return {
      orderState: Number(res.data?.orderState ?? 0),
      amount: String(res.data?.amount ?? "0"),
      tradeNo: String(res.data?.tradeNo ?? res.data?.trade_no ?? ""),
    }
  },

  /**
   * Query payout order status.
   * POST /api/payOut/query
   */
  async queryPayoutOrder(orderNo: string): Promise<{
    orderNo: string
    orderState: string
    amount: string
    currency: string
    tradeNo: string
    utr: string
    code: number
    message: string
  }> {
    const body: Record<string, string | number> = {
      merchNo: MERCHANT_ID,
      orderNo,
    }
    body.sign = buildSignature(body)

    const res = await post<Record<string, string | number>>("/api/payOut/query", body, undefined, Math.min(TIMEOUT_MS, 8000))
    if (res.code !== 0) {
      throw new AeroPayResponseError(res.code, res.msg)
    }
    if (!res.data || !verifySignature(res.data)) throw new Error("Invalid AeroPay payout query signature")
    if (res.data?.merchNo && String(res.data.merchNo) !== MERCHANT_ID) throw new Error("AeroPay merchant mismatch")

    return {
      orderNo: String(res.data?.orderNo ?? res.data?.order_no ?? ""),
      orderState: String(res.data?.orderState ?? res.data?.order_state ?? ""),
      amount: String(res.data?.amount ?? ""),
      currency: String(res.data?.currency ?? ""),
      tradeNo: String(res.data?.tradeNo ?? res.data?.trade_no ?? ""),
      utr: String(res.data?.utr ?? res.data?.businessNo ?? ""),
      code: res.code,
      message: String(res.data?.msg ?? res.msg ?? "").slice(0, 500),
    }
  },

  /** Verify incoming webhook signature (convenience wrapper). */
  verifySignature,
}

export default AeropayService
