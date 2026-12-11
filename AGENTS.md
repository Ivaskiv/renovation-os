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
