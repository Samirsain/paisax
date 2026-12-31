import { CircleCheckIcon, CircleXIcon, ClockIcon } from "lucide-react"
import { withdrawalLabels, type WithdrawalStatus } from "@/lib/withdrawal-status"

const presentation = {
  PENDING: { icon: ClockIcon, color: "bg-amber-100 text-amber-950" },
  SUCCESS: { icon: CircleCheckIcon, color: "bg-emerald-100 text-emerald-950" },
  FAILED: { icon: CircleXIcon, color: "bg-rose-100 text-rose-950" },
}

export function WithdrawalStatusBadge({ status }: { status: WithdrawalStatus }) {
  const { icon: Icon, color } = presentation[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {withdrawalLabels[status]}
    </span>
  )
}
