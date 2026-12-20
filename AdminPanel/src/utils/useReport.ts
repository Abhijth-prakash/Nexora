import { useEffect, useState } from "react"
import { isAxiosError } from "axios"
import ClientApi from "./api"
import type { ApiResponse } from "./apiTypes"
import type { Baseorder } from "./BaseType"

type Summary = {
  gross: number; discounts: number; refunds: number; delivery: number; collected: number
  net: number; netSales: number; excluded: number; orders: number; units: number; aov: number
}
type Group = { revenue: number; orders: number }
type Common = {
  cur: Summary
  statuses: Partial<Record<Baseorder["orderStatus"], number>>
  totalOrders: number
  pendingPayments: number
  returnRequests: { total: number; completed: number }
  issues: { reason: string; count: number; example: string }[]
}
type Reports = {
  dashboard: Common & {
    accounts: { total: number; verified: number; banned: number }
    products: { total: number; low: number; out: number; visible: number }
    lowStockThreshold: number
    alerts: { _id: string; name: string; images: string[]; price: number; stock: number; category?: string }[]
    recent: { _id: string; createdAt: string; orderStatus: Baseorder["orderStatus"]; name?: string; itemCount: number; amount: number }[]
  }
  sales: Common & {
    prev: Summary | null
    trend: { unit: "day" | "week" | "month"; buckets: (Group & { key: string })[] }
    weekdays: (Group & { d: string })[]
    paymentMix: (Group & { name: string })[]
    topCustomers: (Group & { name: string; email?: string })[]
    repeatCustomers: { total: number; pct: number }
  }
}

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })
export const inr = (value: number) => currency.format(value)

export function useReport<V extends keyof Reports>(view: V, start?: string, end?: string) {
  const [revision, setRevision] = useState(0)
  const key = JSON.stringify([view, start, end, revision])
  const [result, setResult] = useState<{ key: string; data?: Reports[V]; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    ClientApi.get<ApiResponse<Reports[V]>>("/admin/orders/report", { params: { view, start, end }, signal })
      .then(({ data }) => {
        if (!signal.aborted) setResult({ key, data: data.data })
      })
      .catch(error => {
        const message = isAxiosError(error) && error.response?.data?.error?.message
        if (!signal.aborted) setResult({ key, error: message || "Failed to load report" })
      })
    return () => controller.abort()
  }, [view, start, end, key])
  const current = result?.key === key ? result : undefined
  return { data: current?.data, loading: !current, error: current?.error, refresh: () => setRevision(n => n + 1) }
}
