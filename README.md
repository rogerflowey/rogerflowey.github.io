# Yuetian Wang — Personal Academic Homepage

Source repository for [https://rogerflowey.github.io/](https://rogerflowey.github.io/).

A zero-framework multi-page static academic homepage with Research & Projects filtering, Markdown Blog & PPCA RISC-V Lecture Notes, Atom RSS feed, and a client-side **AES-256-GCM Flag Vault** supporting multi-answer challenges (`Who am I?`), popup text replies, friend-link portals, and encrypted hidden blog posts.

## Structure

- `content/site.json` — Profile, PGP key metadata, News timeline, Education, Research, Projects, Teaching, Honors, and Skills.
- `content/pgp.asc` — Source-of-truth ASCII-armored PGP public key (published to `/pgp.asc` and embedded into `/vault/#pgp`).
- `content/posts/*.md` — Public Markdown blog posts and lecture notes.
- `content/secret-posts/*.md` *(gitignored)* — Private Markdown posts encrypted into the Flag Vault at build time.
- `content/vault.local.json` *(gitignored)* — Plaintext authoring manifest for your challenges and answers (see `content/vault.local.example.json` for schema).
- `content/vault-sealed.json` *(committed)* — Ciphertext-only vault (`PBKDF2-HMAC-SHA256` + DEK wrapping + `AES-256-GCM`).
- `assets/vendor/openpgp.min.js` — Self-hosted OpenPGP.js v6.3.3 (`LGPL-3.0`, see `assets/vendor/openpgp-LICENSE.txt`), loaded only on `/vault/`.
- `scripts/build.mjs` — Zero-dependency Node ESM generator (auto-syncs `vault.local.json` if present, then builds all pages, `pgp.asc`, `assets/pgp-data.js`, `assets/vault-data.js`, and `feed.xml`).
- `scripts/vault.mjs` — CLI tool to sync, list, seal, or test-verify vault answers.

## Workflows

### Rebuild the static site

```bash
node scripts/build.mjs
```

If `content/vault.local.json` exists locally, `build.mjs` automatically encrypts your answers & `content/secret-posts/*.md` into `content/vault-sealed.json` and `assets/vault-data.js`.

### Author `Who am I?` multi-answer entries

Edit `content/vault.local.json` (gitignored; copy from `content/vault.local.example.json` if starting fresh). Each answer under `"challengeId": "who-am-i"` supports `"aliases"` and one of three action types:

1. **Popup text reply (`"type": "reply"`)** — Opens a modal with Markdown content and saves it in the discovered list.
2. **Unlock hidden blog post(s) (`"type": "posts"`)** — Encrypts one or more Markdown files from `content/secret-posts/*.md`. Unlocking reveals them in a modal, adds them to `/blog/`, and makes them readable at `/blog/unlocked/#<slug>`.
3. **Friend link jump (`"type": "redirect"`)** — Opens a friend portal modal with countdown + `Open now ↗` + `Cancel jump` and saves the link in the discovered list.

Verify any answer locally from the CLI:

```bash
node scripts/vault.mjs list
node scripts/vault.mjs verify --answer "your-answer"
```

### Add a public blog post

Create a Markdown file in `content/posts/` (e.g. `2026-12-15-my-post.md`) with frontmatter (`slug`, `title`, `date`, `category: blog`, `lang`, `summary`, `tags`), then run `node scripts/build.mjs`.

## Local Preview

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` (Web Crypto requires `https://` or `localhost`).
