/* ДЕМО-режим: the ДЕМО company lives apart from real work. Off (default) — every screen shows only real data.
   On (tour or «Відкрити ДЕМО») — screens show only ДЕМО data, with a banner to leave. Kept for the browser tab. */
import { useSyncExternalStore } from 'react'
import { isDemoName } from '../domain/demoWorkspace'

const KEY = 'ros-demo-mode'
const listeners = new Set<() => void>()
let on = (() => { try { return sessionStorage.getItem(KEY) === '1' } catch { return false } })()

export const getDemoMode = () => on
export function setDemoMode(value: boolean) {
  if (on === value) return
  on = value
  try { if (value) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY) } catch { /* private mode */ }
  listeners.forEach(l => l())
}
export function useDemoMode(): boolean {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, getDemoMode, () => false)
}
/* Does this name belong to the mode we are in? Use for every list of objects, people, invoices. */
export const inMode = (name: string | null | undefined, demo: boolean) => isDemoName(name ?? '') === demo
