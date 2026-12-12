import { type NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { AeropayService } from "@/lib/aeropay"
import { sanitizeOwned } from "@/lib/game"
import { creditOrderToUser, parseGameState } from "@/lib/order-credit"
import { getUserWalletSummary } from "@/lib/wallet-ledger"

/**
 * GET /api/game/sync
 *
 * Synchronizes client state with the database:
 * 1. Checks any recent PENDING orders against AeroPay live so missed webhooks are auto-credited.
 * 2. Returns confirmed paid orders and safely parsed serverState so client never loses a purchased plan.
 *
 * POST /api/game/sync
 *
 * Backs up client game state with server-side validation:
 * Validates that paid plans in `state.owned` are strictly backed by confirmed orders in DB.
 */

export async function GET() {
  try {
    const cookieStore = await cookies()
    const uid = cookieStore.get("paisax_uid")?.value

    if (!uid) {
      return NextResponse.json({ authenticated: false })
    }

    // 1. Fetch user profile
    const [user] = await db`
      SELECT id, name, phone, invite_code FROM users WHERE id = ${uid} LIMIT 1
    `.catch(() => [undefined])

    if (!user) {
      // User wiped from DB — force logout
      cookieStore.delete("paisax_uid")
      return NextResponse.json({ authenticated: false, forceLogout: true })
    }

    // 2. Active Reconcile: Check any recent PENDING orders with AeroPay live
    try {
      const recentPending = await db`
        SELECT id FROM orders
        WHERE user_id = ${uid}
          AND status = 'PENDING'
          AND created_at > now() - interval '24 hours'
        ORDER BY created_at DESC
        LIMIT 3
      `.catch(() => [])

      for (const po of recentPending) {
        try {
          const queryRes = await AeropayService.queryOrder(po.id)
          if (queryRes.orderState === 1) {
            console.log(`[Sync GET] Auto-reconciled order ${po.id} to SUCCESS via live check`)
            await creditOrderToUser(po.id, queryRes.tradeNo)
          }
        } catch {
          // Ignore individual gateway query errors
        }
      }
    } catch (recErr) {
      console.warn("[Sync GET] Auto-reconcile check warning:", recErr)
    }

    // 3. Fetch all successful orders for this user
    const orders = await db`
      SELECT id, plan_id, amount, created_at, credited_to_wallet
      FROM orders
      WHERE user_id = ${uid} AND (status = 'SUCCESS' OR credited_to_wallet = true)
      ORDER BY created_at ASC
    `.catch(() => [])

    // 4. Fetch server backup state
    const [gameStateRow] = await db`
      SELECT state FROM game_states WHERE user_id = ${uid} LIMIT 1
    `.catch(() => [undefined])

    let serverState = parseGameState(gameStateRow?.state)
    if (!Array.isArray(serverState.owned)) serverState.owned = []
    if (!Array.isArray(serverState.history)) serverState.history = []

    let stateModified = false

    // 5. Ensure all confirmed plan purchases exist in serverState.owned
    // AND strip any paid plans NOT backed by real orders
    const confirmedOrderIds = new Set(orders.filter((o: any) => o.plan_id !== "recharge").map((o: any) => o.id))
    const confirmedPlanIds = new Set(orders.filter((o: any) => o.plan_id !== "recharge").map((o: any) => o.plan_id))

    if (orders.length > 0) {
      for (const order of orders) {
        if (order.plan_id !== "recharge") {
          const alreadyOwned = serverState.owned.some(
            (o: any) => o.id === order.id || (o.planId === order.plan_id && o.boughtAt)
          )
          if (!alreadyOwned) {
            const buyTime = order.created_at ? new Date(order.created_at).getTime() : Date.now()
            serverState.owned.push({
              id: order.id,
              planId: order.plan_id,
              claimed: 0,
              boughtAt: buyTime,
              lastClaimAt: null,
            })
            serverState.history.unshift({
              id: `BUY_${order.id}`,
              at: buyTime,
              coins: 0,
              kind: "buy",
              planId: order.plan_id,
            })
            stateModified = true
          }
        }
      }
    }

    // Strip any paid plans from owned that are NOT backed by a real DB order, and enforce max 1 free plan
    const beforeCount = serverState.owned.length
    serverState.owned = sanitizeOwned(
      serverState.owned.filter((o: any) => {
        if (!o || !o.planId) return false
        if (o.planId === "free") return true
        return confirmedOrderIds.has(o.id) || confirmedPlanIds.has(o.planId)
      })
    )
    if (serverState.owned.length !== beforeCount) {
      stateModified = true
    }

    // Ensure every user has the ₹200 Free Trial Welcome Bonus plan (4 days @ ₹50/day)
    const hasFreePlan = serverState.owned.some((o: any) => o && o.planId === "free")
    if (!hasFreePlan) {
      const now = Date.now()
      serverState.owned.unshift({
        id: `ORD_FREE_${now}_${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        planId: "free",
        claimed: 0,
        boughtAt: now,
        lastClaimAt: null,
        status: "active",
      })
      stateModified = true
    }

    // 6. Active Reconcile: Ensure all referral commissions are in serverState.history and credited to wallet
    try {
      const commissions = await db`
        SELECT rc.id, rc.order_id, rc.level, rc.percent, rc.order_amount, rc.commission_amount, rc.created_at,
               u.name as payer_name, u.phone as payer_phone
        FROM referral_commissions rc
        JOIN users u ON u.id = rc.payer_id
        WHERE rc.recipient_id = ${uid}
        ORDER BY rc.created_at ASC
      `.catch(() => [])

      for (const comm of commissions) {
        const commHistId = `COMM_${comm.order_id}_L${comm.level}`
        const alreadyInHistory = serverState.history.some(
          (h: any) => h.id === commHistId || h.id === comm.id || (h.kind === "commission" && h.orderId === comm.order_id && h.level === comm.level)
        )
        if (!alreadyInHistory) {
          const commAmt = Number(comm.commission_amount) || 0
          serverState.coins = (Number(serverState.coins) || 0) + commAmt
          serverState.lifetime = (Number(serverState.lifetime) || 0) + commAmt
          const payerPhoneMasked = comm.payer_phone ? `${comm.payer_phone.slice(0, 3)}****${comm.payer_phone.slice(-3)}` : ""
          serverState.history.unshift({
            id: commHistId,
            at: comm.created_at ? new Date(comm.created_at).getTime() : Date.now(),
            coins: commAmt,
            kind: "commission",
            level: Number(comm.level),
            percent: Number(comm.percent),
            orderId: comm.order_id,
            orderAmount: Number(comm.order_amount),
            payerName: comm.payer_name || "Team Member",
            payerPhone: payerPhoneMasked,
          })
          stateModified = true
          console.log(`[Sync GET] Reconciled missing referral commission ${commHistId} (₹${commAmt}) for user ${uid}`)
        }
      }
    } catch (commReconcileErr) {
      console.warn("[Sync GET] Referral commission reconcile warning:", commReconcileErr)
    }

    // 7. Active Reconcile: Ensure all gift card redemptions are in serverState.history and credited
    try {
      const redemptions = await db`
        SELECT id, code, amount, redeemed_at
        FROM gift_card_redemptions
        WHERE user_id = ${uid}
        ORDER BY redeemed_at ASC
      `.catch(() => [])

      for (const red of redemptions) {
        const giftHistId = `GIFT_${red.id}`
        const alreadyInHistory = serverState.history.some(
          (h: any) => h.id === giftHistId || (h.kind === "giftcard" && h.code === red.code)
        )
        if (!alreadyInHistory) {
          const redAmt = Number(red.amount) || 0
          serverState.coins = (Number(serverState.coins) || 0) + redAmt
          serverState.lifetime = (Number(serverState.lifetime) || 0) + redAmt
          serverState.history.unshift({
            id: giftHistId,
            at: red.redeemed_at ? new Date(red.redeemed_at).getTime() : Date.now(),
            coins: redAmt,
            kind: "giftcard",
            code: red.code,
            amount: redAmt,
          })
          stateModified = true
          console.log(`[Sync GET] Reconciled gift card redemption ${red.code} (₹${redAmt}) for user ${uid}`)
        }
      }
    } catch (giftReconcileErr) {
      console.warn("[Sync GET] Gift card reconcile warning:", giftReconcileErr)
    }

    // 8. Active Reconcile: Reconcile daily claims from daily_claims table
    // Ensures owned plans' claimed count and lastClaimAt always reflect database truth
    try {
      const claims = await db`
        SELECT id, plan_instance_id, plan_id, day_number, amount, claim_date, created_at
        FROM daily_claims
        WHERE user_id = ${uid} AND status = 'SUCCESS'
        ORDER BY created_at ASC
      `.catch(() => [])

      // Update owned plans using daily_claims
      for (const o of serverState.owned) {
        if (!o) continue
        const matchingClaims = claims.filter(
          (c: any) => c.plan_instance_id === o.id || (!o.id && c.plan_id === o.planId)
        )
        if (matchingClaims.length > 0) {
          const maxClaimedDay = Math.max(...matchingClaims.map((c: any) => Number(c.day_number) || 0))
          const maxClaimAt = Math.max(...matchingClaims.map((c: any) => new Date(c.created_at).getTime()))
          if ((Number(o.claimed) || 0) < maxClaimedDay) {
            o.claimed = maxClaimedDay
            stateModified = true
          }
          if ((Number(o.lastClaimAt) || 0) < maxClaimAt) {
            o.lastClaimAt = maxClaimAt
            stateModified = true
          }
        }
      }

      // Remove unverified/duplicate claim history entries that are not backed by daily_claims
      const dbClaimIdSet = new Set(claims.map((cl: any) => cl.id))
      const beforeHistLen = serverState.history.length
      const seenHistIds = new Set<string>()
      serverState.history = serverState.history.filter((h: any) => {
        if (!h) return false
        if (h.kind === "claim") {
          if (!h.id || !dbClaimIdSet.has(h.id)) return false
        }
        if (h.id) {
          if (seenHistIds.has(h.id)) return false
          seenHistIds.add(h.id)
        }
        return true
      })
      if (serverState.history.length !== beforeHistLen) {
        stateModified = true
      }

      // Ensure every daily claim exists in serverState.history
      for (const cl of claims) {
        const claimHistId = cl.id
        const alreadyInHistory = serverState.history.some((h: any) => h?.id === claimHistId)
        if (!alreadyInHistory) {
          serverState.history.unshift({
            id: claimHistId,
            at: cl.created_at ? new Date(cl.created_at).getTime() : Date.now(),
            coins: Number(cl.amount) || 0,
            kind: "claim",
            planId: cl.plan_id,
            day: Number(cl.day_number) || 1,
          })
          stateModified = true
          console.log(`[Sync GET] Reconciled daily claim ${claimHistId} (₹${cl.amount}) for user ${uid}`)
        }
      }
    } catch (claimReconcileErr) {
      console.warn("[Sync GET] Daily claims reconcile warning:", claimReconcileErr)
    }

    // 9. Ensure serverState.coins matches authoritative ledger balance (commissions + gift cards + recharges + claims - withdrawals)
    try {
      const summary = await getUserWalletSummary(uid)
      if (Number(serverState.coins) !== summary.availableBalance) {
        serverState.coins = summary.availableBalance
        stateModified = true
      }
    } catch (balErr) {
      console.warn("[Sync GET] Authoritative balance check warning:", balErr)
    }

    if (stateModified) {
      await db`
        INSERT INTO game_states (user_id, state, updated_at)
        VALUES (${uid}, ${JSON.stringify(serverState)}::jsonb, now())
        ON CONFLICT (user_id) DO UPDATE
        SET state = ${JSON.stringify(serverState)}::jsonb,
            updated_at = now()
      `.catch(() => {})
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        inviteCode: user.invite_code,
      },
      confirmedOrders: orders.map((o: any) => ({
        orderId: o.id,
        planId: o.plan_id,
        amount: o.amount,
        createdAt: o.created_at,
      })),
      serverState: Object.keys(serverState).length > 0 ? serverState : null,
    })
  } catch (err) {
    console.error("[Sync GET Error]:", err)
    return NextResponse.json({ error: "Failed to sync" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies()
    const uid = cookieStore.get("paisax_uid")?.value

    if (!uid) {
      return NextResponse.json({ error: "Not logged in" }, { status: 401 })
    }

    const { state } = await req.json()
    if (!state || typeof state !== "object") {
      return NextResponse.json({ error: "Invalid state" }, { status: 400 })
    }

    // 1. Fetch current server state
    const [gameStateRow] = await db`SELECT state FROM game_states WHERE user_id = ${uid} LIMIT 1`.catch(() => [undefined])
    const currentServerState = parseGameState(gameStateRow?.state)

    // 2. Security Check: Fetch all confirmed orders for this user
    const confirmedOrders = await db`
      SELECT id, plan_id FROM orders WHERE user_id = ${uid} AND (status = 'SUCCESS' OR credited_to_wallet = true)
    `.catch(() => [])

    const confirmedOrderIds = new Set(confirmedOrders.map((o: any) => o.id))
    const confirmedPlanIds = new Set(confirmedOrders.map((o: any) => o.plan_id))

    // 3. Sanitize and merge owned plans:
    // CRITICAL FIX: Server-active plans must NEVER be erased by an empty or lagged client sync
    const rawOwned = Array.isArray(state.owned) ? state.owned : []

    const serverOwned = (Array.isArray(currentServerState.owned) ? currentServerState.owned : []).filter((o: any) => {
      if (!o || typeof o !== "object" || !o.planId) return false
      if (o.planId === "free") return true
      return confirmedOrderIds.has(o.id) || confirmedPlanIds.has(o.planId)
    })

    // Never let client add a second free plan
    const serverHasFree = serverOwned.some((o: any) => o.planId === "free")
    const clientOwned = rawOwned.filter((o: any) => {
      if (!o || typeof o !== "object" || !o.planId) return false
      if (o.planId === "free") return !serverHasFree
      return confirmedOrderIds.has(o.id) || confirmedPlanIds.has(o.planId)
    })

    // Merge: start with serverOwned, preserve claims and progress
    const ownedMap = new Map<string, any>()
    for (const so of serverOwned) {
      const key = so.id || so.planId
      ownedMap.set(key, so)
    }
    for (const co of clientOwned) {
      const key = co.id || co.planId
      const existing = ownedMap.get(key)
      if (existing) {
        ownedMap.set(key, {
          ...existing,
          claimed: Math.max(Number(existing.claimed) || 0, Number(co.claimed) || 0),
          lastClaimAt: Math.max(Number(existing.lastClaimAt) || 0, Number(co.lastClaimAt) || 0) || null,
          status: co.status || existing.status,
        })
      } else {
        ownedMap.set(key, co)
      }
    }

    // Safety check against relational daily_claims table:
    // A plan's claimed count and lastClaimAt can NEVER regress below records in daily_claims
    const dbClaims = await db`
      SELECT plan_instance_id, plan_id, day_number, amount, claim_date, created_at
      FROM daily_claims
      WHERE user_id = ${uid} AND status = 'SUCCESS'
    `.catch(() => [])

    for (const o of ownedMap.values()) {
      if (!o) continue
      const matchingClaims = dbClaims.filter(
        (c: any) => c.plan_instance_id === o.id || (!o.id && c.plan_id === o.planId)
      )
      if (matchingClaims.length > 0) {
        const maxClaimedDay = Math.max(...matchingClaims.map((c: any) => Number(c.day_number) || 0))
        const maxClaimAt = Math.max(...matchingClaims.map((c: any) => new Date(c.created_at).getTime()))
        o.claimed = Math.max(Number(o.claimed) || 0, maxClaimedDay)
        o.lastClaimAt = Math.max(Number(o.lastClaimAt) || 0, maxClaimAt) || null
      }
    }

    const sanitizedOwned = sanitizeOwned(Array.from(ownedMap.values()))

    // 4. Keep server-authoritative history and only accept non-credit local entries with valid IDs
    const serverHistory = Array.isArray(currentServerState.history) ? currentServerState.history : []
    const dbClaimIdSet = new Set(dbClaims.map((cl: any) => cl.id))
    const seenIds = new Set<string>()

    const mergedHistory: any[] = []
    for (const sh of serverHistory) {
      if (!sh) continue
      if (sh.kind === "claim" && (!sh.id || !dbClaimIdSet.has(sh.id))) continue
      if (sh.id) {
        if (seenIds.has(sh.id)) continue
        seenIds.add(sh.id)
      }
      mergedHistory.push(sh)
    }

    // Ensure all DB daily claims are present in mergedHistory
    for (const cl of dbClaims) {
      if (!seenIds.has(cl.id)) {
        mergedHistory.unshift({
          id: cl.id,
          at: cl.created_at ? new Date(cl.created_at).getTime() : Date.now(),
          coins: Number(cl.amount) || 0,
          kind: "claim",
          planId: cl.plan_id,
          day: Number(cl.day_number) || 1,
        })
        seenIds.add(cl.id)
      }
    }

    // 5. Authoritative Balance: Prevent client from inflating coins or overriding withdrawal deductions
    const summary = await getUserWalletSummary(uid)
    const authoritativeBalance = summary.availableBalance

    const sanitizedState = {
      ...state,
      coins: authoritativeBalance,
      lifetime: Math.max(Number(currentServerState.lifetime) || 0, Number(state.lifetime) || 0, summary.totalEarned),
      owned: sanitizedOwned,
      history: mergedHistory,
    }

    // Upsert game_states table with sanitized state
    await db`
      INSERT INTO game_states (user_id, state, updated_at)
      VALUES (${uid}, ${JSON.stringify(sanitizedState)}::jsonb, now())
      ON CONFLICT (user_id) DO UPDATE
      SET state = ${JSON.stringify(sanitizedState)}::jsonb,
          updated_at = now()
    `

    return NextResponse.json({ ok: true, sanitized: true })
  } catch (err) {
    console.error("[Sync POST Error]:", err)
    return NextResponse.json({ error: "Failed to persist state" }, { status: 500 })
  }
}
