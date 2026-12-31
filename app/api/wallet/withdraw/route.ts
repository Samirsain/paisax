import { type NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getUserId } from "@/lib/session"
import { getUserWalletSummary } from "@/lib/wallet-ledger"
import { needsWithdrawalApproval, withdrawalStatus } from "@/lib/withdrawal-status"
import {
  hasPaidPlan, parseDestination, payoutsEnabled,
  reserveWithdrawal, saveBank, WithdrawalError,
} from "@/lib/withdrawals"

function errorResponse(error: unknown) {
  if (error instanceof WithdrawalError) {
    return NextResponse.json(
      { error: error.message, requiresPaidPlan: error.requiresPaidPlan },
      { status: error.status }
    )
  }
  console.error("[Withdrawal API]", error)
  return NextResponse.json({ error: "Unable to process withdrawal details." }, { status: 500 })
}

export async function GET() {
  const uid = await getUserId()
  try {
    if (!uid) return NextResponse.json({ error: "Please log in." }, { status: 401 })

    const [user] = await db`
      SELECT bank_account_name, bank_account_number, bank_name, bank_ifsc
      FROM users WHERE id = ${uid}
    `
    const [lastBank] = user?.bank_account_number ? [] : await db`
      SELECT account_name, account_number, bank_name, ifsc_code FROM withdrawals
      WHERE user_id = ${uid} AND method = 'BANK' AND account_number <> '' AND ifsc_code <> ''
      ORDER BY created_at DESC LIMIT 1
    `
    const accountNumber = user?.bank_account_number || lastBank?.account_number || ""
    const bankDetails = accountNumber ? {
      accountName: user?.bank_account_name || lastBank?.account_name || "",
      accountNumber,
      bankName: user?.bank_name || lastBank?.bank_name || "",
      ifsc: user?.bank_ifsc || lastBank?.ifsc_code || "",
    } : null
    const summary = await getUserWalletSummary(uid)
    return NextResponse.json({
      success: true,
      payoutsEnabled: payoutsEnabled(),
      hasSavedBank: Boolean(bankDetails),
      hasPaidPlan: await hasPaidPlan(uid),
      coins: summary.availableBalance,
      availableBalance: summary.availableBalance,
      mainAvailableBalance: summary.mainAvailableBalance,
      mainTotalEarned: summary.mainTotalEarned,
      mainPendingWithdrawn: summary.mainPendingWithdrawn,
      mainApprovedWithdrawn: summary.mainApprovedWithdrawn,
      referralAvailableBalance: summary.referralAvailableBalance,
      referralTotalEarned: summary.referralTotalEarned,
      referralPendingWithdrawn: summary.referralPendingWithdrawn,
      referralApprovedWithdrawn: summary.referralApprovedWithdrawn,
      bankDetails,
    }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PUT(req: NextRequest) {
  try {
    const uid = await getUserId()
    if (!uid) return NextResponse.json({ error: "Please log in." }, { status: 401 })
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") throw new WithdrawalError("Invalid bank details.", 400)
    const bank = parseDestination({ ...body, method: "BANK" })
    await saveBank(uid, bank)
    return NextResponse.json({ success: true, bankDetails: {
      accountName: bank.accountName,
      accountNumber: bank.accountNumber,
      bankName: bank.bankName,
      ifsc: bank.ifsc,
    } })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const uid = await getUserId()
    if (!uid) return NextResponse.json({ error: "Please log in to withdraw." }, { status: 401 })
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") throw new WithdrawalError("Invalid withdrawal details.", 400)

    const row = await reserveWithdrawal(uid, req.headers.get("Idempotency-Key") ?? "", body)
    const summary = await getUserWalletSummary(uid)
    const status = withdrawalStatus(row.status, Boolean(row.gateway_checked_at))

    return NextResponse.json({
      success: true,
      withdrawal: {
        id: row.id, amount: row.amount, fee: row.fee, netAmount: row.net_amount,
        status, method: row.method, balanceType: row.balance_type,
        awaitingApproval: needsWithdrawalApproval(row),
      },
      remainingBalance: summary.availableBalance,
      remainingTypeBalance: row.balance_type === "referral"
        ? summary.referralAvailableBalance
        : summary.mainAvailableBalance,
    }, { status: status === "PENDING" ? 202 : 200 })
  } catch (error) {
    return errorResponse(error)
  }
}
