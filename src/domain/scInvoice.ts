/* SUB-INVOICE-PDF: the subcontractor's invoice (faktura) as a printable A4 page, always in Czech (a legal document).
   Built from the snapshot the database returns (sc_invoice_doc / the signed «data»); pure, tested in Node. */
export type ScInvoiceDoc = {
  number: string; issued: string; due: string; amount_cents: number; currency: string; vs: string; item: string; project: string; address: string | null
  supplier: { name: string; ico: string | null; address: string | null; bank: string | null; vat: string }
  buyer: { name: string; ico: string | null; dic: string | null; address: string | null }
}
export type Signature = { at: string | null; by: string | null; hash: string | null }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const d = (iso: string | null | undefined) => iso ? `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}` : '—'
const kc = (c: number) => (c / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Kč'

/* what is still missing before the subcontractor may sign (the buyer's data is the owner's to fill) */
export function missingForSign(doc: ScInvoiceDoc): ('ico' | 'address' | 'bank')[] {
  const s = doc.supplier, out: ('ico' | 'address' | 'bank')[] = []
  if (!s.ico) out.push('ico'); if (!s.address) out.push('address'); if (!s.bank) out.push('bank')
  return out
}

export function scInvoiceHtml(doc: ScInvoiceDoc, sign: Signature): string {
  const s = doc.supplier, b = doc.buyer
  const signed = sign.at ? `<div class="sig"><b>Elektronicky podepsáno</b> (jednoduchý elektronický podpis): ${esc(sign.by)} · ${esc(new Date(sign.at).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' }))}<br><small>SHA-256 obsahu: ${esc(sign.hash)}</small></div>`
    : '<div class="sig draft">NÁVRH — zatím nepodepsáno</div>'
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Faktura ${esc(doc.number)}</title><style>
body{font-family:Arial,sans-serif;color:#111;margin:0;padding:18mm;font-size:11pt}h1{font-size:20pt;margin:0 0 4mm}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin:6mm 0}.box{border:1px solid #bbb;padding:4mm}.box h2{font-size:10pt;text-transform:uppercase;color:#555;margin:0 0 2mm}
table{width:100%;border-collapse:collapse;margin:6mm 0}td,th{border-bottom:1px solid #ddd;padding:2mm;text-align:left}td.r,th.r{text-align:right}
.total{font-size:14pt;font-weight:bold;text-align:right}.sig{margin-top:10mm;padding:4mm;border:1px solid #2f5848;font-size:10pt}.sig.draft{border-style:dashed;color:#8f5b00}
small{color:#555;word-break:break-all}</style></head><body>
<h1>Faktura č. ${esc(doc.number)}</h1>
<div>Datum vystavení: ${d(doc.issued)} · Datum splatnosti: ${d(doc.due)} · Variabilní symbol: ${esc(doc.vs || doc.number)}</div>
<div class="two"><div class="box"><h2>Dodavatel</h2><b>${esc(s.name)}</b><br>${esc(s.address || '—')}<br>IČO: ${esc(s.ico || '—')}<br>${esc(s.vat)}<br>Fyzická osoba zapsaná v živnostenském rejstříku</div>
<div class="box"><h2>Odběratel</h2><b>${esc(b.name)}</b><br>${esc(b.address || '—')}<br>IČO: ${esc(b.ico || '—')}${b.dic ? '<br>DIČ: ' + esc(b.dic) : ''}</div></div>
<div>Bankovní účet: <b>${esc(s.bank || '—')}</b> · Způsob úhrady: převodem</div>
<table><thead><tr><th>Označení dodávky</th><th class="r">Množství</th><th class="r">Cena</th></tr></thead>
<tbody><tr><td>${esc(doc.item)}${doc.address ? '<br><small>Místo plnění: ' + esc(doc.address) + '</small>' : ''}</td><td class="r">1</td><td class="r">${kc(doc.amount_cents)}</td></tr></tbody></table>
<div class="total">Celkem k úhradě: ${kc(doc.amount_cents)}</div>
<p><small>Dodavatel není plátcem DPH. Dílo dle smlouvy o dílo; etapa převzata objednatelem.</small></p>
${signed}
</body></html>`
}
