/* Printable Czech invoice built only from the frozen invoice snapshot (never from live profile data).
   The browser's print dialog saves it as PDF ("Uložit jako PDF"), so no extra library or font is needed.
   VAT: a non-payer gets a full invoice with "Nejsem plátce DPH". For a VAT payer (or unknown status) only an
   advance request is produced ("není daňovým dokladem"): a tax document needs the VAT rate decided by the accountant. */
import type { Invoice } from './useLifecycle'

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])
export const czk = (cents: number) => (cents / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Kč'
export const czDate = (iso: string | null) => iso ? iso.slice(8, 10).replace(/^0/, '') + '. ' + iso.slice(5, 7).replace(/^0/, '') + '. ' + iso.slice(0, 4) : ''

/* Last day of the invoiced month (DUZP for monthly partial supply). */
export function periodEnd(month: string): string { const d = new Date(month.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }

export type InvoiceDocKind = 'invoice' | 'advance_request' | 'blocked'
export function invoiceDocKind(invoice: Invoice): InvoiceDocKind {
  const vat = invoice.snapshot.supplier.vat_status
  if (vat === 'NON_PAYER') return 'invoice'
  return invoice.kind === 'advance' ? 'advance_request' : 'blocked'
}

export function invoiceHtml(invoice: Invoice): string {
  const s = invoice.snapshot.supplier, c = invoice.snapshot.customer, p = invoice.snapshot.project
  const kind = invoiceDocKind(invoice)
  if (kind === 'blocked') throw new Error('vat_document_not_supported')
  const heading = kind === 'invoice' ? (invoice.kind === 'advance' ? 'Zálohová faktura' : 'Faktura') : 'Výzva k platbě zálohy'
  const supplierAddr = [s.street, [s.postal_code, s.city].filter(Boolean).join(' '), s.country && s.country !== 'CZ' ? s.country : ''].filter(Boolean)
  const account = [s.bank_account, s.iban ? 'IBAN ' + s.iban : ''].filter(Boolean).join(' · ')
  return `<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><title>${esc(heading)} ${esc(invoice.number)}</title><style>
@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font:11pt/1.45 Arial,Helvetica,sans-serif;color:#111;margin:0}
h1{font-size:20pt;margin:0 0 2mm}.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:4mm}
.no{font-size:13pt;font-weight:bold}.cols{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin:6mm 0}.box h3{font-size:9pt;text-transform:uppercase;letter-spacing:.06em;color:#555;margin:0 0 1.5mm}
table{width:100%;border-collapse:collapse;margin-top:4mm}th,td{text-align:left;padding:2.5mm 2mm;border-bottom:1px solid #ccc;vertical-align:top}th{font-size:9pt;color:#555;text-transform:uppercase}
.r{text-align:right;white-space:nowrap}.total td{font-size:13pt;font-weight:bold;border-bottom:2px solid #111}.pay{display:grid;grid-template-columns:auto 1fr;gap:1.5mm 6mm;margin-top:6mm}
.pay b{white-space:nowrap}.note{margin-top:8mm;font-size:9.5pt;color:#333}.demo{position:fixed;top:40%;left:0;right:0;text-align:center;transform:rotate(-24deg);font-size:64pt;font-weight:bold;color:rgba(180,35,24,.14);pointer-events:none}.muted{color:#555}
</style></head><body>
${(invoice.snapshot as { demo?: boolean }).demo ? '<div class="demo">DEMO · VZOR</div><div class="muted">Ukázkový doklad z DEMO firmy. Není daňovým dokladem.</div>' : ''}
<div class="top"><div><h1>${esc(heading)}</h1>${kind === 'advance_request' ? '<div class="muted">Není daňovým dokladem.</div>' : ''}</div><div class="r"><div class="no">č. ${esc(invoice.number)}</div><div>Variabilní symbol: <b>${esc(invoice.variable_symbol)}</b></div></div></div>
<div class="cols"><div class="box"><h3>Dodavatel</h3><b>${esc(s.legal_name)}</b><br>${supplierAddr.map(esc).join('<br>')}<br>IČO: ${esc(s.ico)}${s.dic ? '<br>DIČ: ' + esc(s.dic) : ''}${s.registry ? '<br><span class="muted">' + esc(s.registry) + '</span>' : ''}${s.phone || s.email ? '<br>' + esc([s.phone, s.email].filter(Boolean).join(' · ')) : ''}</div>
<div class="box"><h3>Odběratel</h3><b>${esc(c.name || '—')}</b>${c.address ? '<br>' + esc(c.address) : ''}${c.contact ? '<br>' + esc(c.contact) : ''}</div></div>
<div class="pay"><span>Datum vystavení:</span><b>${czDate(invoice.issued_on)}</b>${invoice.snapshot.period_month ? `<span>Datum uskutečnění plnění:</span><b>${czDate(periodEnd(invoice.snapshot.period_month))}</b><span>Období plnění:</span><b>${czDate(invoice.snapshot.period_month)} – ${czDate(periodEnd(invoice.snapshot.period_month))}</b>` : ''}<span>Datum splatnosti:</span><b>${czDate(invoice.due_on)}</b><span>Způsob platby:</span><b>převodem</b><span>Bankovní účet:</span><b>${esc(account)}</b></div>
<table><thead><tr><th>Popis</th><th class="r">Částka</th></tr></thead><tbody>
<tr><td>${esc(invoice.title)}<br><span class="muted">Zakázka: ${esc(p.name)}${p.address ? ', ' + esc(p.address) : ''}${p.estimate_version ? ' · rozpočet v' + esc(p.estimate_version) : ''}</span></td><td class="r">${czk(invoice.amount_cents)}</td></tr>
${invoice.kind === 'final' && invoice.snapshot.invoiced_before_cents > 0 ? `<tr><td class="muted">Cena díla celkem ${czk(invoice.snapshot.contract_cents)}, z toho již fakturováno ${czk(invoice.snapshot.invoiced_before_cents)}</td><td></td></tr>` : ''}
<tr class="total"><td>Celkem k úhradě</td><td class="r">${czk(invoice.amount_cents)}</td></tr></tbody></table>
<div class="note">${s.vat_status === 'NON_PAYER' ? 'Dodavatel není plátcem DPH.' : 'Daňový doklad bude vystaven po přijetí platby.'}${s.contact ? '<br>Vystavil: ' + esc(s.contact) : ''}</div>
</body></html>`
}

/* Opens the print dialog for the invoice in a hidden frame (the owner chooses "Save as PDF"). */
export function printInvoice(invoice: Invoice) {
  const html = invoiceHtml(invoice)
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc || !frame.contentWindow) { frame.remove(); throw new Error('print_unavailable') }
  doc.open(); doc.write(html); doc.close()
  const win = frame.contentWindow
  const done = () => window.setTimeout(() => frame.remove(), 1000)
  win.addEventListener('afterprint', done)
  window.setTimeout(() => { win.focus(); win.print(); window.setTimeout(done, 60000) }, 250)
}
