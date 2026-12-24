/* Texts and helpers for password recovery (kept apart from components for fast refresh). */
export const MIN_PASSWORD = 8
export const recoveryCopy = {
  ua: { forgot: 'Забули пароль?', resetTitle: 'Відновлення пароля', resetHint: 'Вкажіть email, з яким ви входите. Надішлемо посилання для нового пароля.', email: 'Email', send: 'Надіслати посилання', sending: 'Надсилаємо…', sent: 'Якщо такий email зареєстровано, лист із посиланням уже в дорозі. Перевірте також «Спам».', back: 'Назад до входу', failed: 'Не вдалося надіслати лист. Спробуйте за хвилину.', newTitle: 'Новий пароль', newHint: `Щонайменше ${MIN_PASSWORD} символів.`, password: 'Новий пароль', repeat: 'Повторіть пароль', save: 'Зберегти пароль', saving: 'Зберігаємо…', mismatch: 'Паролі не збігаються.', short: `Пароль має бути щонайменше ${MIN_PASSWORD} символів.`, saveFailed: 'Не вдалося змінити пароль. Відкрийте посилання з листа ще раз.', done: 'Пароль змінено.' },
  cz: { forgot: 'Zapomněli jste heslo?', resetTitle: 'Obnovení hesla', resetHint: 'Zadejte e-mail, kterým se přihlašujete. Pošleme odkaz pro nové heslo.', email: 'E-mail', send: 'Poslat odkaz', sending: 'Odesíláme…', sent: 'Pokud je tento e-mail registrován, odkaz je na cestě. Zkontrolujte i „Spam“.', back: 'Zpět k přihlášení', failed: 'E-mail se nepodařilo odeslat. Zkuste to za minutu.', newTitle: 'Nové heslo', newHint: `Alespoň ${MIN_PASSWORD} znaků.`, password: 'Nové heslo', repeat: 'Zopakujte heslo', save: 'Uložit heslo', saving: 'Ukládáme…', mismatch: 'Hesla se neshodují.', short: `Heslo musí mít alespoň ${MIN_PASSWORD} znaků.`, saveFailed: 'Heslo se nepodařilo změnit. Otevřete odkaz z e-mailu znovu.', done: 'Heslo bylo změněno.' },
}

/* Where the reset link returns: the app root of the current deployment (local or Vercel). */
export function resetRedirect(location: Pick<Location, 'origin' | 'pathname'>): string {
  return location.origin + location.pathname
}

