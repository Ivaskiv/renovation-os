import './EstimateSheet.css'
import type { Language } from '../types'

export function CalculatorDialogActions({ language, canApply, onCancel, onApply }: { language: Language; canApply: boolean; onCancel: () => void; onApply: () => void }) {
  return <div className="estimate-dialog-actions"><button type="button" className="details-button" onClick={onCancel}>{language === 'ua' ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button><button type="button" className="new-project-button" disabled={!canApply} onClick={onApply}>{language === 'ua' ? 'ЗАСТОСУВАТИ' : 'POUŽÍT'}</button></div>
}
