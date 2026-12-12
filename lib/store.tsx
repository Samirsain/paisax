"use client"

import { useSyncExternalStore, useEffect } from "react"
import * as game from "@/lib/game"
import type { PlanId, State } from "@/lib/game"
import { notifyWalletCredit } from "@/lib/notifications"

const KEY = "paisax:v2"

let state: State | null = null
let clock = 0
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Read the invite code from the URL on first visit (e.g. ?invite=ABC123). */
function readInviteCode(): string | null {
  try {
    return new URLSearchParams(location.search).get("invite")
  } catch {
    return null
  }
}

function getState(): State {
  if (state === null) {
    try {
      // Clear legacy storage keys with Rahul / 775 coins
      try {
        localStorage.removeItem("paisax:v1")
        localStorage.removeItem("paisax_state")
      } catch {}

      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null")
      if (game.isState(saved) && saved.name !== "Rahul" && saved.coins !== 775) {
        state = { ...saved, owned: game.sanitizeOwned(saved.owned) }
      } else {
        const inviteFrom = readInviteCode()
        state = game.newPlayer("Player", Date.now(), inviteFrom ?? undefined)
      }
    } catch {
      state = game.newPlayer("Player", Date.now())
    }
  }
  return state!
}

/** The game's clock: real time plus whatever the demo skipped ahead. */
const tick = () => (clock = Date.now() + getState().skew)
const getClock = () => clock || tick()

function subscribe(listener: () => void) {
  listeners.add(listener)
  timer ??= setInterval(() => {
    tick()
    emit()
  }, 15_000)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      clearInterval(timer)
      timer = undefined
    }
  }
}

/** Set when earning coins lifts the player a level; the shell celebrates it, then clears it. */
let levelUp: { from: number; to: number; lifetime: number } | null = null

function commit(fn: (s: State, now: number) => State) {
  state = fn(getState(), tick())
  tick() // skew may have changed
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // storage full or blocked: the game keeps running in memory
  }
  emit()
}

/** Commits a change that earns coins and returns how many; flags a level-up for the celebration. */
function earn(fn: (s: State, now: number) => State) {
  const before = getState()
  const from = game.levelOf(before.lifetime).level
  commit(fn)
  const after = getState()
  const to = game.levelOf(after.lifetime).level
  if (to > from) {
    levelUp = { from, to, lifetime: after.lifetime }
    emit()
  }
  return after.coins - before.coins
}

/** Clears cached browser game state on account switch (signup/login/logout). */
export function resetLocalState() {
  state = null
  levelUp = null
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem("paisax:v1")
    localStorage.removeItem("paisax_state")
  } catch {}
  emit()
}

/** Synchronizes client state with the database (pending orders & backup) */
export async function syncWithServer() {
  if (typeof window === "undefined") return
  try {
    const res = await fetch("/api/game/sync")
    if (!res.ok) return
    const data = await res.json()
    if (!data.authenticated) {
      if (data.forceLogout) {
        resetLocalState()
        try {
          localStorage.removeItem("paisax_saved_bank")
        } catch {}
        window.location.href = "/login"
      }
      return
    }

    const currentState = getState()
    let updated = false
    let clientNeedsSave = false
    let nextState = { ...currentState }

    // If server has a saved state, hydrate cleanly from server truth:
    if (data.serverState && typeof data.serverState === "object") {
      const srv = data.serverState

      // 1. Sync player name and invite code from auth account
      if (data.user?.name && nextState.name !== data.user.name) {
        nextState.name = data.user.name
        updated = true
      }
      if (data.user?.inviteCode && nextState.inviteCode !== data.user.inviteCode) {
        nextState.inviteCode = data.user.inviteCode
        updated = true
      }

      // 2. Notify user about newly arrived server-side credits
      if (Array.isArray(srv.history)) {
        const clientHistIds = new Set(nextState.history.map((h) => h?.id))
        const newServerEntries = srv.history.filter(
          (h: game.Entry) => Boolean(h && h.id && !clientHistIds.has(h.id))
        )
        for (const entry of newServerEntries) {
          if (entry.coins > 0 && (entry.kind === "commission" || entry.kind === "giftcard" || entry.kind === "welcome")) {
            const reason =
              entry.kind === "commission"
                ? "Referral Commission"
                : entry.kind === "giftcard"
                ? "Gift Card Redeemed"
                : "Wallet Recharge"
            notifyWalletCredit(entry.coins, reason)
          }
        }
      }

      // 3. Server ledger is authoritative for wallet balance, owned plans, and history
      const srvCoins = Number(srv.coins)
      const srvLifetime = Number(srv.lifetime) || 0
      const serverOwnedList = game.sanitizeOwned(Array.isArray(srv.owned) ? srv.owned : [])
      const srvHistory = Array.isArray(srv.history) ? srv.history : []

      nextState = {
        ...nextState,
        name: data.user?.name || srv.name || nextState.name,
        coins: !isNaN(srvCoins) ? srvCoins : 0,
        lifetime: srvLifetime,
        streak: Number(srv.streak) || 0,
        bestStreak: Number(srv.bestStreak) || 0,
        inviteCode: data.user?.inviteCode || srv.inviteCode || nextState.inviteCode,
        owned: serverOwnedList,
        history: srvHistory,
      }
      updated = true
    }

    // Check confirmed paid orders from database and activate them if missing
    if (Array.isArray(data.confirmedOrders)) {
      for (const order of data.confirmedOrders) {
        if (order.planId === "recharge") {
          const alreadyCredited = nextState.history.some((h) => h.id === order.orderId)
          if (!alreadyCredited) {
            const boughtTime = order.createdAt ? new Date(order.createdAt).getTime() : Date.now()
            nextState = {
              ...nextState,
              coins: nextState.coins + order.amount,
              lifetime: nextState.lifetime + order.amount,
              history: [
                { id: order.orderId, at: boughtTime, coins: order.amount, kind: "welcome" },
                ...nextState.history,
              ],
            }
            updated = true
            clientNeedsSave = true
          }
        } else {
          const alreadyHasOrder = nextState.owned.some(
            (o) => o.id === order.orderId || (o.planId === order.planId && Math.abs(o.boughtAt - new Date(order.createdAt).getTime()) < 60000)
          )
          if (!alreadyHasOrder && game.PLANS.some((p) => p.id === order.planId)) {
            const boughtTime = order.createdAt ? new Date(order.createdAt).getTime() : Date.now()
            nextState = game.activatePlan(nextState, order.planId as PlanId, boughtTime, order.orderId)
            updated = true
            clientNeedsSave = true
          }
        }
      }
    }

    if (updated) {
      commit(() => nextState)
    }

    if (clientNeedsSave) {
      fetch("/api/game/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: nextState }),
      }).catch(() => {})
    }
  } catch {
    // Graceful offline fallback
  }
}

const actions = {
  /** Claims today's check-in plus every ready plan, or one plan; returns the coins collected. */
  collect: (onlyId?: string) => earn((s, t) => game.collect(s, t, onlyId)),
  claim: (onlyId?: string) => earn((s, t) => game.collect(s, t, onlyId)),
  applyServerState: (serverState: Partial<State>) => commit((s) => ({ ...s, ...serverState })),
  buy: (planId: PlanId) => commit((s, t) => game.buy(s, planId, t)),
  activatePlan: (planId: PlanId, orderId?: string) => commit((s, t) => game.activatePlan(s, planId, t, orderId)),
  withdraw: (amount: number, method = "bank") => commit((s, t) => game.withdraw(s, amount, t, method)),
  setCoins: (coins: number) => commit((s) => ({ ...s, coins: Math.max(0, coins) })),
  creditWallet: (amount: number, code = "GIFT-CARD", entryId?: string) =>
    earn((s, t) => {
      const id = entryId || `GIFT_${Date.now()}`
      if (s.history.some((h) => h.id === id)) return s
      return {
        ...s,
        coins: s.coins + amount,
        lifetime: s.lifetime + amount,
        history: [{ id, at: t, coins: amount, kind: "giftcard" as const, code, amount }, ...s.history],
      }
    }),
  invite: () => earn(game.invite),
  rename: (name: string) => commit((s) => ({ ...s, name })),
  skipDay: () => commit((s) => ({ ...s, skew: s.skew + game.DAY_MS })),
  startFresh: () => commit((s) => game.newPlayer(s.name, Date.now())),
  restoreDemo: () => commit(() => game.demoPlayer(Date.now())),
  syncWithServer,
}

export function useLevelUp() {
  const current = useSyncExternalStore(subscribe, () => levelUp, () => null)
  return {
    levelUp: current,
    dismiss: () => {
      levelUp = null
      emit()
    },
  }
}

/** Server render and hydration see `ready: false`; the browser snapshot follows. */
export function useStore() {
  const s = useSyncExternalStore(subscribe, getState, () => null)
  const now = useSyncExternalStore(subscribe, getClock, () => 0)

  useEffect(() => {
    syncWithServer().catch(() => {})
    const syncInterval = setInterval(() => {
      syncWithServer().catch(() => {})
    }, 20_000)
    return () => clearInterval(syncInterval)
  }, [])

  return { ready: s !== null, now, state: s ?? game.newPlayer("Player", 0), ...actions }
}

const num = new Intl.NumberFormat("en-IN")
export const fmt = (n: number) => num.format(n)

const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" })
const date = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" })

/** "9:41 am today", "9:41 am tomorrow" or "9:41 am Fri 23 Oct": a plain time, never a countdown. */
export function when(at: number, now: number) {
  const gap = game.dayOf(at) - game.dayOf(now)
  return `${time.format(at)} ${gap === 0 ? "today" : gap === 1 ? "tomorrow" : date.format(at)}`
}

export function dayLabel(at: number, now: number) {
  const gap = game.dayOf(now) - game.dayOf(at)
  return gap === 0 ? "Today" : gap === 1 ? "Yesterday" : date.format(at)
}

export const clockTime = (at: number) => time.format(at)
