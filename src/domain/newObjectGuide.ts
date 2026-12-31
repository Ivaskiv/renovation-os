/* GUIDE-NEW: «Нова stavba від А до Я» — the assistant walks the owner through a REAL object on real data:
   object → estimate → approval → crew (existing workers count) → schedule → Telegram invite → first shift.
   Each step is checked from the database, so it ticks itself the moment the owner does it. Pure rules. */
export type GuideFacts = {
  projectId: string | null; workRows: number; approved: boolean
  activeWorkers: number; assigned: number; linkedAssigned: number; shifts: number
}
export type GuideStep = { id: string; go: 'projects' | 'object' | 'shifts'; say: [string, string] }
export const GUIDE: GuideStep[] = [
  { id: 'object', go: 'projects', say: ['Натисніть «+ Нова stavba» і заповніть назву, адресу й замовника. Можна вручну, за посиланням або з Excel.', 'Klikněte na «+ Nová stavba» a vyplňte název, adresu a zákazníka. Ručně, odkazem nebo z Excelu.'] },
  { id: 'estimate', go: 'object', say: ['Кошторис: додайте роботи з кількістю й ціною. Жовті числа — мої пропозиції, їх можна прийняти.', 'Rozpočet: přidejte práce s množstvím a cenou. Žlutá čísla jsou moje návrhy, můžete je přijmout.'] },
  { id: 'approve', go: 'object', say: ['Погодьте кошторис: надішліть замовнику на портал або позначте «Погоджено» самі. Лише на погоджений об’єкт можна ставити людей.', 'Schvalte rozpočet: pošlete ho zákazníkovi na portál, nebo označte «Schváleno» sami. Jen na schválenou stavbu lze plánovat lidi.'] },
  { id: 'crew', go: 'shifts', say: ['Бригада: ваші справжні працівники вже тут. Нового додайте формою або голосом у боті.', 'Parta: vaši skuteční pracovníci už tu jsou. Nového přidejte formulářem nebo hlasem v botu.'] },
  { id: 'schedule', go: 'shifts', say: ['Графік: поставте людей на цей об’єкт — по днях або кнопкою «Пн–Сб →».', 'Rozvrh: naplánujte lidi na tuto stavbu — po dnech nebo tlačítkem «Po–So →».'] },
  { id: 'invite', go: 'shifts', say: ['Запросіть працівника в Telegram: кнопка «Запросити» біля нього або в боті. Після цього він сам бачить графік.', 'Pozvěte pracovníka do Telegramu: tlačítko «Pozvat» u něj nebo v botu. Pak sám vidí svůj rozvrh.'] },
  { id: 'shift', go: 'shifts', say: ['Перша зміна: працівник натискає «▶️ Почати зміну» на об’єкті. Години підуть у табель самі.', 'První směna: pracovník klepne na «▶️ Začít směnu» na stavbě. Hodiny půjdou do docházky samy.'] },
]

export function guideDone(f: GuideFacts): boolean[] {
  return [!!f.projectId, f.workRows > 0, f.approved, f.activeWorkers > 0, f.assigned > 0, f.linkedAssigned > 0, f.shifts > 0]
}
/* The step to show: the first one not done yet; all done → -1. */
export const guideCurrent = (f: GuideFacts) => guideDone(f).findIndex(d => !d)

export const guideKey = (tenantId: string) => 'ros-guide-new:' + tenantId
export type GuideState = { startedAt: string; projectId: string | null }
export function readGuide(raw: string | null): GuideState | null {
  try { const v = JSON.parse(raw ?? ''); if (typeof v?.startedAt === 'string') return { startedAt: v.startedAt, projectId: typeof v.projectId === 'string' ? v.projectId : null } } catch { /* none */ }
  return null
}
