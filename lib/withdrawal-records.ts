import { db } from "@/lib/db"
import { needsWithdrawalApproval, withdrawalStatus, type WithdrawalMethod, type WithdrawalStatus } from "@/lib/withdrawal-status"

export interface WithdrawalRecord {
  id: string
  amount: number
  netAmount: number
  method: WithdrawalMethod
  status: WithdrawalStatus
  awaitingApproval: boolean
  rejected: boolean
  utr: string | null
  gatewayTransactionId: string | null
  createdAt: string
  refunded: boolean
  legacy: boolean
}

export interface AdminWithdrawalRecord extends WithdrawalRecord {
  userId: string
  userName: string
  accountName: string
  destination: string
  bankName: string | null
  ifsc: string
  gatewayResponse: Record<string, unknown> | null
  dispatchState: string | null
  legacyStatus: string | null
}

export interface WithdrawalSummary {
  requests: number
  pending: number
  awaitingApproval: number
  successful: number
  failed: number
  amount: number
  pendingAmount: number
}

type Row = {
  id: string
  amount: number
  net_amount: number
  method: WithdrawalMethod
  status: string
  utr: string | null
  gateway_transaction_id: string | null
  created_at: Date
  gateway_checked_at: Date | null
  refunded_at: Date | null
  dispatch_state: string | null
}

function serialize(row: Row): WithdrawalRecord {
  const verified = Boolean(row.gateway_checked_at)
  return {
    id: row.id,
    amount: row.amount,
    netAmount: row.net_amount,
    method: row.method,
    status: withdrawalStatus(row.status, verified),
    awaitingApproval: needsWithdrawalApproval(row),
    rejected: row.status === "REJECTED",
    utr: row.utr,
    gatewayTransactionId: row.gateway_transaction_id,
    createdAt: row.created_at.toISOString(),
    refunded: Boolean(row.refunded_at),
    legacy: !row.dispatch_state,
  }
}

export async function userWithdrawals(userId: string) {
  const rows = await db<(Row & { account_number: string })[]>`
    SELECT id, amount, net_amount, method, status, utr, gateway_transaction_id,
      created_at, gateway_checked_at, refunded_at, dispatch_state, account_number
    FROM withdrawals WHERE user_id = ${userId} ORDER BY created_at DESC, id DESC
  `
  return rows.map((row) => ({
    ...serialize(row),
    maskedDestination: row.method === "UPI"
      ? row.account_number.replace(/^(.{1,2})[^@]*@/, "$1•••@")
      : `•••• ${row.account_number.slice(-4)}`,
  }))
}

export async function adminWithdrawals() {
  const rows = await db<(Row & {
    user_id: string
    user_name: string
    account_name: string
    account_number: string
    bank_name: string | null
    ifsc_code: string
    gateway_response: Record<string, unknown> | null
  })[]>`
    SELECT w.id, w.amount, w.net_amount, w.method, w.status, w.utr, w.gateway_transaction_id,
      w.created_at, w.gateway_checked_at, w.refunded_at, w.dispatch_state,
      w.user_id, u.name AS user_name, w.account_name, w.account_number,
      w.bank_name, w.ifsc_code, w.gateway_response
    FROM withdrawals w JOIN users u ON u.id = w.user_id
    ORDER BY w.created_at DESC, w.id DESC
  `

  const withdrawals: AdminWithdrawalRecord[] = rows.map((row) => ({
    ...serialize(row),
    userId: row.user_id,
    userName: row.user_name,
    accountName: row.account_name,
    destination: row.account_number,
    bankName: row.bank_name,
    ifsc: row.ifsc_code,
    gatewayResponse: row.gateway_response,
    dispatchState: row.dispatch_state,
    legacyStatus: row.dispatch_state ? null : row.status,
  }))

  const summary: WithdrawalSummary = { requests: withdrawals.length, pending: 0, awaitingApproval: 0, successful: 0, failed: 0, amount: 0, pendingAmount: 0 }
  for (const record of withdrawals) {
    summary.amount += record.amount
    if (record.awaitingApproval) summary.awaitingApproval++
    if (record.status === "SUCCESS") summary.successful++
    else if (record.status === "FAILED") summary.failed++
    else {
      summary.pending++
      summary.pendingAmount += record.amount
    }
  }
  return { withdrawals, summary }
}
