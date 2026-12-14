---
slug: hello-world
title: Building a Zero-Framework Academic Site with an Encrypted Flag Vault
date: 2026-12-08
category: blog
lang: en
summary: Notes on refactoring my personal homepage into a multi-page static site with Markdown lecture notes, an RSS feed, and a client-side AES-256-GCM Flag Vault.
tags: Web, Systems, Cryptography, Meta
---

I recently reorganized my homepage from a single HTML document into a small multi-page static site: a focused overview on the landing page, a filterable [Research & Projects](../../projects/) archive, a [Blog & Lecture Notes](../) section, and an interactive [Flag Vault](../../vault/).

## Why stay zero-framework?

An academic homepage should load fast, remain readable years later, and never break because a JavaScript ecosystem upgraded three major versions behind your back. Everything here compiles from plain Markdown and JSON using a small zero-dependency Node script (`scripts/build.mjs`) directly into static HTML and CSS—no runtime framework, no third-party tracker, and zero external CDN requirements.

## Lecture notes online

Over Summer 2026 I served as a TA for SJTU's PPCA *RISC-V CPU Simulator* project and wrote four introductory lecture notes walking from combinational logic and clocks all the way to single-cycle datapaths, five-stage pipelining, and Tomasulo's out-of-order algorithm. All four notes are now readable directly in the browser under **Lecture Notes**, alongside downloadable Beamer PDF slides.

## How the Flag Vault works

I wanted a small interactive corner on the site that reflects my interest in systems security and CTF Pwn—where entering a `flag{...}` unlocks hidden cards, notes, or themes.

Because GitHub Pages serves static files publicly, naively checking `if (input === "flag{...}")` in JavaScript would leak both the flag and the hidden content in `view-source:`. Instead, each vault entry is sealed at build time with **PBKDF2-SHA256** and **AES-256-GCM**:

```text
flag{...} + random 16B salt
   │
   ▼  PBKDF2-HMAC-SHA256 (100,000 iterations)
256-bit AES key + 12B IV
   │
   ▼  Web Crypto AES-256-GCM decrypt + tag verify
plaintext secret payload (HTML / theme unlock)
```

Only the ciphertext, salt, IV, and challenge prompts are committed to the repository—never plaintext answers, friend links, or hidden posts. Unlocking an answer can pop up a reply, jump to a friend's site, or decrypt hidden blog posts straight into Blog & Notes.

If you're curious, head over to the [Flag Vault](../../vault/) and start with **Who am I?**.
