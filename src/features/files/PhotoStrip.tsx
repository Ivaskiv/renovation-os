/* Thumbnails of a protocol's or a defect's photos with «+ Фото» (camera on a phone) and delete.
   Files are private: thumbnails use signed links valid for an hour. */
import { useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { ProjectFile } from '../../domain/projectFiles'
import { deleteFile, fileError, fileUrls, uploadFile } from './filesApi'
import './files.css'

type Props = {
  client: ReturnType<typeof createClient>; tenantId: string; projectId: string; language: 'ua' | 'cz'
  files: ProjectFile[]; handoverId: string; defectId?: string | null; small?: boolean
  onAdded: (f: ProjectFile) => void; onRemoved: (id: string) => void
}

export function PhotoStrip({ client, tenantId, projectId, language, files, handoverId, defectId = null, small, onAdded, onRemoved }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [urls, setUrls] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [open, setOpen] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const key = files.map(f => f.path).join('|')

  useEffect(() => {
    let live = true
    const missing = files.map(f => f.path).filter(p => !urls[p])
    if (missing.length) fileUrls(client, missing).then(u => { if (live) setUrls(prev => ({ ...prev, ...u })) }).catch(() => {})
    return () => { live = false }
  }, [client, key]) // eslint-disable-line react-hooks/exhaustive-deps

  async function add(list: FileList | null) {
    if (!list?.length) return
    setBusy(true); setErr('')
    for (const file of Array.from(list).slice(0, 10)) {
      try { onAdded(await uploadFile(client, tenantId, projectId, file, { kind: 'photo', handoverId, defectId })) }
      catch (e) { setErr(fileError(e, ua)); break }
    }
    setBusy(false); if (input.current) input.current.value = ''
  }
  async function remove(f: ProjectFile) {
    setBusy(true); setErr('')
    try { await deleteFile(client, f); onRemoved(f.id); setOpen(null) } catch (e) { setErr(fileError(e, ua)) } finally { setBusy(false) }
  }

  return <div className={'ph-strip' + (small ? ' small' : '')}>
    {files.map(f => <button key={f.id} type="button" className="ph-thumb" onClick={() => setOpen(f.id)} aria-label={L('Відкрити фото', 'Otevřít fotku')}>
      {f.path.endsWith('.pdf') ? <span>PDF</span> : urls[f.path] ? <img src={urls[f.path]} alt="" loading="lazy" /> : <span>…</span>}</button>)}
    <label className={'ph-add' + (busy ? ' busy' : '')}>
      <input ref={input} type="file" accept="image/*,application/pdf" multiple disabled={busy} onChange={e => void add(e.target.files)} />
      {busy ? L('Завантажуємо…', 'Nahráváme…') : small ? L('+ фото', '+ foto') : L('+ Фото', '+ Fotky')}
    </label>
    {err && <p className="bill-msg err ph-err">{err}</p>}
    {open && (() => { const f = files.find(x => x.id === open); if (!f) return null
      return <div className="ph-view" role="dialog" aria-modal="true" aria-label={L('Фото', 'Fotka')} onClick={() => setOpen(null)}>
        <div onClick={e => e.stopPropagation()}>
          {f.path.endsWith('.pdf') ? <a href={urls[f.path]} target="_blank" rel="noreferrer">PDF</a> : <img src={urls[f.path]} alt="" />}
          <div className="ph-view-actions"><button type="button" className="home-btn danger" disabled={busy} onClick={() => void remove(f)}>{L('Видалити', 'Smazat')}</button><button type="button" className="home-btn" onClick={() => setOpen(null)}>{L('Закрити', 'Zavřít')}</button></div>
        </div></div> })()}
  </div>
}
