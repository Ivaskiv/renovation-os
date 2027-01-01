/* PDF-01: the estimate as a printable page for the customer — the owner's Excel layout (category with subtotal, then
   work · price per unit · quantity · unit · total), in the customer's language, without empty rows. Approved addenda
   (vícepráce D1…) follow as their own block. Saved as PDF through the browser's print dialog, like the invoice.
   Sums come from rowAmount (one source of truth with the object screen); Czech names from the dictionary + owner's DNA. */
import { rowAmount, type Group } from './objectScreen.ts'
import { translateCs } from './i18n/translate.ts'

export type PdfCompany = { legal_name: string | null; ico: string | null; phone: string | null; email: string | null } | null
export type PdfAddendum = { code: string; title: string; cents: number }
export type EstimatePdfInput = {
  lang: 'ua' | 'cz'; project: string; customer: string | null; address: string | null; version: number | null; date: string
  company: PdfCompany; groups: Group[]; addenda: PdfAddendum[]; ownerTerms?: Record<string, string>
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])
const money = (cents: number) => (cents / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\s/g, '\u00a0') + '\u00a0Kč'
const num = (v: string) => (v ?? '').trim()
const UNIT_CZ: Record<string, string> = Object.fromEntries([['м²', 'm²'], ['м2', 'm²'], ['м.п.', 'm'], ['м', 'm'], ['шт', 'ks'], ['год', 'hod.'], ['кг', 'kg'], ['паушально', 'kpl'], ['м³', 'm³']])
const day = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '. ' + iso.slice(0, 4)

const T = {
  cz: { title: 'Rozpočet', version: 'verze', customer: 'Zákazník', address: 'Místo stavby', item: 'Položka', price: 'Cena/j.', qty: 'Mn.', unit: 'MJ', total: 'Celkem',
    sum: 'Celkem bez DPH', extra: 'Vícepráce (dodatky k rozpočtu)', withExtra: 'Celkem včetně dodatků bez DPH', supplier: 'Zhotovitel', buyer: 'Objednatel', sign: 'datum a podpis',
    note: 'Ceny jsou uvedeny bez DPH. DPH bude uvedena na faktuře dle zákona č. 235/2004 Sb. Práce nad rámec rozpočtu se provádějí jen na základě schváleného dodatku.' },
  ua: { title: 'Кошторис', version: 'версія', customer: 'Замовник', address: 'Адреса об’єкта', item: 'Робота', price: 'Ціна/од.', qty: 'К-сть', unit: 'Од.', total: 'Сума',
    sum: 'Разом без ПДВ', extra: 'Додаткові роботи (доповнення до кошторису)', withExtra: 'Разом із доповненнями без ПДВ', supplier: 'Виконавець', buyer: 'Замовник', sign: 'дата й підпис',
    note: 'Ціни вказано без ПДВ. ПДВ буде вказано у фактурі згідно із законом № 235/2004 Sb. Роботи понад кошторис виконуються лише за погодженим доповненням.' },
}

export type PdfLine = { name: string; price: string; qty: string; unit: string; cents: number }
export type PdfGroup = { name: string; cents: number; lines: PdfLine[] }
/* Groups → printable lines: empty rows and empty groups are left out; a lump sum shows no unit price. */
export function pdfGroups(groups: Group[], lang: 'ua' | 'cz', ownerTerms: Record<string, string> = {}): PdfGroup[] {
  const tr = (s: string) => lang === 'cz' ? translateCs(s, ownerTerms).text : s
  return groups.map(g => {
    const lines = g.rows.map(r => ({ r, a: rowAmount(r) })).filter(x => x.a.kind === 'normal' || x.a.kind === 'lump').map(({ r, a }) => {
      const lump = a.kind === 'lump' || r.unit === 'паушально'
      return { name: tr(r.name.trim()), price: lump ? '' : num(r.price), qty: lump ? '1' : num(r.qty), unit: lang === 'cz' ? (lump ? 'kpl' : UNIT_CZ[r.unit] ?? r.unit) : (lump ? 'паушально' : r.unit), cents: a.cents }
    })
    return { name: tr(g.name.trim()), cents: lines.reduce((s, l) => s + l.cents, 0), lines }
  }).filter(g => g.lines.length)
}

export function estimatePdfHtml(i: EstimatePdfInput): string {
  const t = T[i.lang], groups = pdfGroups(i.groups, i.lang, i.ownerTerms)
  const total = groups.reduce((s, g) => s + g.cents, 0), extra = i.addenda.reduce((s, a) => s + a.cents, 0)
  const tr = (s: string) => i.lang === 'cz' ? translateCs(s, i.ownerTerms ?? {}).text : s
  const c = i.company
  return `<!DOCTYPE html><html lang="${i.lang === 'cz' ? 'cs' : 'uk'}"><head><meta charset="utf-8"><title>${esc(t.title)} · ${esc(i.project)}</title><style>
@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:10pt/1.4 Arial,Helvetica,sans-serif;color:#111;margin:0}
.top{display:flex;justify-content:space-between;gap:8mm;align-items:flex-start}h1{font-size:18pt;margin:0}.muted{color:#555}.r{text-align:right;white-space:nowrap}
.boxes{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3mm;margin:5mm 0}.box{background:#f2f4f5;border-radius:2mm;padding:2.5mm 3mm}.box.total{background:#1e5a3a;color:#fff}.box b{display:block;font-size:11pt}
table{width:100%;border-collapse:collapse}th{background:#1e5a3a;color:#fff;text-align:left;padding:2mm;font-size:9pt}td{padding:1.4mm 2mm;border-bottom:.2mm solid #d5d9dd;vertical-align:top}
tr.g td{background:#eef1f3;font-weight:bold;border-bottom:.3mm solid #b9c0c6}tr.sum td{font-weight:bold;font-size:11.5pt;background:#e3efe7}tr{break-inside:avoid}
.note{margin-top:5mm;font-size:8.5pt;color:#444}.sign{display:grid;grid-template-columns:1fr 1fr;gap:16mm;margin-top:16mm}.sign div{border-top:.3mm solid #111;padding-top:1.5mm;font-size:9pt;color:#444}
</style></head><body>
<div class="top"><div><h1>${esc(t.title)}${i.version ? ' · ' + esc(t.version) + ' ' + esc(i.version) : ''}</h1><div class="muted">${esc(i.project)} · ${esc(day(i.date))}</div></div>
<div class="r">${c?.legal_name ? '<b>' + esc(c.legal_name) + '</b><br>' : ''}${c?.ico ? 'IČO ' + esc(c.ico) + '<br>' : ''}${esc([c?.phone, c?.email].filter(Boolean).join(' · '))}</div></div>
<div class="boxes"><div class="box"><span class="muted">${esc(t.customer)}</span><b>${esc(i.customer || '—')}</b></div><div class="box"><span class="muted">${esc(t.address)}</span><b>${esc(i.address || '—')}</b></div>
<div class="box total"><span>${esc(t.sum)}</span><b>${money(total)}</b></div></div>
<table><thead><tr><th>${esc(t.item)}</th><th class="r">${esc(t.price)}</th><th class="r">${esc(t.qty)}</th><th>${esc(t.unit)}</th><th class="r">${esc(t.total)}</th></tr></thead><tbody>
${groups.map(g => `<tr class="g"><td colspan="4">${esc(g.name)}</td><td class="r">${money(g.cents)}</td></tr>` + g.lines.map(l => `<tr><td>${esc(l.name)}</td><td class="r">${esc(l.price)}</td><td class="r">${esc(l.qty)}</td><td>${esc(l.unit)}</td><td class="r">${money(l.cents)}</td></tr>`).join('')).join('\n')}
<tr class="sum"><td colspan="4">${esc(t.sum)}</td><td class="r">${money(total)}</td></tr></tbody></table>
${i.addenda.length ? `<table style="margin-top:5mm"><tbody><tr class="g"><td colspan="2">${esc(t.extra)}</td></tr>${i.addenda.map(a => `<tr><td>${esc(a.code)} · ${esc(tr(a.title))}</td><td class="r">${money(a.cents)}</td></tr>`).join('')}
<tr class="sum"><td>${esc(t.withExtra)}</td><td class="r">${money(total + extra)}</td></tr></tbody></table>` : ''}
<div class="note">${esc(t.note)}</div>
<div class="sign"><div>${esc(t.supplier)} · ${esc(t.sign)}</div><div>${esc(t.buyer)} · ${esc(t.sign)}</div></div>
</body></html>`
}
