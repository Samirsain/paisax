import { randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import type postgres from "postgres"
import { AeroPayResponseError, AeropayService } from "@/lib/aeropay"
import { db } from "@/lib/db"
import { canWithdrawToday, WITHDRAW_FEE_PCT, WITHDRAW_MIN } from "@/lib/game"
import { getCallbackUrl, PAYOUT_MAX } from "@/lib/gateway-config"
import { getUserWalletSummary } from "@/lib/wallet-ledger"
import {
  aeroPayPayoutStatus, needsWithdrawalApproval, payoutAmountMatches, payoutTransition, withdrawalStatus, type WithdrawalMethod,
} from "@/lib/withdrawal-status"

type BalanceType = "main" | "referral"
type Destination = {
  method: WithdrawalMethod
  accountName: string
  accountNumber: string
  bankName: string
  ifsc: string
}

type Withdrawal = {
  id: string
  user_id: string
  amount: number
  fee: number
  net_amount: number
  balance_type: BalanceType
  status: string
  method: WithdrawalMethod
  account_name: string
  account_number: string
  bank_name: string | null
  ifsc_code: string
  dispatch_state: string
  gateway_checked_at: Date | null
  gateway_transaction_id: string | null
  utr: string | null
  refunded_at: Date | null
}

type GatewayObservation = {
  orderNo: string
  orderState: string
  amount: string
  currency: string
  tradeNo: string
  utr: string
  code?: number
  message?: string
}

export class WithdrawalError extends Error {
  constructor(message: string, readonly status: number, readonly requiresPaidPlan = false) {
    super(message)
  }
}

export function payoutsEnabled() {
  return Boolean(
    process.env.AEROPAY_PAYOUT_ENABLED === "true" &&
    process.env.PAYMENT_TEST_MODE !== "true" &&
    process.env.AEROPAY_API_KEY &&
    process.env.AEROPAY_MERCHANT_ID &&
    getCallbackUrl().startsWith("https://")
  )
}

function field(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

export function parseDestination(body: Record<string, unknown>): Destination {
  const accountName = field(body.accountName)
  if (!/^[a-zA-Z][a-zA-Z ]{0,49}$/.test(accountName)) {
    throw new WithdrawalError("Enter the account holder's name using up to 50 English letters and spaces.", 400)
  }
  if (body.method === "UPI") {
    throw new WithdrawalError("Use a bank account and IFSC for this withdrawal.", 400)
  }
  if (body.method !== undefined && body.method !== "BANK") {
    throw new WithdrawalError("Choose a payment method.", 400)
  }
  const accountNumber = field(body.accountNumber)
  const ifsc = field(body.ifsc).toUpperCase()
  const bankName = field(body.bankName).slice(0, 120)
  if (!/^\d{6,20}$/.test(accountNumber) || !/^[A-Z]{4}0[A-Z\d]{6}$/.test(ifsc)) {
    throw new WithdrawalError("Enter a valid bank account number and 11-character IFSC.", 400)
  }
  return { method: "BANK", accountName, accountNumber, bankName, ifsc }
}

function indianMobile(phone: unknown) {
  return /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(field(phone))?.[1]
}

export async function hasPaidPlan(userId: string, sql: postgres.ISql = db) {
  const [result] = await sql<{ eligible: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM orders
      WHERE user_id = ${userId} AND plan_id NOT IN ('free', 'recharge') AND status = 'SUCCESS'
    ) AS eligible
  `
  return result.eligible
}

export async function saveBank(userId: string, bank: Destination, sql: postgres.ISql = db) {
  const [user] = await sql`
    UPDATE users
    SET bank_account_name = ${bank.accountName}, bank_account_number = ${bank.accountNumber},
        bank_name = ${bank.bankName || null}, bank_ifsc = ${bank.ifsc}, bank_updated_at = now()
    WHERE id = ${userId} RETURNING id
  `
  if (!user) throw new WithdrawalError("User not found.", 404)
}

function audit(sql: postgres.ISql, id: string, event: string, details: postgres.JSONValue = {}) {
  return sql`INSERT INTO withdrawal_events (withdrawal_id, event, details)
             VALUES (${id}, ${event}, ${sql.json(details)})`
}

export async function reserveWithdrawal(userId: string, key: string, body: Record<string, unknown>) {
  if (!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(key)) {
    throw new WithdrawalError("Missing or invalid withdrawal request key.", 400)
  }
  const amount = typeof body.amount === "number" || /^\d+$/.test(field(body.amount))
    ? Number(body.amount)
    : NaN
  if (!Number.isSafeInteger(amount) || amount < WITHDRAW_MIN || amount > PAYOUT_MAX) {
    throw new WithdrawalError(`Enter a whole amount between ₹${WITHDRAW_MIN} and ₹${PAYOUT_MAX.toLocaleString("en-IN")}.`, 400)
  }
  const balanceType = body.balanceType ?? "main"
  if (balanceType !== "main" && balanceType !== "referral") {
    throw new WithdrawalError("Choose a wallet.", 400)
  }
  const destination = parseDestination(body)
  return db.begin(async (sql) => {
    const [user] = await sql`SELECT id, phone FROM users WHERE id = ${userId} FOR UPDATE`
    if (!user) throw new WithdrawalError("User not found.", 404)

    const [existing] = await sql<Withdrawal[]>`
      SELECT * FROM withdrawals WHERE user_id = ${userId} AND idempotency_key = ${key}
    `
    if (existing) {
      if (
        existing.amount !== amount || existing.balance_type !== balanceType ||
        existing.method !== destination.method || existing.account_number !== destination.accountNumber ||
        existing.account_name !== destination.accountName || existing.ifsc_code !== destination.ifsc
      ) throw new WithdrawalError("This request key was already used for a different withdrawal.", 409)
      return existing
    }

    if (!indianMobile(user.phone)) throw new WithdrawalError("A valid Indian mobile number is required for a bank withdrawal.", 400)
    if (!canWithdrawToday()) throw new WithdrawalError("Withdrawals are available Monday to Friday.", 400)
    if (!(await hasPaidPlan(userId, sql))) {
      throw new WithdrawalError("A confirmed paid plan is required to withdraw.", 403, true)
    }

    const summary = await getUserWalletSummary(userId, sql)
    const available = balanceType === "referral" ? summary.referralAvailableBalance : summary.mainAvailableBalance
    if (amount > available) {
      throw new WithdrawalError(`Withdrawal exceeds the available balance of ₹${available.toLocaleString("en-IN")}.`, 400)
    }

    const id = `W_${randomUUID().replaceAll("-", "").toUpperCase()}`
    const fee = Math.round(amount * WITHDRAW_FEE_PCT / 100)
    const [withdrawal] = await sql<Withdrawal[]>`
      INSERT INTO withdrawals (
        id, user_id, amount, fee, net_amount, status, balance_type, method,
        account_name, account_number, bank_name, ifsc_code, idempotency_key, dispatch_state, next_check_at
      ) VALUES (
        ${id}, ${userId}, ${amount}, ${fee}, ${amount - fee}, 'PENDING', ${balanceType}, ${destination.method},
        ${destination.accountName}, ${destination.accountNumber}, ${destination.bankName || null},
        ${destination.ifsc}, ${key}, 'AWAITING_APPROVAL', NULL
      ) RETURNING *
    `
    await saveBank(userId, destination, sql)
    await audit(sql, id, "WALLET_RESERVED", { amount, fee, balanceType, method: destination.method })
    return withdrawal
  })
}

function gatewayError(error: unknown) {
  if (error instanceof AeroPayResponseError) {
    return { code: error.code, message: error.gatewayMessage?.slice(0, 500) }
  }
  return { message: "No valid response received from AeroPay." }
}

export async function reviewWithdrawal(id: string, action: "CONFIRM" | "REJECT") {
  await db.begin(async (sql) => {
    const [row] = await sql<Withdrawal[]>`SELECT * FROM withdrawals WHERE id = ${id} FOR UPDATE`
    if (!row) throw new WithdrawalError("Withdrawal not found.", 404)
    if (!needsWithdrawalApproval(row)) {
      throw new WithdrawalError("This withdrawal is no longer awaiting approval.", 409)
    }

    if (action === "REJECT") {
      // REJECTED releases the original reservation in the wallet ledger.
      await sql`
        UPDATE withdrawals SET status = 'REJECTED', dispatch_state = 'REJECTED',
          refunded_at = now(), updated_at = now(), next_check_at = NULL WHERE id = ${id}
      `
      await audit(sql, id, "ADMIN_REJECTED")
      await audit(sql, id, "WALLET_REFUNDED", { amount: row.amount, balanceType: row.balance_type })
      return
    }
    if (!payoutsEnabled()) throw new WithdrawalError("Bank payouts are paused. The request remains pending.", 503)
    await sql`
      UPDATE withdrawals SET dispatch_state = 'APPROVED', next_check_at = now(), updated_at = now()
      WHERE id = ${id}
    `
    await audit(sql, id, "ADMIN_CONFIRMED", { netAmount: row.net_amount })
  })

  // Commit the decision before contacting AeroPay. Cron can pick up a missed dispatch.
  if (action === "CONFIRM") {
    await dispatchWithdrawal(id).catch((error) => console.error("[Withdrawal dispatch]", error))
  }
}

async function dispatchWithdrawal(id: string) {
  if (!payoutsEnabled()) return
  const payout = await db.begin(async (sql) => {
    const [row] = await sql<(Withdrawal & { phone: string })[]>`
      UPDATE withdrawals w
      SET dispatch_state = 'ATTEMPTED', next_check_at = now() + interval '1 minute', updated_at = now()
      FROM users u
      WHERE w.id = ${id} AND w.user_id = u.id AND w.status = 'PENDING'
        AND w.dispatch_state = 'APPROVED' AND w.method = 'BANK'
      RETURNING w.*, u.phone
    `
    if (row) await audit(sql, id, "PAYOUT_SUBMISSION_STARTED")
    return row
  })
  if (!payout) return

  let event: string
  let response: { code?: number; message?: string; tradeNo?: string }
  try {
    const mobile = indianMobile(payout.phone)
    if (!mobile) throw new Error("Missing beneficiary mobile")
    response = await AeropayService.createPayoutOrder({
      orderNo: payout.id,
      amount: payout.net_amount.toFixed(2),
      acctName: payout.account_name,
      acctNo: payout.account_number,
      acctCode: payout.ifsc_code,
      mobile,
      notifyUrl: getCallbackUrl(),
    })
    event = "PAYOUT_SUBMISSION_ACCEPTED"
  } catch (error) {
    response = gatewayError(error)
    event = error instanceof AeroPayResponseError ? "PAYOUT_SUBMISSION_REJECTED" : "PAYOUT_SUBMISSION_UNCONFIRMED"
  }

  await db.begin(async (sql) => {
    await sql`
      UPDATE withdrawals
      SET gateway_response = ${sql.json(response)},
          gateway_transaction_id = COALESCE(gateway_transaction_id, ${response.tradeNo || null}),
          updated_at = now()
      WHERE id = ${id} AND gateway_checked_at IS NULL
    `
    await audit(sql, id, event, response)
  })
}

export async function recordGatewayPayout(id: string, observation: GatewayObservation, source: "WEBHOOK" | "QUERY") {
  return db.begin(async (sql) => {
    const [row] = await sql<Withdrawal[]>`
      SELECT * FROM withdrawals WHERE id = ${id} AND dispatch_state = 'ATTEMPTED' FOR UPDATE
    `
    if (!row) return

    const valid =
      observation.orderNo === id &&
      (!observation.currency || observation.currency.toUpperCase() === "INR") &&
      payoutAmountMatches(observation.amount, row.net_amount) &&
      (!row.gateway_transaction_id || !observation.tradeNo || row.gateway_transaction_id === observation.tradeNo)
    await audit(sql, id, valid ? source : `${source}_MISMATCH`, observation)
    if (!valid) return

    const observed = aeroPayPayoutStatus(observation.orderState)
    const current = withdrawalStatus(row.status, Boolean(row.gateway_checked_at))
    const next = payoutTransition(current, observed)
    if (current !== "PENDING" && observed !== next && observed !== "REVERSED") return

    const refunded = current !== "FAILED" && next === "FAILED"
    // The ledger releases the reservation when this row changes to FAILED.
    await sql`
      UPDATE withdrawals SET
        status = ${next}, gateway_checked_at = now(), updated_at = now(),
        gateway_response = ${sql.json(observation)},
        gateway_transaction_id = COALESCE(gateway_transaction_id, ${observation.tradeNo || null}),
        utr = COALESCE(utr, ${observation.utr || null}),
        refunded_at = CASE WHEN ${refunded} THEN now() ELSE refunded_at END,
        next_check_at = CASE ${next}
          WHEN 'PENDING' THEN now() + interval '1 minute'
          WHEN 'SUCCESS' THEN now() + interval '1 day'
          ELSE NULL
        END
      WHERE id = ${id}
    `
    if (refunded) {
      await audit(sql, id, "WALLET_REFUNDED", { amount: row.amount, balanceType: row.balance_type })
    }
  })
}

async function recordMissingPayout(id: string, response: { code?: number; message: string }) {
  await db.begin(async (sql) => {
    const [refunded] = await sql<{ amount: number; balance_type: BalanceType }[]>`
      UPDATE withdrawals SET status = 'FAILED', refunded_at = now(), updated_at = now(),
        gateway_checked_at = now(), next_check_at = NULL, gateway_response = ${sql.json(response)}
      WHERE id = ${id} AND status = 'PENDING' AND dispatch_state = 'ATTEMPTED'
        AND gateway_checked_at IS NULL AND gateway_transaction_id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM withdrawal_events
          WHERE withdrawal_id = ${id} AND event = 'PAYOUT_SUBMISSION_ACCEPTED'
        )
      RETURNING amount, balance_type
    `
    await audit(sql, id, "QUERY_ORDER_NOT_FOUND", response)
    if (refunded) {
      await audit(sql, id, "WALLET_REFUNDED", { amount: refunded.amount, balanceType: refunded.balance_type })
    }
  })
}

async function checkPayout(id: string) {
  const [claimed] = await db`
    UPDATE withdrawals SET next_check_at = now() +
      CASE WHEN status = 'SUCCESS' THEN interval '1 hour' ELSE interval '1 minute' END
    WHERE id = ${id} AND status IN ('PENDING', 'SUCCESS') AND dispatch_state = 'ATTEMPTED'
      AND COALESCE(next_check_at, gateway_checked_at + interval '1 day') <= now()
    RETURNING id
  `
  if (!claimed) return
  let observation
  try {
    observation = await AeropayService.queryPayoutOrder(id)
  } catch (error) {
    const response = gatewayError(error)
    if (error instanceof AeroPayResponseError && error.code === 500 && /OrderNo not exist/i.test(error.gatewayMessage ?? "")) {
      await recordMissingPayout(id, { code: error.code, message: response.message ?? "OrderNo not exist" })
      return
    }
    await db.begin(async (sql) => {
      await sql`
        UPDATE withdrawals SET gateway_response = ${sql.json(response)}, updated_at = now()
        WHERE id = ${id} AND status = 'PENDING'
      `
      await audit(sql, id, "QUERY_UNCONFIRMED", response)
    })
    return
  }
  await recordGatewayPayout(id, observation, "QUERY")
}

export async function reconcileWithdrawals() {
  if (!process.env.AEROPAY_API_KEY || !process.env.AEROPAY_MERCHANT_ID) return
  const rows = await db<{ id: string; dispatch_state: string }[]>`
    SELECT id, dispatch_state FROM withdrawals
    WHERE (dispatch_state = 'ATTEMPTED' AND status IN ('PENDING', 'SUCCESS')
      OR (dispatch_state = 'APPROVED' AND status = 'PENDING' AND ${payoutsEnabled()}))
      AND COALESCE(next_check_at, gateway_checked_at + interval '1 day') <= now()
    ORDER BY COALESCE(next_check_at, gateway_checked_at + interval '1 day') LIMIT 5
  `
  const queued = Promise.allSettled(rows.filter((row) => row.dispatch_state === "APPROVED").map(async (row) => {
    await dispatchWithdrawal(row.id).catch((error) => console.error("[Withdrawal dispatch]", error))
  }))
  const pending = rows.filter((row) => row.dispatch_state === "ATTEMPTED")
  for (const [index, row] of pending.entries()) {
    if (index > 0) await delay(1000)
    await checkPayout(row.id).catch((error) => console.error("[Withdrawal reconciliation]", error))
  }
  await queued
}
