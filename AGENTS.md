# Правила для агентів (Claude, Codex та інших)

## Автор комітів — тільки власник репозиторію

Репозиторій приватний, деплой на Vercel (план Hobby). Vercel деплоїть коміт лише тоді,
коли його автор — власник проєкту у Vercel. Коміт з іншим автором
(`Claude <noreply@anthropic.com>`, бот Codex тощо) Vercel блокує:
"commit author does not have contributing access".

Тому кожен коміт у цьому репозиторії робиться від імені власника:

```sh
git -c user.name="Ivaskiv" -c user.email="viraivaskiv@gmail.com" commit -m "..."
```

або один раз на клон:

```sh
git config user.name "Ivaskiv"
git config user.email "viraivaskiv@gmail.com"
```

Перед push перевір: `git log -1 --format='%an <%ae>'` має показати
`Ivaskiv <viraivaskiv@gmail.com>`. Якщо ні — `git commit --amend --reset-author --no-edit`
(лише для своїх ще не запушених комітів).

Не додавай трейлери `Co-authored-by` з іншими адресами.

## Злиття PR

У репозиторії дозволено лише "Create a merge commit" (squash і rebase вимкнені),
щоб автором коміту в `main` завжди була власниця. Не вмикай їх назад.

## Гілка `main`

Захист гілок на GitHub Free для приватного репозиторію не працює, тому правила тримаються тут:
- не пушити напряму в `main` — лише через PR;
- ніколи не робити force push (`--force`, `--force-with-lease`) у `main` і не видаляти її;
- не переписувати історію вже запушених комітів.

## Розмір і структура коду

- Жоден файл у `src/` не довший за 600 рядків. Великий екран ділимо на файли-частини в тій самій папці (`src/features/objectScreen/*.tsx`), спільні типи — у `types.ts` поруч.
- Дописуємо до наявного, не переписуємо. Перенос коду між файлами — окремим PR без змін поведінки.
- Логіка й розрахунки — одне джерело правди в `src/domain/`; компоненти лише показують і викликають її.
- Стилі — наявні CSS-класи (`src/features/*/**.css`, `src/App.css`), без нових фреймворків.
- Тести, що перевіряють текст джерела екрана об'єкта, читають усю папку через `tests/helpers/objectScreenSource.mjs`.
- Кожен PR: `npx tsc -b`, `npm run lint`, `npm test` (падінь не більше, ніж на `main`), `npm run build`.
