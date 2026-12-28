/* Předávací protokol as a printable A4 page (browser print → «Uložit jako PDF»), in Czech.
   Work names go through the company's DNA dictionary, like the other Czech documents. */
import type { Handover } from '../../domain/handover'
import { displayOwnerTerm } from '../../domain/i18n/dna'
import { czDate } from '../objectScreen/invoicePdf'
import type { Company, HandoverProject } from './handoverApi'

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])

export function handoverHtml(h: Handover, p: HandoverProject, company: Company | null, terms: Record<string, string>, demo: boolean): string {
  const cz = (t: string) => displayOwnerTerm(t, 'cz', terms)
  const c = company ?? {}
  const addr = [c.street_address, [c.postal_code, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const open = h.defects.filter(d => !d.fixed_on)
  const verdict = h.status !== 'signed' ? '' : open.length ? 'Objednatel dílo přejímá s výhradami uvedenými níže (vady a nedodělky).' : 'Objednatel dílo přejímá bez vad a nedodělků.'
  const title = h.kind === 'final' ? 'Předávací protokol' : 'Dílčí předávací protokol'
  return `<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><title>${esc(title)} č. ${h.number} · ${esc(p.name)}</title><style>
@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font:11pt/1.45 Arial,Helvetica,sans-serif;color:#111;margin:0}
h1{font-size:19pt;margin:0 0 1mm}h2{font-size:11pt;text-transform:uppercase;letter-spacing:.05em;color:#555;margin:7mm 0 2mm}
.top{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:3mm}.cols{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin-top:5mm}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:2mm;border-bottom:1px solid #ccc;vertical-align:top}th{font-size:9pt;color:#555;text-transform:uppercase}
.r{text-align:right;white-space:nowrap}.muted{color:#555}.verdict{margin-top:6mm;padding:3mm;border:1px solid #111}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:16mm;margin-top:18mm}.sign div{border-top:1px solid #111;padding-top:2mm;font-size:9.5pt}
.demo{position:fixed;top:40%;left:0;right:0;text-align:center;transform:rotate(-24deg);font-size:64pt;font-weight:bold;color:rgba(180,35,24,.14)}
</style></head><body>${demo ? '<div class="demo">DEMO · VZOR</div>' : ''}
<div class="top"><div><h1>${esc(title)}</h1><div class="muted">č. ${h.number} · stavba: ${esc(p.name)}</div></div><div class="r">Datum předání:<br><b>${czDate(h.handed_on)}</b></div></div>
<div class="cols"><div><h2>Zhotovitel</h2><b>${esc(c.legal_name || '—')}</b>${addr ? '<br>' + esc(addr) : ''}${c.ico ? '<br>IČO: ' + esc(c.ico) : ''}${c.dic ? '<br>DIČ: ' + esc(c.dic) : ''}${c.contact_name ? '<br>' + esc(c.contact_name) : ''}${c.phone ? ', ' + esc(c.phone) : ''}</div>
<div><h2>Objednatel</h2><b>${esc(p.customer || '—')}</b>${p.contact ? '<br>' + esc(p.contact) : ''}${p.address ? '<br>Místo stavby: ' + esc(p.address) : ''}</div></div>
<h2>Předávané práce</h2>${h.works.length ? `<table><thead><tr><th>Práce</th><th class="r">Množství</th></tr></thead><tbody>${h.works.map(w => `<tr><td>${esc(cz(w.name))}</td><td class="r">${esc([w.qty, w.unit].filter(Boolean).join(' ')) || '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Rozsah dle smlouvy / rozpočtu.</p>'}
<h2>Vady a nedodělky</h2>${h.defects.length ? `<table><thead><tr><th>Popis</th><th>Termín odstranění</th><th>Odstraněno</th></tr></thead><tbody>${h.defects.map(d => `<tr><td>${esc(d.text)}</td><td>${d.due_on ? czDate(d.due_on) : '—'}</td><td>${d.fixed_on ? czDate(d.fixed_on) : ''}</td></tr>`).join('')}</tbody></table>` : '<p>Bez vad a nedodělků.</p>'}
${h.note ? `<h2>Poznámka</h2><p>${esc(h.note)}</p>` : ''}
${verdict ? `<div class="verdict">${esc(verdict)}${h.signed_by ? `<br>Převzal(a): <b>${esc(h.signed_by)}</b>, dne ${czDate(h.signed_on)}` : ''}</div>` : ''}
<div class="sign"><div>Za zhotovitele (předal)</div><div>Za objednatele (převzal)</div></div>
</body></html>`
}

export function printHandover(html: string) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc || !frame.contentWindow) { frame.remove(); throw new Error('print_unavailable') }
  doc.open(); doc.write(html); doc.close()
  frame.contentWindow.focus(); frame.contentWindow.print()
  setTimeout(() => frame.remove(), 60000)
}
