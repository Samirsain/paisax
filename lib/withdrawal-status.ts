export type WithdrawalStatus = "PENDING" | "SUCCESS" | "FAILED"
export type WithdrawalMethod = "BANK" | "UPI"

// QUEUED is the previous release's unsent queue. It also requires a decision.
export function needsWithdrawalApproval(row: {
  status: string
  method: WithdrawalMethod
  dispatch_state: string | null
  gateway_checked_at: Date | null
  gateway_transaction_id: string | null
  utr: string | null
  refunded_at: Date | null
}) {
  return row.status === "PENDING" && row.method === "BANK" &&
    (row.dispatch_state === "AWAITING_APPROVAL" || row.dispatch_state === "QUEUED") &&
    !row.gateway_checked_at && !row.gateway_transaction_id && !row.utr && !row.refunded_at
}

export const withdrawalLabels: Record<WithdrawalStatus, string> = {
  PENDING: "Pending",
  SUCCESS: "Successful",
  FAILED: "Failed",
}

export function withdrawalStatus(status: string, gatewayVerified: boolean): WithdrawalStatus {
  if (status === "SUCCESS" && gatewayVerified) return "SUCCESS"
  if (status === "REJECTED" || (status === "FAILED" && gatewayVerified)) return "FAILED"
  return "PENDING"
}

export function payoutTransition(current: WithdrawalStatus, observed: WithdrawalStatus | "REVERSED"): WithdrawalStatus {
  if (current === "FAILED") return current
  if (observed === "REVERSED") return "FAILED"
  if (current === "SUCCESS") return current
  return observed
}

export function aeroPayPayoutStatus(state: string): WithdrawalStatus | "REVERSED" {
  // Merchant Pay-Out order states. Closed is a rejected payout.
  switch (state) {
    case "1": return "SUCCESS"
    case "2":
    case "4": return "FAILED"
    case "5": return "REVERSED"
    default: return "PENDING"
  }
}

export function payoutAmountMatches(value: string, amount: number) {
  return /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) === amount
}
