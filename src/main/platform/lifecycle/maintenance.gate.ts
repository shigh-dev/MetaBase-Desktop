// src/main/platform/lifecycle/maintenance.gate.ts
// Single main-process barrier. Reservation and admission have no intervening await.
let reserved = false,
  quitting = false,
  active = 0
export function beginQuit() {
  quitting = true
}
export const maintenance = () => reserved
export function enterWork() {
  if (reserved || quitting) return false
  active++
  return true
}
export function leaveWork() {
  active--
}
export function reserveInstall() {
  // The install RPC itself is still counted.
  if (active !== 1 || reserved || quitting) return false
  reserved = true
  return true
}
export function releaseInstall() {
  reserved = false
}
