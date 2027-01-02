/* BOT-SUBCONTRACT: an OSVČ subcontractor in the bot — no shifts. «📋 Мої етапи», «✅ Етап готовий», «🧾 Моя фактура»,
   «🔧 Додаткова робота». The owner gets each with buttons (o:ma / o:mr milestone, o:ia invoice). All checks are in the
   database (telegram_sc_*); this file only turns answers into words and buttons, in Ukrainian or Czech. */
import { packId, unpackId } from './workerNext.ts'
import type { Lang } from './welcome.ts'
import { handleOfferCallback, handleOfferText, type OfferDeps } from './offerBot.ts'

type Ms = { id: string; title: string; due: string | null; price: number; status: 'planned' | 'submitted' | 'accepted' | 'rejected'; billed: boolean }
type Extra = { code: string; title: string; price: number; status: 'draft' | 'sent' | 'approved' | 'rejected' }
type Sub = { id: string; title: string; project: string; status: string; price: number; advance: number; paid: number; advance_billed: boolean; milestones: Ms[]; extras?: Extra[] }
export type ScMe = { member: string; name: string; subs: Sub[] } | null
export type ScDeps = {
  me: (chatId: number) => Promise<ScMe>
  submit: (chatId: number, ms: string) => Promise<{ status: string; title?: string }>
  invoice: (chatId: number, sub: string, kind: 'advance' | 'milestone', ms: string | null, number: string) => Promise<{ status: string; amount?: number; due?: string; number?: string }>
  extra: (chatId: number, sub: string, title: string, cents: number) => Promise<{ status: string; code?: string }>
  state: (chatId: number, kind: 'invoice' | 'extra' | null, payload: Record<string, unknown>) => Promise<void>
  take: (chatId: number) => Promise<{ kind: 'invoice' | 'extra'; payload: Record<string, string> } | null>
  msDecide: (chatId: number, ms: string, accept: boolean) => Promise<{ status: string; title?: string }>
  invApprove: (chatId: number, inv: string) => Promise<{ status: string; number?: string; reason?: string }>
  /* PAY-01: any worker confirms cash he got */
  confirm?: (chatId: number, payout: string) => Promise<{ status: string; amount?: number }>
  /* SUB-OFFER-01: the job offer before the subcontract is agreed */
  offer?: OfferDeps
  /* AUTO-D: the owner's one tap on extra work the assistant priced */
  /* BOT v26: deadline shift from the subcontractor's request card; Czech title for the customer */
  shift?: (chatId: number, ms: string, approve: boolean) => Promise<{ status: string; title?: string; due?: string; later?: number; days?: number }>
  addendumCz?: (chatId: number, id: string, title: string) => Promise<void>
  addendum?: (chatId: number, id: string, send: boolean) => Promise<{ status: string; code?: string; title?: string; project?: string; customer_cents?: number; state?: string }>
}
type Reply = { text: string; extra?: Record<string, unknown> }

const B = { ua: { list: '📋 Мої етапи', done: '✅ Етап готовий', inv: '🧾 Моя фактура', extra: '🔧 Додаткова робота' }, cz: { list: '📋 Moje etapy', done: '✅ Etapa hotová', inv: '🧾 Moje faktura', extra: '🔧 Vícepráce' } } as const
export const scKeyboard = (lang: Lang) => ({ keyboard: [[{ text: B[lang].list }, { text: B[lang].done }], [{ text: B[lang].inv }, { text: B[lang].extra }]], resize_keyboard: true, is_persistent: true })
const plain = (t: string) => t.replace(/\uFE0F/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
export function scButton(text: string): 'list' | 'done' | 'inv' | 'extra' | null {
  const t = plain(text)
  for (const k of ['list', 'done', 'inv', 'extra'] as const) if (plain(B.ua[k]) === t || plain(B.cz[k]) === t) return k
  return /^\/(etapy|stages)$/.test(t) ? 'list' : null
}
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ').replace(/\s/g, '\u00a0') + '\u00a0Kč'
const day = (iso: string | null) => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.` : '—'
const MS_UA = { planned: '⏳', submitted: '🔎 на перевірці', accepted: '✅ прийнято', rejected: '↩️ на доробку' } as const
const EX_UA = { draft: '📝 у власника', sent: '⏳ чекає замовника — не починайте', approved: '✅ погоджено — можна робити', rejected: '↩️ не погоджено — не робіть' } as const
const EX_CZ = { draft: '📝 u majitele', sent: '⏳ čeká na zákazníka — nezačínejte', approved: '✅ schváleno — můžete', rejected: '↩️ neschváleno — nedělejte' } as const
const MS_CZ = { planned: '⏳', submitted: '🔎 ke kontrole', accepted: '✅ převzato', rejected: '↩️ k dopracování' } as const
/* «1200 Kč», «8 000», «8000,-» at the end of the sentence = his price */
export function parseExtra(text: string): { title: string; cents: number } | null {
  const m = /^(.*?)[\s,–-]*(\d[\d\s]{0,8}(?:[.,]\d{1,2})?)\s*(?:kč|кч|крон\w*|czk|,-)?\s*$/i.exec(text.trim())
  if (!m || m[1].trim().length < 3) return null
  return { title: m[1].trim().slice(0, 160), cents: Math.round(Number(m[2].replace(/\s/g, '').replace(',', '.')) * 100) }
}

const kb = (lang: Lang) => ({ reply_markup: scKeyboard(lang) })
/* milestones are stored in Czech (they go into the contract); a Ukrainian chat shows the Ukrainian name */
const UA_TITLE: Record<string, string> = {
  'Demontáž staré elektroinstalace, drážky a krabice': 'Демонтаж старої проводки, штроби й коробки',
  'Nové rozvody (kabely) ve všech místnostech': 'Нові кабелі в усіх кімнатах',
  'Nový rozvaděč, jističe a proudové chrániče': 'Новий щиток, автомати й ПЗВ',
  'Kompletace: zásuvky, vypínače, svítidla': 'Встановлення розеток, вимикачів, світильників',
}
export const msName = (title: string, lang: Lang) => lang === 'ua' ? (UA_TITLE[title] ?? title.replace(/^Vícepráce (D\d+):/, 'Додаткова робота $1:')) : title
function list(me: NonNullable<ScMe>, lang: Lang): string {
  const ua = lang === 'ua'
  return me.subs.map(s => [`📐 «${s.project}» · ${s.title}`, ...s.milestones.map((m, i) => `${i + 1}. ${msName(m.title, lang)} — ${ua ? 'до' : 'do'} ${day(m.due)} · ${kc(m.price)} · ${(ua ? MS_UA : MS_CZ)[m.status]}`),
    ...(s.extras ?? []).map(x => `🔧 ${x.code} ${x.title} · ${kc(x.price)} · ${(ua ? EX_UA : EX_CZ)[x.status]}`),
    ua ? `Разом ${kc(s.price)} · отримано ${kc(s.paid)} · лишилось ${kc(s.price - s.paid)}` : `Celkem ${kc(s.price)} · přijato ${kc(s.paid)} · zbývá ${kc(s.price - s.paid)}`].join('\n')).join('\n\n')
}

/* null = this chat is not a subcontractor (the caller goes on as usual) */
export async function handleScText(d: ScDeps, chatId: number, text: string, lang: Lang, isShift: boolean): Promise<Reply[] | null> {
  if (d.offer && !isShift && !scButton(text)) { const r = await handleOfferText(d.offer, chatId, text); if (r) return r }
  const me = await d.me(chatId)
  if (!me || !me.subs.length) return null
  const ua = lang === 'ua', btn = scButton(text)
  if (!btn && !isShift) {
    const pending = await d.take(chatId)
    if (pending?.kind === 'invoice') {
      const r = await d.invoice(chatId, pending.payload.sub, pending.payload.kind as 'advance' | 'milestone', pending.payload.ms || null, text.trim().slice(0, 40))
      if (r.status === 'ok') return [{ text: ua ? `🧾 Фактуру № ${r.number} на ${kc(r.amount ?? 0)} підготовлено (строк оплати ${day(r.due ?? null)}). Перевірте PDF і підпишіть у «📱 Застосунок» → «Мої фактури» — тоді її побачить власник.` : `🧾 Faktura č. ${r.number} na ${kc(r.amount ?? 0)} připravena (splatnost ${day(r.due ?? null)}). Zkontrolujte PDF a podepište v aplikaci → «Moje faktury».`, extra: kb(lang) }]
      return [{ text: ua ? 'Не вдалося записати фактуру. Спробуйте ще раз: «🧾 Моя фактура».' : 'Fakturu se nepodařilo zapsat. Zkuste znovu.', extra: kb(lang) }]
    }
    if (pending?.kind === 'extra') {
      const p = parseExtra(text)
      if (!p) { await d.state(chatId, 'extra', pending.payload); return [{ text: ua ? 'Напишіть що і ціну вашої роботи числом у кінці, напр.: «Новий ввідний кабель від лічильника 8000».' : 'Napište co a cenu vaší práce číslem na konci, např.: „Nový přívod od elektroměru 8000“.' }] }
      const r = await d.extra(chatId, pending.payload.sub, p.title, p.cents)
      if (r.status === 'ok') return [{ text: ua ? `🔧 ${r.code}: «${p.title}» за ${kc(p.cents)} передано власнику. Почніть цю роботу лише після його «так» — інакше її можуть не оплатити.` : `🔧 ${r.code}: „${p.title}“ za ${kc(p.cents)} předáno majiteli. Začněte až po jeho souhlasu.`, extra: kb(lang) }]
      return [{ text: ua ? 'Не вдалося передати. Спробуйте ще раз.' : 'Nepodařilo se předat. Zkuste znovu.', extra: kb(lang) }]
    }
  }
  if (isShift) return [{ text: ua ? 'Ви працюєте на підряді (OSVČ): зміни й години не потрібні. Кнопки нижче — для етапів і фактур.' : 'Pracujete na subdodávku (OSVČ): směny ani hodiny nejsou potřeba. Tlačítka níže jsou pro etapy a faktury.', extra: kb(lang) }]
  const running = me.subs.filter(s => s.status === 'in_progress' || s.status === 'agreed')
  if (btn === 'done') {
    const open = me.subs.filter(s => s.status === 'in_progress').flatMap(s => s.milestones.filter(m => m.status === 'planned' || m.status === 'rejected'))
    if (!open.length) return [{ text: ua ? 'Немає етапів, які можна здати зараз.' : 'Žádná etapa k předání.', extra: kb(lang) }]
    return [{ text: ua ? 'Який етап готовий?' : 'Která etapa je hotová?', extra: { reply_markup: { inline_keyboard: open.slice(0, 8).map(m => [{ text: msName(m.title, lang).slice(0, 60), callback_data: 'c:s:' + packId(m.id) }]) } } }]
  }
  if (btn === 'inv') {
    const rows: { text: string; callback_data: string }[][] = []
    for (const s of running.concat(me.subs.filter(x => x.status === 'done'))) {
      if (s.advance > 0 && !s.advance_billed) rows.push([{ text: (ua ? 'Аванс · ' : 'Záloha · ') + kc(s.advance), callback_data: `c:i:${packId(s.id)}:a` }])
      for (const m of s.milestones.filter(x => x.status === 'accepted' && !x.billed)) rows.push([{ text: `${msName(m.title, lang).slice(0, 40)} · ${kc(m.price)}`, callback_data: `c:i:${packId(s.id)}:${packId(m.id)}` }])
    }
    if (!rows.length) return [{ text: ua ? 'Зараз нема за що виставляти фактуру: спершу власник має прийняти етап.' : 'Teď není co fakturovat: majitel musí nejdřív převzít etapu.', extra: kb(lang) }]
    return [{ text: ua ? 'За що фактура? Суму візьму з договору.' : 'Za co je faktura? Částku vezmu ze smlouvy.', extra: { reply_markup: { inline_keyboard: rows.slice(0, 8) } } }]
  }
  if (btn === 'extra') {
    if (!running.length) return [{ text: ua ? 'Немає підряду в роботі.' : 'Žádná probíhající subdodávka.', extra: kb(lang) }]
    if (running.length > 1) return [{ text: ua ? 'Для якого об’єкта?' : 'Pro kterou stavbu?', extra: { reply_markup: { inline_keyboard: running.map(s => [{ text: s.project.slice(0, 60), callback_data: 'c:x:' + packId(s.id) }]) } } }]
    await d.state(chatId, 'extra', { sub: running[0].id })
    return [{ text: ua ? 'Опишіть одним повідомленням, що треба зробити додатково і скільки коштує ваша робота, напр.: «Новий ввідний кабель від лічильника — алюмінієвий стояк 8000». Фото можна надіслати окремо.' : 'Popište jednou zprávou, co je navíc a kolik stojí vaše práce, např.: „Nový přívod od elektroměru 8000“. Fotky pošlete zvlášť.' }]
  }
  return [{ text: list(me, lang), extra: kb(lang) }]
}

export async function handleScCallback(d: ScDeps, chatId: number, data: string, lang: Lang): Promise<Reply[] | null> {
  if (d.offer && /^(j:|o:(ca|cr|sa|vc):)/.test(data)) return handleOfferCallback(d.offer, chatId, data)
  const ua = lang === 'ua', p = data.split(':')
  if (p[0] === 'c' && p[1] === 's') {
    const ms = unpackId(p[2] ?? ''); if (!ms) return [{ text: ua ? 'Кнопка застаріла.' : 'Tlačítko je staré.' }]
    const r = await d.submit(chatId, ms)
    if (r.status === 'ok') return [{ text: ua ? `🔎 «${msName(r.title ?? '', lang)}» — передано власнику на перевірку. Надішліть кілька фото роботи — вони підуть у файли об’єкта.` : `🔎 „${r.title}“ — předáno majiteli ke kontrole. Pošlete pár fotek práce.`, extra: kb(lang) }]
    return [{ text: r.status === 'already' ? (ua ? 'Цей етап уже на перевірці або прийнятий.' : 'Etapa už je ke kontrole nebo převzata.') : r.status === 'not_started' ? (ua ? 'Роботи за договором ще не почато.' : 'Práce ještě nezačaly.') : (ua ? 'Не вдалося.' : 'Nepodařilo se.'), extra: kb(lang) }]
  }
  if (p[0] === 'c' && p[1] === 'i') {
    const sub = unpackId(p[2] ?? ''), ms = p[3] === 'a' ? null : unpackId(p[3] ?? '')
    if (!sub || (p[3] !== 'a' && !ms)) return [{ text: ua ? 'Кнопка застаріла.' : 'Tlačítko je staré.' }]
    await d.state(chatId, 'invoice', { sub, kind: ms ? 'milestone' : 'advance', ms: ms ?? '' })
    return [{ text: ua ? 'Напишіть номер вашої фактури (як у вашій програмі для фактур). Суму й строк оплати (14 днів) я візьму з договору.' : 'Napište číslo vaší faktury. Částku a splatnost (14 dní) vezmu ze smlouvy.' }]
  }
  if (p[0] === 'c' && p[1] === 'x') {
    const sub = unpackId(p[2] ?? ''); if (!sub) return [{ text: ua ? 'Кнопка застаріла.' : 'Tlačítko je staré.' }]
    await d.state(chatId, 'extra', { sub })
    return [{ text: ua ? 'Опишіть, що треба зробити додатково, і ціну вашої роботи числом у кінці.' : 'Popište vícepráci a cenu vaší práce číslem na konci.' }]
  }
  const uuid = /^[0-9a-f-]{36}$/.test(p[2] ?? '') ? p[2] : null
  if (p[0] === 'c' && p[1] === 'r' && uuid && d.confirm) {
    const r = await d.confirm(chatId, uuid)
    if (r.status === 'ok') return [{ text: ua ? `✅ Дякую, записано: ви отримали ${kc(r.amount ?? 0)}. Власник бачить підтвердження.` : `✅ Děkuji, zapsáno: převzali jste ${kc(r.amount ?? 0)}.` }]
    return [{ text: r.status === 'already' ? (ua ? 'Уже підтверджено.' : 'Už potvrzeno.') : (ua ? 'Не вдалося.' : 'Nepodařilo se.') }]
  }
  if (p[0] === 'o' && (p[1] === 'ma' || p[1] === 'mr') && uuid) {
    const r = await d.msDecide(chatId, uuid, p[1] === 'ma')
    if (r.status === 'accepted') return [{ text: `✅ Етап «${msName(r.title ?? '', 'ua')}» прийнято. Підрядник може надіслати фактуру — вона прийде сюди.` }]
    if (r.status === 'rejected') return [{ text: `↩️ Етап «${msName(r.title ?? '', 'ua')}» повернуто на доробку. Напишіть підряднику, що виправити.` }]
    return [{ text: r.status === 'already' ? 'Цей етап уже вирішено.' : 'Не вдалося.' }]
  }
  if (p[0] === 'o' && (p[1] === 'da' || p[1] === 'dr') && uuid && d.addendum) {
    const r = await d.addendum(chatId, uuid, p[1] === 'da')
    if (r.status === 'sent' && r.title && d.addendumCz) await d.addendumCz(chatId, uuid, r.title).catch(() => undefined)
    if (r.status === 'sent') return [{ text: `📨 ${r.code} «${r.title}» надіслано замовнику: ${kc(r.customer_cents ?? 0)}.\nПідрядник знає, що починати можна після погодження замовника.` }]
    if (r.status === 'cancelled') return [{ text: `↩️ ${r.code} відхилено. Підряднику написано не виконувати цю роботу.` }]
    return [{ text: r.status === 'already' ? 'Цей додаток уже вирішено.' : 'Не вдалося.' }]
  }
  if (p[0] === 'o' && (p[1] === 'sh' || p[1] === 'sn') && uuid && d.shift) {
    const r = await d.shift(chatId, uuid, p[1] === 'sh')
    const dd = (iso?: string) => iso ? iso.slice(0, 10).split('-').reverse().join('.') : '—'
    if (r.status === 'moved') return [{ text: `✅ Дедлайн «${r.title}» перенесено на ${dd(r.due)}.${r.later ? `\nНаступні етапи (${r.later}) зсунуто на ${r.days} дн.` : ''}\nПідрядника повідомлено.` }]
    if (r.status === 'kept') return [{ text: `↩️ Дедлайн «${r.title}» лишився ${dd(r.due)}. Підрядника повідомлено.` }]
    return [{ text: r.status === 'already' ? 'Цей запит уже вирішено.' : 'Не вдалося.' }]
  }
  if (p[0] === 'o' && p[1] === 'ia' && uuid) {
    const r = await d.invApprove(chatId, uuid)
    if (r.status === 'approved') return [{ text: `✅ Фактуру № ${r.number} підтверджено до оплати. «Оплачено» позначте в застосунку після переказу.` }]
    if (r.status === 'blocked') return [{ text: 'Не можна підтвердити: етап цієї фактури ще не прийнятий.' }]
    return [{ text: r.status === 'already' ? 'Цю фактуру вже вирішено.' : 'Не вдалося.' }]
  }
  return null
}
