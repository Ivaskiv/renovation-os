/* UX-02: the object card says what to do next instead of «Дані неповні». Figures stay honest (a draft price is not
   income); the hint is the one step that fills the gap. */
export type CardInput = { rows: number; hasPrice: boolean; costsComplete: boolean } | null
export function cardHint(c: CardInput): [string, string] {
  if (!c) return ['Відкрийте, щоб подивитися кошторис →', 'Otevřete pro zobrazení rozpočtu →']
  if (c.rows === 0) return ['Додайте роботи в кошторис →', 'Přidejte práce do rozpočtu →']
  if (!c.costsComplete) return ['Допишіть витрати в рядках кошторису →', 'Doplňte náklady v řádcích rozpočtu →']
  if (!c.hasPrice) return ['Вкажіть ціну договору →', 'Zadejte smluvní cenu →']
  return ['Надішліть кошторис замовнику — після погодження тут буде сума →', 'Pošlete rozpočet zákazníkovi — po schválení zde bude částka →']
}
