/* Photos and receipts of an object: where a file is stored and how a photo is shrunk before upload.
   Path "<tenant>/<project>/<kind>-<id>.<ext>" — the storage rules check the first two folders. */
export type FileKind = 'photo' | 'receipt'
export type ProjectFile = {
  id: string; project_id: string; kind: FileKind; path: string; handover_id: string | null; defect_id: string | null
  caption: string; amount_cents: number | null; vendor: string | null; receipt_date: string | null; confirmed: boolean
  source: 'web' | 'telegram'; created_at: string
}
export const MAX_BYTES = 10 * 1024 * 1024
export const MAX_SIDE = 1600
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' }

export function filePath(tenantId: string, projectId: string, kind: FileKind, type: string, id: string): string {
  return `${tenantId}/${projectId}/${kind}-${id}.${EXT[type] ?? 'jpg'}`
}
export const acceptedType = (type: string) => type in EXT

/* New size for a photo so that its longer side is at most MAX_SIDE (never enlarges). */
export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/* Files of one protocol: the protocol's own photos, and photos of each defect. */
export function filesFor(list: ProjectFile[], handoverId: string, defectId: string | null = null): ProjectFile[] {
  return list.filter(f => f.handover_id === handoverId && (defectId === null ? !f.defect_id : f.defect_id === defectId))
}
