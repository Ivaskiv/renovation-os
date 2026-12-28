/* Upload, list, show and delete object files (private bucket project-files; owner-only rules in SQL). */
import type { createClient } from '@supabase/supabase-js'
import { acceptedType, filePath, fitSize, MAX_BYTES, type FileKind, type ProjectFile } from '../../domain/projectFiles'

type Client = ReturnType<typeof createClient>
const BUCKET = 'project-files'
const COLUMNS = 'id,project_id,kind,path,handover_id,defect_id,caption,amount_cents,vendor,receipt_date,confirmed,source,created_at'

export async function listFiles(client: Client, tenantId: string, projectId: string): Promise<ProjectFile[]> {
  const { data, error } = await client.from('project_files').select(COLUMNS).eq('tenant_id', tenantId).eq('project_id', projectId).order('created_at')
  if (error) throw error
  return (data ?? []) as unknown as ProjectFile[]
}

/* Photos are shrunk to 1600 px JPEG in the browser (a phone photo of 5 MB becomes ~300 KB). PDFs go as they are. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/heic') return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const { w, h } = fitSize(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, w, h)
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.82))
  return blob && blob.size < file.size ? blob : file
}

export async function uploadFile(client: Client, tenantId: string, projectId: string, file: File, meta: { kind: FileKind; handoverId?: string | null; defectId?: string | null; caption?: string }): Promise<ProjectFile> {
  if (!acceptedType(file.type)) throw new Error('file_type')
  const body = await shrink(file)
  if (body.size > MAX_BYTES) throw new Error('file_size')
  const type = body.type || file.type
  const path = filePath(tenantId, projectId, meta.kind, type, crypto.randomUUID())
  const up = await client.storage.from(BUCKET).upload(path, body, { contentType: type, upsert: false })
  if (up.error) throw up.error
  const { data, error } = await client.from('project_files').insert({ tenant_id: tenantId, project_id: projectId, kind: meta.kind, path, handover_id: meta.handoverId ?? null, defect_id: meta.defectId ?? null, caption: meta.caption ?? '' } as never).select(COLUMNS).single()
  if (error) { await client.storage.from(BUCKET).remove([path]); throw error }
  return data as unknown as ProjectFile
}

export async function fileUrls(client: Client, paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data, error } = await client.storage.from(BUCKET).createSignedUrls(paths, 3600)
  if (error) throw error
  return Object.fromEntries((data ?? []).filter(d => d.signedUrl && d.path).map(d => [d.path as string, d.signedUrl as string]))
}

export async function deleteFile(client: Client, f: ProjectFile) {
  const { error } = await client.storage.from(BUCKET).remove([f.path])
  if (error) throw error
  const r = await client.from('project_files').delete().eq('id', f.id)
  if (r.error) throw r.error
}

export function fileError(e: unknown, ua: boolean): string {
  const m = e instanceof Error ? e.message : String(e)
  if (m === 'file_type') return ua ? 'Можна фото (JPG, PNG, WEBP, HEIC) або PDF.' : 'Lze fotky (JPG, PNG, WEBP, HEIC) nebo PDF.'
  if (m === 'file_size') return ua ? 'Файл більший за 10 МБ.' : 'Soubor je větší než 10 MB.'
  return ua ? 'Не вдалося завантажити файл. Спробуйте ще раз.' : 'Soubor se nepodařilo nahrát. Zkuste to znovu.'
}
