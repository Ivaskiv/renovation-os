/* Fields the server needs before an invoice can be issued (create_project_invoice → company_profile_incomplete). */
export type RequiredField = 'legal_name' | 'ico' | 'bank_account'
export const INVOICE_REQUIRED: readonly RequiredField[] = ['legal_name', 'ico', 'bank_account']
