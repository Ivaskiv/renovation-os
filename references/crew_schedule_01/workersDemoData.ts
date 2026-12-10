import type { DemoPayment, DemoShift, DemoWorker, Specialization } from './workersDemoLogic'

// All records in this file are isolated preview fixtures. Nothing writes to Supabase.
export const demoWorkers: DemoWorker[] = [
  {
    "id": "xlsx-1",
    "firstName": "DIMA",
    "lastName": "",
    "rateCZK": 200,
    "type": "PERMANENT",
    "primarySpecializationId": "zednik",
    "brigadeId": null,
    "source": "Prace  (1).xlsx · Řaři!A2:B2",
    "sourceProvenance": "Ім'я й ставка з Excel; спеціалізація й тип — тестові припущення"
  },
  {
    "id": "xlsx-2",
    "firstName": "MIŠA",
    "lastName": "",
    "rateCZK": 300,
    "type": "BRIGADE",
    "primarySpecializationId": "instalater",
    "brigadeId": "demo-brigade-1",
    "source": "Prace  (1).xlsx · Řaři!A3:B3",
    "sourceProvenance": "Ім'я й ставка з Excel; спеціалізація й тип — тестові припущення"
  },
  {
    "id": "xlsx-3",
    "firstName": "SLAVKO",
    "lastName": "",
    "rateCZK": 220,
    "type": "PERMANENT",
    "primarySpecializationId": "fasadnik",
    "brigadeId": null,
    "source": "Prace  (1).xlsx · Řaři!A4:B4",
    "sourceProvenance": "Ім'я й ставка з Excel; спеціалізація й тип — тестові припущення"
  },
  {
    "id": "xlsx-4",
    "firstName": "NAZAR",
    "lastName": "",
    "rateCZK": 200,
    "type": "BRIGADE",
    "primarySpecializationId": "pomocny_delnik",
    "brigadeId": "demo-brigade-1",
    "source": "Prace  (1).xlsx · Řaři!A5:B5",
    "sourceProvenance": "Ім'я й ставка з Excel; спеціалізація й тип — тестові припущення"
  },
  {
    "id": "xlsx-5",
    "firstName": "VOLODIA",
    "lastName": "",
    "rateCZK": 350,
    "type": "BRIGADE",
    "primarySpecializationId": "stroje",
    "brigadeId": "demo-brigade-1",
    "source": "Prace  (1).xlsx · Řaři!A6:B6",
    "sourceProvenance": "Ім'я й ставка з Excel; спеціалізація й тип — тестові припущення"
  }
]

export const demoSpecializations: Specialization[] = [
  {
    "code": "sadrokartonar",
    "nameCs": "Sádrokartonář",
    "nameUk": "Монтажник гіпсокартону",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "zednik",
    "nameCs": "Zedník",
    "nameUk": "Муляр",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "fasadnik",
    "nameCs": "Fasádník",
    "nameUk": "Фасадник",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "stukater",
    "nameCs": "Štukatér / omítkář",
    "nameUk": "Штукатур",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "malir",
    "nameCs": "Malíř pokojů",
    "nameUk": "Маляр",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "obkladac",
    "nameCs": "Obkladač / dlaždič",
    "nameUk": "Плиточник",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "podlahar",
    "nameCs": "Podlahář",
    "nameUk": "Майстер підлог",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "elektrikar",
    "nameCs": "Elektrikář",
    "nameUk": "Електрик",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "instalater",
    "nameCs": "Instalatér / topenář",
    "nameUk": "Сантехнік",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "demolice",
    "nameCs": "Pracovník bouracích prací",
    "nameUk": "Демонтажник",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "betonar",
    "nameCs": "Betonář",
    "nameUk": "Бетонувальник",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "izolater",
    "nameCs": "Izolatér / zateplovač",
    "nameUk": "Ізолювальник / утеплювач",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "klempir",
    "nameCs": "Klempíř / pokrývač",
    "nameUk": "Бляхар / покрівельник",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "montaznik_dveri",
    "nameCs": "Montážník dveří a zárubní",
    "nameUk": "Монтажник дверей",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "vzduchotechnik",
    "nameCs": "Montážník vzduchotechniky",
    "nameUk": "Монтажник вентиляції",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "venkovni_upravy",
    "nameCs": "Pracovník venkovních úprav",
    "nameUk": "Майстер зовнішніх робіт",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "pomocny_delnik",
    "nameCs": "Pomocný stavební dělník",
    "nameUk": "Підсобний робітник",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "stavebni_delnik",
    "nameCs": "Stavební dělník – univerzál",
    "nameUk": "Будівельник-універсал",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "doprava",
    "nameCs": "Řidič / zásobování stavby",
    "nameUk": "Водій / постачання об'єкта",
    "approvalStatus": "DRAFT"
  },
  {
    "code": "stroje",
    "nameCs": "Obsluha stavebních strojů",
    "nameUk": "Оператор будівельної техніки",
    "approvalStatus": "DRAFT"
  }
]

export const demoProjects = ['FANDA SVITINSKYJ', 'kralupy2'] as const
export const demoBrigades = [
  { id: 'demo-brigade-1', name: 'Бригада №1 · ДЕМО' },
  { id: 'demo-brigade-2', name: 'Бригада №2 · ДЕМО' },
] as const

// 5 × 11 hours are owner-reported TEST entries, NOT GPS or approved attendance.
export const demoShifts: DemoShift[] = demoWorkers.map((worker, index): DemoShift => ({
  id: `owner-demo-${index + 1}`,
  workerId: worker.id,
  projectId: 'kralupy2',
  date: '2026-11-20',
  plannedHours: null,
  actualHours: 11,
  status: 'PENDING',
  origin: 'OWNER_DEMO',
})).concat([
  { id: 'plan-demo-1', workerId: 'xlsx-1', projectId: 'FANDA SVITINSKYJ', date: '2026-11-23', plannedHours: 8, actualHours: null, status: 'PLANNED', origin: 'SYNTHETIC_PLAN' },
  { id: 'plan-demo-2', workerId: 'xlsx-2', projectId: 'kralupy2', date: '2026-11-23', plannedHours: 8, actualHours: null, status: 'PLANNED', origin: 'SYNTHETIC_PLAN' },
])

// Illustrative ledger, NOT sourced from the owner's workbook.
export const demoPayments: DemoPayment[] = [
  { id: 'payment-demo-1', workerId: 'xlsx-1', date: '2026-11-19', payPeriod: '2026-11', type: 'ADVANCE', amountCZK: 1500, status: 'CONFIRMED', source: 'SYNTHETIC_DEMO' },
  { id: 'payment-demo-2', workerId: 'xlsx-2', date: '2026-11-18', payPeriod: '2026-10', type: 'SALARY', amountCZK: 11000, status: 'CONFIRMED', source: 'SYNTHETIC_DEMO' },
  { id: 'payment-demo-3', workerId: 'xlsx-3', date: '2026-11-20', payPeriod: '2026-10', type: 'PREVIOUS_MONTH_TOP_UP', amountCZK: 2000, status: 'CONFIRMED', source: 'SYNTHETIC_DEMO' },
  { id: 'payment-demo-4', workerId: 'xlsx-4', date: '2026-11-20', payPeriod: '2026-11', type: 'ADVANCE', amountCZK: 1200, status: 'PENDING', source: 'SYNTHETIC_DEMO' },
]
