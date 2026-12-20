import type { BaseReturn } from "./BaseType"

export const returnOrderId = (order: BaseReturn["order"]) =>
  typeof order === "string" ? order : order?._id

export function returnIdLabel(id: string) {
  return "#" + id.slice(-8).toUpperCase()
}

export function returnReasonLabel(reason?: string | null) {
  return reason?.replaceAll("_", " ") || "N/A"
}

export function returnOrderLabel(order: BaseReturn["order"]) {
  const id = returnOrderId(order)
  return id ? returnIdLabel(id) : "Order reference unavailable"
}
