/* Shared object-screen constants: one source for the screen and its cards (no import cycle). */
export const BLOCKED = {
  brief: 'Редагування цих полів чекає на ORDER-02A.',
  none: 'ще не зберігається',
  noneTitle: 'Підтвердження «Витрат немає» ще не зберігається: у кошторисі немає такого поля.',
  legacy: 'Рішення щодо запису ще не зберігається: у кошторисі немає такого поля.',
  target: 'Ціль маржі ще не зберігається: використовується 25 %.',
  importXlsx: 'Імпорт у наявний об\'єкт ще недоступний: імпорт створює новий об\'єкт.',
  support: 'Канал підтримки ще не підключено.',
}
export const ESTIMATE_COLS = ['Робота', 'Ціна за од.', 'К-сть', 'Од.', 'Сума'] /* the owner's sheet order */
