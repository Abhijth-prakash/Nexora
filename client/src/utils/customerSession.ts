const logoutKey = "nexora.logoutPending"
export const sessionEventKey = "nexora.customerSession"
let logoutPending = false
let generation = 0
let onExpired = () => {}

export function isLogoutPending() {
  try { return logoutPending || localStorage.getItem(logoutKey) === "1" }
  catch { return logoutPending }
}

export function setLogoutPending(pending: boolean) {
  logoutPending = pending
  try {
    if (pending) localStorage.setItem(logoutKey, "1")
    else localStorage.removeItem(logoutKey)
  } catch { /* The current document still fails closed. */ }
}

export const sessionGeneration = () => generation
export const advanceSession = () => { generation += 1 }
export const setSessionExpiredHandler = (handler: () => void) => { onExpired = handler }
export const expireSession = () => onExpired()

export function announceSession(change: "logout" | "login") {
  try { localStorage.setItem(sessionEventKey, JSON.stringify({ change, id: `${Date.now()}-${Math.random()}` })) }
  catch { /* Other documents will recheck when restored. */ }
}

const pendingVerificationKey = "nexora.pendingVerification"
let pendingVerificationEmail: string | null = null

export function savePendingVerification(email: string | null) {
  pendingVerificationEmail = email
  try {
    if (email) sessionStorage.setItem(pendingVerificationKey, email)
    else sessionStorage.removeItem(pendingVerificationKey)
  } catch { /* The verification form can still use memory in this document. */ }
}

export function readPendingVerification() {
  try { return sessionStorage.getItem(pendingVerificationKey) ?? pendingVerificationEmail }
  catch { return pendingVerificationEmail }
}
