/* UX-08: a first visit gets a clear invitation to the DEMO tour (the DEMO card on Home stays where it is).
   Once per company per browser; never during DEMO or the tour. */
export const DEMO_OFFER_KEY = (tenantId: string) => `ros:demo-offer:${tenantId}`
export function showDemoOffer(a: { ready: boolean; demoMode: boolean; touring: boolean; seen: boolean }): boolean {
  return a.ready && !a.demoMode && !a.touring && !a.seen
}
