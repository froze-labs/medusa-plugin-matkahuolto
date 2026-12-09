# medusa-plugin-matkahuolto

Open-source Medusa (2.20+) fulfillment plugin for Matkahuolto: a Fulfillment Module Provider plus
pickup-point store routes, admin UI, label storage, tracking jobs and returns. It is the reference
implementation that the later Posti and PostNord plugins copy.

Repository layout is described in `README.md`. Patterns shared with the Posti and PostNord plugins
(layout, normalized types, option names) are described in `CONVENTIONS.md`; update it when a
convention changes. The project is small, so there is no `docs/` directory: documentation goes in
`README.md` and `CONVENTIONS.md`.

## Public repository

This repository is public. Everything committed, including history, is published.

- Never commit secrets: no real API credentials, customer IDs or `.env` files. Use
  `.env.example` with placeholder values.
- No real personal data (names, addresses, phone numbers, emails) in fixtures, tests or examples.
  Use clearly fake data.
- No Matkahuolto logos or other carrier branding, and no verbatim copies of non-public carrier
  documentation. Describe the API in our own words.
- The plugin is unofficial and not affiliated with Matkahuolto; keep that note in the README.
- Licence is MIT. Don't add dependencies with incompatible licences.
- Documents produced by AI skills and workflows (brainstorming designs, implementation plans,
  specs, review notes, e.g. anything under `docs/superpowers/`) are not committed or pushed by
  default. Keep them local and untracked unless the developer asks for one to be committed.
- If something sensitive is committed by mistake, stop and tell the developer before pushing.

## Git

- Commit messages follow Conventional Commits (`feat:`, `fix(FRO-123):`, `chore:`, ...).
  - Commit messages are written in English.
  - The ticket number must be included if the commit relates to a ticket on Linear.
- Commits straight to `main` are rejected. Work on a feature branch and open a pull request.
- Branch names: `<type>/<short-description>` in lowercase kebab-case, where `<type>` is a
  Conventional Commits type (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`). Put the
  Linear ticket first in the description when there is one: `feat/FRO-123-pickup-point-sync`,
  `fix/FRO-130-label-pdf-size`, `docs/readme-options-table`.
  - Never use tool-generated branch names such as `claude/...`.
- Commits are authored under the developer's own git identity, never as an AI tool (set
  `user.name` / `user.email` before committing if the environment defaults to something else).
- No AI attribution lines (`Co-Authored-By`, "Generated with") in commits or PRs; a hook rejects
  them.
