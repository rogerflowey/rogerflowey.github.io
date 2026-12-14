#!/usr/bin/env node
// Zero-dependency multi-answer cryptographic Flag Vault CLI.
// Scheme:
//   - Single vault-wide 16B salt + PBKDF2-HMAC-SHA256 (100,000 iters) -> 32B masterBits
//   - lookupTag = base64(SHA-256(masterBits || ":lookup"))  -> O(1) lookup across unlimited answers
//   - kek       = SHA-256(masterBits || ":kek")             -> AES-256-GCM wraps a random 32B DEK
//   - payload   = AES-256-GCM(DEK, JSON)                    -> supports reply, redirect, and encrypted blog posts
//
// Locked payloads, answer strings, friend URLs, and secret blog posts are never stored in plaintext in git.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, renderMarkdown } from "./markdown.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export const VAULT_SEALED_FILE = path.join(ROOT, "content", "vault-sealed.json");
export const VAULT_LOCAL_FILE = path.join(ROOT, "content", "vault.local.json");

const KDF_ITERATIONS = 100000;
const KEY_LEN = 32;

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest();
}

export function deriveKeyMaterial(answerText, vaultSaltBuf, iterations = KDF_ITERATIONS) {
  const masterBits = crypto.pbkdf2Sync(
    Buffer.from(String(answerText), "utf8"),
    vaultSaltBuf,
    iterations,
    KEY_LEN,
    "sha256"
  );
  const lookupTag = sha256(Buffer.concat([masterBits, Buffer.from(":lookup", "utf8")])).toString("base64");
  const kek = sha256(Buffer.concat([masterBits, Buffer.from(":kek", "utf8")]));
  return { lookupTag, kek };
}

function aesGcmEncrypt(keyBuf, plaintextBuf) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyBuf, iv);
  const enc = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    data: Buffer.concat([enc, tag]).toString("base64"),
  };
}

function aesGcmDecrypt(keyBuf, ivB64, dataB64) {
  const iv = Buffer.from(ivB64, "base64");
  const combined = Buffer.from(dataB64, "base64");
  const ciphertext = combined.subarray(0, combined.length - 16);
  const tag = combined.subarray(combined.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", keyBuf, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function estimateReadingMinutes(text) {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinWords = text
    .replace(/[\u4e00-\u9fff]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(cjk / 350 + latinWords / 220));
}

function loadSecretPost(relFilePath) {
  const full = path.isAbsolute(relFilePath) ? relFilePath : path.join(ROOT, relFilePath);
  const raw = fs.readFileSync(full, "utf8");
  const { data, body } = parseFrontmatter(raw);
  const { html, toc } = renderMarkdown(body);
  const basename = path.basename(full, ".md");
  const slug = data.slug || basename.replace(/^\d{4}-\d{2}-\d{2}-/, "");
  return {
    slug,
    title: data.title || slug,
    date: data.date || "2026-12-08",
    lang: data.lang || "zh-Hans",
    summary: data.summary || "",
    tags: Array.isArray(data.tags) ? data.tags : [],
    readingMinutes: estimateReadingMinutes(body),
    toc,
    html,
  };
}

function buildSecretPayload(spec) {
  const type = spec.type || "reply";
  if (type === "redirect") {
    if (!spec.url) throw new Error(`Redirect answer "${spec.id}" requires "url"`);
    return {
      type: "redirect",
      badge: spec.badge || "FRIEND LINK",
      title: spec.title || spec.url,
      url: spec.url,
      message: spec.message || `Jumping to ${spec.title || spec.url}…`,
      delayMs: Number.isFinite(spec.delayMs) ? spec.delayMs : 1500,
      autoRedirect: spec.autoRedirect !== false,
    };
  }
  if (type === "posts") {
    const files = Array.isArray(spec.postFiles) ? spec.postFiles : [];
    const inlinePosts = Array.isArray(spec.posts) ? spec.posts : [];
    const posts = [
      ...files.map(loadSecretPost),
      ...inlinePosts.map((p) => {
        const { html, toc } = renderMarkdown(p.body || "");
        return {
          slug: p.slug,
          title: p.title || p.slug,
          date: p.date || "2026-12-08",
          lang: p.lang || "zh-Hans",
          summary: p.summary || "",
          tags: Array.isArray(p.tags) ? p.tags : [],
          readingMinutes: estimateReadingMinutes(p.body || ""),
          toc,
          html,
        };
      }),
    ];
    if (!posts.length) throw new Error(`Posts answer "${spec.id}" requires postFiles or posts`);
    return {
      type: "posts",
      badge: spec.badge || "BLOG UNLOCKED",
      title: spec.title || "Hidden Blog Unlocked",
      message:
        spec.message ||
        `Unlocked ${posts.length} hidden ${posts.length === 1 ? "post" : "posts"}. They are now readable here and in Blog & Notes.`,
      posts,
    };
  }

  // Default: "reply" (text popup / unlocked card)
  const bodyMarkdown = spec.bodyFile
    ? fs.readFileSync(path.isAbsolute(spec.bodyFile) ? spec.bodyFile : path.join(ROOT, spec.bodyFile), "utf8")
    : spec.body || "";
  return {
    type: "reply",
    badge: spec.badge || "DECRYPTED",
    title: spec.title || "Unlocked",
    popup: spec.popup !== false,
    themeUnlock: spec.themeUnlock || null,
    attestationUnlock: Boolean(spec.attestationUnlock),
    bodyHtml: renderMarkdown(bodyMarkdown).html,
  };
}

export function sealAnswerRecord(spec, vaultSaltBuf, iterations = KDF_ITERATIONS) {
  if (!spec.id || !spec.answer) {
    throw new Error("Each answer requires id and answer");
  }
  const caseSensitive = Boolean(spec.caseSensitive);
  const rawAnswers = [spec.answer, ...(Array.isArray(spec.aliases) ? spec.aliases : [])];
  const uniqueAnswers = [
    ...new Set(
      rawAnswers
        .map((a) => String(a).trim())
        .filter(Boolean)
        .map((a) => (caseSensitive ? a : a.toLowerCase()))
    ),
  ];
  if (!uniqueAnswers.length) {
    throw new Error(`Answer "${spec.id}" has no non-empty answer strings`);
  }

  const dek = crypto.randomBytes(KEY_LEN);
  const payloadObj = buildSecretPayload(spec);
  const encryptedPayload = aesGcmEncrypt(dek, Buffer.from(JSON.stringify(payloadObj), "utf8"));

  const keys = uniqueAnswers.map((ans) => {
    const { lookupTag, kek } = deriveKeyMaterial(ans, vaultSaltBuf, iterations);
    const wrapped = aesGcmEncrypt(kek, dek);
    return {
      lookupTag,
      iv: wrapped.iv,
      wrappedDek: wrapped.data,
    };
  });

  return {
    id: spec.id,
    challengeId: spec.challengeId || null,
    hidden: Boolean(spec.hidden),
    keys,
    payload: {
      iv: encryptedPayload.iv,
      ciphertext: encryptedPayload.data,
    },
  };
}

export function sealVaultManifest(manifest) {
  const vaultSalt = crypto.randomBytes(16);
  const challenges = (manifest.challenges || []).map((c) => ({
    id: c.id,
    slot: c.slot || "0x01",
    title: c.title || c.id,
    category: c.category || "Challenge",
    difficulty: c.difficulty || "Open",
    multiAnswer: Boolean(c.multiAnswer),
    showTotalCount: c.showTotalCount !== false,
    prompt: c.prompt || "",
    challengeCode: c.challengeCode || null,
    placeholder: c.placeholder || "flag{...}",
    hint: c.hint || "",
  }));

  const entries = (manifest.answers || []).map((ans) => sealAnswerRecord(ans, vaultSalt, KDF_ITERATIONS));

  return {
    version: 2,
    kdf: {
      algo: "PBKDF2-SHA256",
      iterations: KDF_ITERATIONS,
      salt: vaultSalt.toString("base64"),
    },
    challenges,
    entries,
  };
}

export function verifyAnswerAgainstVault(vaultData, rawInput) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return [];
  const candidates = trimmed === trimmed.toLowerCase() ? [trimmed] : [trimmed, trimmed.toLowerCase()];
  const saltBuf = Buffer.from(vaultData.kdf.salt, "base64");
  const iterations = vaultData.kdf.iterations;
  const matched = [];
  const seenIds = new Set();

  for (const cand of candidates) {
    const { lookupTag, kek } = deriveKeyMaterial(cand, saltBuf, iterations);
    for (const entry of vaultData.entries || []) {
      if (seenIds.has(entry.id)) continue;
      const keyRec = (entry.keys || []).find((k) => k.lookupTag === lookupTag);
      if (!keyRec) continue;
      try {
        const dek = aesGcmDecrypt(kek, keyRec.iv, keyRec.wrappedDek);
        const plainBuf = aesGcmDecrypt(dek, entry.payload.iv, entry.payload.ciphertext);
        seenIds.add(entry.id);
        matched.push({ entry, payload: JSON.parse(plainBuf.toString("utf8")) });
      } catch {
        // Auth tag mismatch
      }
    }
  }
  return matched;
}

export function loadSealedVault(filePath = VAULT_SEALED_FILE) {
  if (!fs.existsSync(filePath)) {
    return {
      version: 2,
      kdf: { algo: "PBKDF2-SHA256", iterations: KDF_ITERATIONS, salt: crypto.randomBytes(16).toString("base64") },
      challenges: [],
      entries: [],
    };
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function saveSealedVault(vaultData, filePath = VAULT_SEALED_FILE) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(vaultData, null, 2) + "\n", "utf8");
}

export function syncFromLocalManifest(localFile = VAULT_LOCAL_FILE, sealedFile = VAULT_SEALED_FILE) {
  if (!fs.existsSync(localFile)) return false;
  const manifest = JSON.parse(fs.readFileSync(localFile, "utf8"));
  const sealed = sealVaultManifest(manifest);
  saveSealedVault(sealed, sealedFile);
  return sealed;
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        opts[key] = true;
      } else {
        opts[key] = next;
        i += 1;
      }
    }
  }
  return opts;
}

function usage() {
  console.log(`Usage:
  node scripts/vault.mjs sync [--file content/vault.local.json]
      Encrypts your local manifest & secret posts into content/vault-sealed.json

  node scripts/vault.mjs list
      Lists public challenges and counts of sealed entries

  node scripts/vault.mjs verify --answer "<answer or flag{...}>"
      Tests decrypting against content/vault-sealed.json

  node scripts/vault.mjs seal --id <id> --answer "<ans>" --type <reply|redirect|posts> ...
      Quick-seals a single entry directly into content/vault-sealed.json
      Options:
        --challenge <challengeId>  --aliases "a,b"  --case-sensitive  --hidden
        --title "..."  --badge "..."  --body "..." / --body-file secret.md
        --url "https://..."  --message "..."  --delay-ms 1500
        --post-files "content/secret-posts/a.md,content/secret-posts/b.md"`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  const opts = parseCliArgs(process.argv.slice(3));

  if (cmd === "sync") {
    const src = opts.file ? path.resolve(opts.file) : VAULT_LOCAL_FILE;
    if (!fs.existsSync(src)) {
      console.error(`Local vault manifest not found: ${src}`);
      process.exit(1);
    }
    const sealed = syncFromLocalManifest(src, VAULT_SEALED_FILE);
    console.log(
      `Synced ${sealed.challenges.length} challenges & ${sealed.entries.length} encrypted answers -> content/vault-sealed.json`
    );
  } else if (cmd === "list") {
    const v = loadSealedVault();
    console.log(`Vault v${v.version} (${v.challenges.length} challenges, ${v.entries.length} sealed answers):`);
    for (const c of v.challenges) {
      const count = v.entries.filter((e) => e.challengeId === c.id && !e.hidden).length;
      console.log(`  ${c.slot.padEnd(6)} ${c.id.padEnd(14)} ${c.title} (${count} public sealed entries)`);
    }
    const standalone = v.entries.filter((e) => !e.challengeId || e.hidden).length;
    if (standalone) console.log(`  hidden/standalone entries: ${standalone}`);
  } else if (cmd === "verify") {
    const ans = opts.answer || opts.flag;
    if (!ans) {
      console.error("Missing --answer (or --flag)");
      process.exit(1);
    }
    const v = loadSealedVault();
    const hits = verifyAnswerAgainstVault(v, ans);
    if (!hits.length) {
      console.error("✗ MAC mismatch: no matching entry found.");
      process.exit(1);
    }
    for (const { entry, payload } of hits) {
      console.log(`✓ Matched ${entry.id} (challenge=${entry.challengeId || "standalone"}, type=${payload.type}): ${payload.title}`);
      if (payload.type === "redirect") console.log(`  -> URL: ${payload.url}`);
      if (payload.type === "posts") console.log(`  -> Posts: ${payload.posts.map((p) => p.slug).join(", ")}`);
    }
  } else if (cmd === "seal") {
    const v = loadSealedVault();
    const saltBuf = Buffer.from(v.kdf.salt, "base64");
    const spec = {
      id: opts.id,
      challengeId: opts.challenge || null,
      answer: opts.answer || opts.flag,
      aliases: opts.aliases ? opts.aliases.split(",").map((s) => s.trim()).filter(Boolean) : [],
      caseSensitive: Boolean(opts["case-sensitive"]),
      hidden: Boolean(opts.hidden),
      type: opts.type || "reply",
      badge: opts.badge,
      title: opts.title,
      body: opts.body,
      bodyFile: opts["body-file"],
      url: opts.url,
      message: opts.message,
      delayMs: opts["delay-ms"] ? Number(opts["delay-ms"]) : undefined,
      postFiles: opts["post-files"] ? opts["post-files"].split(",").map((s) => s.trim()).filter(Boolean) : [],
      themeUnlock: opts.theme || null,
    };
    const rec = sealAnswerRecord(spec, saltBuf, v.kdf.iterations);
    v.entries = (v.entries || []).filter((e) => e.id !== rec.id);
    v.entries.push(rec);
    saveSealedVault(v);
    console.log(`Sealed "${rec.id}" (${spec.type}) into content/vault-sealed.json.`);
  } else {
    usage();
  }
}
