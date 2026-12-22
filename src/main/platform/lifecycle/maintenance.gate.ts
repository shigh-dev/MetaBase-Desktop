// src/main/platform/lifecycle/maintenance.gate.ts
// Single main-process barrier. Reservation and admission have no intervening await.
let reserved: 'install' | 'reset' | null = null,
  quitting = false,
  active = 0
export function beginQuit() {
  quitting = true
}
export const maintenance = () => reserved !== null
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
  reserved = 'install'
  return true
}
export function releaseInstall() {
  if (reserved === 'install') reserved = null
}

export function reserveFactoryReset() {
  if (active !== 1 || reserved || quitting) return false
  reserved = 'reset'
  return true
}
export function releaseFactoryReset() {
  if (reserved === 'reset') reserved = null
}
