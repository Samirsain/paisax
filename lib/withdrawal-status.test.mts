import assert from "node:assert/strict"
import { test } from "node:test"
import { aeroPayPayoutStatus, needsWithdrawalApproval, payoutAmountMatches, payoutTransition, withdrawalStatus } from "./withdrawal-status.ts"

test("only unsent pending bank requests can be confirmed or rejected", () => {
  const request = {
    status: "PENDING", method: "BANK", dispatch_state: "AWAITING_APPROVAL",
    gateway_checked_at: null, gateway_transaction_id: null, utr: null, refunded_at: null,
  } as const
  assert.equal(needsWithdrawalApproval(request), true)
  assert.equal(needsWithdrawalApproval({ ...request, dispatch_state: "QUEUED" }), true)
  for (const dispatch_state of [null, "APPROVED", "ATTEMPTED", "REJECTED", "unknown"]) {
    assert.equal(needsWithdrawalApproval({ ...request, dispatch_state }), false)
  }
  for (const status of ["SUCCESS", "FAILED", "REJECTED", "APPROVED"]) {
    assert.equal(needsWithdrawalApproval({ ...request, status }), false)
  }
  assert.equal(needsWithdrawalApproval({ ...request, method: "UPI" }), false)
  assert.equal(needsWithdrawalApproval({ ...request, gateway_transaction_id: "trade" }), false)
  assert.equal(needsWithdrawalApproval({ ...request, gateway_checked_at: new Date() }), false)
  assert.equal(needsWithdrawalApproval({ ...request, utr: "reference" }), false)
  assert.equal(needsWithdrawalApproval({ ...request, refunded_at: new Date() }), false)
})

test("AeroPay closures fail and remitting payouts stay pending", () => {
  assert.deepEqual(
    ["0", "1", "2", "3", "4", "5", "6", "unknown"].map(aeroPayPayoutStatus),
    ["PENDING", "SUCCESS", "FAILED", "PENDING", "FAILED", "REVERSED", "PENDING", "PENDING"],
  )
})

test("only a gateway-confirmed success is displayed as successful", () => {
  for (const status of ["APPROVED", "PAID", "SUCCESS", "FAILED", "PROCESSING"]) {
    assert.equal(withdrawalStatus(status, false), "PENDING")
  }
  assert.equal(withdrawalStatus("SUCCESS", true), "SUCCESS")
  assert.equal(withdrawalStatus("FAILED", true), "FAILED")
  assert.equal(withdrawalStatus("REJECTED", false), "FAILED")
})

test("terminal transitions are safe under replay and out-of-order callbacks", () => {
  assert.equal(payoutTransition("PENDING", "PENDING"), "PENDING")
  assert.equal(payoutTransition("PENDING", "SUCCESS"), "SUCCESS")
  assert.equal(payoutTransition("PENDING", "FAILED"), "FAILED")
  assert.equal(payoutTransition("PENDING", "REVERSED"), "FAILED")
  assert.equal(payoutTransition("SUCCESS", "PENDING"), "SUCCESS")
  assert.equal(payoutTransition("SUCCESS", "FAILED"), "SUCCESS")
  assert.equal(payoutTransition("SUCCESS", "REVERSED"), "FAILED")
  assert.equal(payoutTransition("FAILED", "SUCCESS"), "FAILED")
  assert.equal(payoutTransition("FAILED", "REVERSED"), "FAILED")
})

test("a payout confirmation must match the full net amount", () => {
  assert.equal(payoutAmountMatches("388", 388), true)
  assert.equal(payoutAmountMatches("388.00", 388), true)
  for (const amount of ["", "388.001", "388.01", "388 rupees", "3.88e2", "387.00"]) {
    assert.equal(payoutAmountMatches(amount, 388), false)
  }
})
