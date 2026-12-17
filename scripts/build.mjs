#!/usr/bin/env node
// Zero-dependency static site generator for rogerflowey.github.io.
// Automatically syncs content/vault.local.json (if present) into content/vault-sealed.json,
// then emits static multi-page HTML + Atom feed + assets/vault-data.js.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml, parseFrontmatter, renderInline, renderMarkdown } from "./markdown.mjs";
import { loadSealedVault, syncFromLocalManifest, VAULT_LOCAL_FILE } from "./vault.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const ICONS = {
  mail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>`,
  github: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" /></svg>`,
  fileText: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>`,
  mapPin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg>`,
  arrowUpRight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M7 7h10v10" /></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>`,
  lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>`,
  rss: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11a9 9 0 0 1 9 9" /><path d="M4 4a16 16 0 0 1 16 16" /><circle cx="5" cy="19" r="1" /></svg>`,
  moon: `<svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>`,
  sun: `<svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>`,
  terminal: `<svg class="icon-terminal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>`,
  upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>`,
  key: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="5.5" /><path d="m21 2-9.6 9.6" /><path d="m15.5 7.5 3 3L22 7l-3-3" /></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>`,
};

function formatFingerprint(fp) {
  const clean = String(fp || "").replace(/\s+/g, "").toUpperCase();
  const groups = clean.match(/.{1,4}/g) || [];
  if (groups.length === 10) {
    return `${groups.slice(0, 5).join(" ")}  ${groups.slice(5).join(" ")}`;
  }
  return groups.join(" ");
}

function loadPgpData(siteData) {
  const cfg = siteData.pgp;
  if (!cfg || !cfg.keyFile) return null;
  const fullPath = path.join(ROOT, cfg.keyFile);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing PGP public key file: ${fullPath}`);
  }
  const armoredPublicKey = fs.readFileSync(fullPath, "utf8").replace(/\r\n/g, "\n").trim() + "\n";
  if (
    !armoredPublicKey.startsWith("-----BEGIN PGP PUBLIC KEY BLOCK-----") ||
    !armoredPublicKey.includes("-----END PGP PUBLIC KEY BLOCK-----")
  ) {
    throw new Error(`Invalid PGP public key armor in ${fullPath}`);
  }
  if (/PRIVATE KEY/i.test(armoredPublicKey)) {
    throw new Error(`Refusing to publish file containing PRIVATE KEY material: ${fullPath}`);
  }
  return {
    ...cfg,
    fingerprint: String(cfg.fingerprint || "").replace(/\s+/g, "").toUpperCase(),
    formattedFingerprint: formatFingerprint(cfg.fingerprint),
    recipientEmail: siteData.profile.email,
    recipientName: siteData.profile.name,
    armoredPublicKey,
  };
}

function rel(basePath, target) {
  if (!target || target === "/") return basePath === "." ? "./" : `${basePath}/`;
  if (/^https?:\/\/|^mailto:|^#/.test(target)) return target;
  const clean = target.replace(/^\/+/, "");
  return `${basePath}/${clean}`;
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

function formatDateLabel(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mon = months[Number(m) - 1];
  if (!mon) return isoDate;
  return d ? `${mon} ${Number(d)}, ${y}` : `${mon} ${y}`;
}

function writeOut(relPath, content) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

function renderEntryCard(item, { showCategories = false } = {}) {
  const catsAttr = showCategories && item.categories ? ` data-categories="${escapeHtml(item.categories.join(","))}"` : "";
  const repoHtml = item.repoUrl
    ? `<a class="repo-link" href="${escapeHtml(item.repoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.repoLabel || "GitHub")}${ICONS.arrowUpRight}</a>`
    : "";
  const bulletsHtml = (item.bullets || []).map((b) => `<li>${renderInline(b)}</li>`).join("");
  const tagsHtml = (item.tags || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("");

  return `
    <li class="entry" id="${escapeHtml(item.id || "")}"${catsAttr}>
      <div class="entry-header">
        <div class="entry-title-group">
          <h3 class="entry-title">${renderInline(item.title)}</h3>
          ${repoHtml}
        </div>
        <span class="entry-date">${escapeHtml(item.date)}</span>
      </div>
      ${item.meta ? `<p class="entry-meta">${escapeHtml(item.meta)}</p>` : ""}
      <ul class="entry-bullets">${bulletsHtml}</ul>
      ${tagsHtml ? `<ul class="tag-row">${tagsHtml}</ul>` : ""}
    </li>`;
}

function renderVaultModal() {
  return `
  <div class="vault-modal-backdrop" data-vault-modal hidden>
    <div class="vault-modal" role="dialog" aria-modal="true" aria-labelledby="vault-modal-title">
      <div class="vault-modal-head">
        <div class="vault-modal-meta">
          <span class="vault-slot-hex" data-modal-slot>0x01</span>
          <span class="vault-state-badge is-unlocked-badge" data-modal-badge>DECRYPTED</span>
        </div>
        <button type="button" class="modal-close-btn" data-modal-close aria-label="Close dialog">
          ${ICONS.close}
        </button>
      </div>
      <h3 class="vault-modal-title" id="vault-modal-title" data-modal-title></h3>
      <div class="vault-modal-body" data-modal-body></div>
      <div class="vault-modal-actions" data-modal-actions></div>
    </div>
  </div>`;
}

function renderLayout({
  site,
  profile,
  title,
  description,
  canonicalPath,
  basePath,
  activeNav,
  lang = "en",
  headExtra = "",
  mainClass = "container",
  bodyHtml,
  includeVaultScript = false,
  includePgpScripts = false,
  includeModal = false,
}) {
  const canonicalUrl = `${site.url}${canonicalPath}`;
  const navItems = [
    { id: "home", label: "Home", href: rel(basePath, "") },
    { id: "projects", label: "Research & Projects", href: rel(basePath, "projects/") },
    { id: "blog", label: "Blog & Notes", href: rel(basePath, "blog/") },
    { id: "vault", label: "Vault", href: rel(basePath, "vault/"), isVault: true },
  ];

  const navLinksHtml = navItems
    .map((item) => {
      const current = item.id === activeNav ? ' aria-current="page" class="active"' : "";
      const vaultDot = item.isVault ? `<span class="nav-vault-dot" data-vault-nav-dot aria-hidden="true"></span>` : "";
      return `<li><a href="${escapeHtml(item.href)}"${current}>${escapeHtml(item.label)}${vaultDot}</a></li>`;
    })
    .join("");

  const vaultScripts = includeVaultScript
    ? `<script src="${escapeHtml(rel(basePath, "assets/vault-data.js"))}"></script>\n  `
    : "";
  const pgpScripts = includePgpScripts
    ? `<script src="${escapeHtml(rel(basePath, "assets/pgp-data.js"))}"></script>\n  <script src="${escapeHtml(rel(basePath, "assets/vendor/openpgp.min.js"))}"></script>\n  <script src="${escapeHtml(rel(basePath, "assets/pgp.js"))}"></script>\n  `
    : "";

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" data-base="${escapeHtml(basePath)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="author" content="${escapeHtml(profile.name)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(rel(basePath, "favicon.svg"))}" />
  <link rel="alternate" type="application/atom+xml" title="${escapeHtml(profile.name)} — Blog &amp; Notes" href="${escapeHtml(rel(basePath, "feed.xml"))}" />

  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />

  <link rel="stylesheet" href="${escapeHtml(rel(basePath, "assets/styles.css"))}" />
  <script>
    (function () {
      try {
        var saved = localStorage.getItem("theme");
        if (saved === "light" || saved === "dark" || saved === "phosphor") {
          document.documentElement.setAttribute("data-theme", saved);
        }
      } catch (e) {}
    })();
  </script>
  ${headExtra}
</head>
<body>
  <header class="site-header">
    <div class="container nav-inner">
      <a class="brand" href="${escapeHtml(rel(basePath, ""))}">
        <span class="brand-mark" aria-hidden="true">YW</span>
        <span>${escapeHtml(site.shortTitle)}</span>
      </a>
      <div class="nav-right">
        <nav aria-label="Primary">
          <ul class="nav-links">
            ${navLinksHtml}
          </ul>
        </nav>
        <button
          type="button"
          class="theme-toggle"
          id="theme-toggle"
          aria-label="Toggle color theme"
          title="Toggle color theme"
        >
          ${ICONS.moon}
          ${ICONS.sun}
          ${ICONS.terminal}
        </button>
      </div>
    </div>
  </header>

  <main id="top" class="${escapeHtml(mainClass)}">
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-left">
        <span>&copy; ${escapeHtml(site.copyrightYear)} ${escapeHtml(profile.name)}</span>
        <span class="footer-sep" aria-hidden="true">&middot;</span>
        <a href="${escapeHtml(rel(basePath, "feed.xml"))}">Atom Feed</a>
        <span class="footer-sep" aria-hidden="true">&middot;</span>
        <a href="${escapeHtml(rel(basePath, "vault/"))}">Flag Vault</a>
        <span class="footer-sep" aria-hidden="true">&middot;</span>
        <a href="${escapeHtml(rel(basePath, "vault/#pgp"))}">PGP Encrypt</a>
      </div>
      <span>Last updated ${escapeHtml(site.lastUpdated)}</span>
    </div>
  </footer>

  ${includeModal ? renderVaultModal() : ""}
  ${vaultScripts}<script src="${escapeHtml(rel(basePath, "assets/site.js"))}"></script>
  ${pgpScripts}</body>
</html>
`;
}

function buildHomePage(data, posts) {
  const { site, profile } = data;
  const basePath = ".";

  const ldJson = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "Person",
      name: profile.name,
      alternateName: profile.nativeName,
      url: `${site.url}/`,
      email: `mailto:${profile.email}`,
      affiliation: {
        "@type": "CollegeOrUniversity",
        name: profile.institution,
        url: profile.institutionUrl,
      },
      jobTitle: "Undergraduate Student, ACM Honors Class",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Shanghai",
        addressCountry: "CN",
      },
      sameAs: [profile.githubUrl],
    },
    null,
    2
  );

  const headExtra = `<script type="application/ld+json">
${ldJson}
  </script>`;

  const newsHtml = data.news
    .map(
      (n) => `
      <li class="news-item">
        <span class="news-date">${escapeHtml(n.date)}</span>
        <span class="news-text">${renderInline(n.text)}</span>
      </li>`
    )
    .join("");

  const eduHtml = data.education
    .map(
      (e) => `
      <li class="entry">
        <div class="entry-header">
          <div class="entry-title-group">
            <span class="entry-title">${escapeHtml(e.school)}</span>
          </div>
          <span class="entry-date">${escapeHtml(e.date)}</span>
        </div>
        <p class="entry-subtitle">${escapeHtml(e.degree)}</p>
        <p class="coursework"><strong>Selected Coursework:</strong> ${escapeHtml(e.coursework)}</p>
      </li>`
    )
    .join("");

  const featuredResearch = data.research.filter((r) => r.featured);
  const featuredProjects = data.projects.filter((p) => p.featured);

  const blogPosts = posts.filter((p) => p.category === "blog");
  const lectureNotes = posts
    .filter((p) => p.category === "notes")
    .sort((a, b) => (a.seriesOrder || 0) - (b.seriesOrder || 0));

  const teachingHtml = data.teaching
    .map((t) => {
      const linkBadge = t.linkHref
        ? `<a class="repo-link" href="${escapeHtml(rel(basePath, t.linkHref))}">${escapeHtml(t.linkLabel)}${ICONS.arrowUpRight}</a>`
        : "";
      return `
      <li class="entry">
        <div class="entry-header">
          <div class="entry-title-group">
            <span class="entry-title">${escapeHtml(t.title)}</span>
            ${linkBadge}
          </div>
          <span class="entry-date">${escapeHtml(t.date)}</span>
        </div>
        <p class="entry-subtitle">${escapeHtml(t.subtitle)}</p>
      </li>`;
    })
    .join("");

  const awardsHtml = data.awards
    .map(
      (a) => `
      <li class="entry">
        <div class="entry-header">
          <div class="entry-title-group">
            <span class="entry-title">${escapeHtml(a.title)}</span>
          </div>
          <span class="entry-date">${escapeHtml(a.date)}</span>
        </div>
        <p class="entry-subtitle">${escapeHtml(a.subtitle)}</p>
      </li>`
    )
    .join("");

  const skillsHtml = data.skills
    .map((s) => `<dt>${escapeHtml(s.label)}</dt><dd>${renderInline(s.value)}</dd>`)
    .join("");

  const bodyHtml = `
    <section class="hero" aria-label="Introduction">
      <div class="hero-name-row">
        <h1>${escapeHtml(profile.name)}</h1>
        <span class="hero-native-name" lang="zh-Hans">${escapeHtml(profile.nativeName)}</span>
      </div>
      <p class="hero-affiliation">
        ${escapeHtml(profile.affiliationPrefix)}
        <a href="${escapeHtml(profile.institutionUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(profile.institution)}</a>
      </p>
      <p class="hero-bio">${escapeHtml(profile.bio)}</p>

      <div class="hero-links">
        <div class="link-pill-group">
          <a class="link-pill" href="mailto:${escapeHtml(profile.email)}">
            ${ICONS.mail}
            <span>${escapeHtml(profile.email)}</span>
          </a>
          <button
            type="button"
            class="copy-btn"
            data-copy="${escapeHtml(profile.email)}"
            aria-label="Copy email address"
            title="Copy email address"
          >
            ${ICONS.copy}
            <span data-copy-label>Copy</span>
          </button>
        </div>
        <a class="link-pill" href="${escapeHtml(rel(basePath, "vault/#pgp"))}" title="Encrypt arbitrary text or files with my PGP public key">
          ${ICONS.key}
          <span>PGP Encrypt</span>
        </a>
        <a class="link-pill" href="${escapeHtml(profile.githubUrl)}" target="_blank" rel="noopener noreferrer">
          ${ICONS.github}
          <span>${escapeHtml(profile.githubLabel)}</span>
        </a>
        <a class="link-pill link-pill-accent" href="${escapeHtml(rel(basePath, profile.cvPath))}" target="_blank" rel="noopener noreferrer">
          ${ICONS.fileText}
          <span>CV (PDF)</span>
        </a>
        <span class="link-pill" aria-label="Location">
          ${ICONS.mapPin}
          <span>${escapeHtml(profile.location)}</span>
        </span>
      </div>

      <div class="interests-block">
        <p class="interests-label">Research Interests</p>
        <ul class="interest-list">
          ${profile.interests.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
      </div>
    </section>

    <section id="news" class="section">
      <div class="section-head">
        <h2 class="section-title">News</h2>
      </div>
      <ol class="news-list">${newsHtml}</ol>
    </section>

    <section id="education" class="section">
      <div class="section-head">
        <h2 class="section-title">Education</h2>
      </div>
      <ol class="entry-list compact">${eduHtml}</ol>
    </section>

    <section id="research" class="section">
      <div class="section-head">
        <h2 class="section-title">Selected Research</h2>
        <a class="section-more" href="${escapeHtml(rel(basePath, "projects/#research"))}">All ${data.research.length} research projects &rarr;</a>
      </div>
      <ol class="entry-list">${featuredResearch.map((r) => renderEntryCard(r)).join("")}</ol>
    </section>

    <section id="projects" class="section">
      <div class="section-head">
        <h2 class="section-title">Selected Systems &amp; Hardware Projects</h2>
        <a class="section-more" href="${escapeHtml(rel(basePath, "projects/#projects"))}">All ${data.projects.length} projects &rarr;</a>
      </div>
      <ol class="entry-list">${featuredProjects.map((p) => renderEntryCard(p)).join("")}</ol>
    </section>

    <section id="writing" class="section">
      <div class="section-head">
        <h2 class="section-title">Writing &amp; Lecture Notes</h2>
        <a class="section-more" href="${escapeHtml(rel(basePath, "blog/"))}">All posts &amp; notes &rarr;</a>
      </div>
      <div class="writing-preview-grid">
        <div class="preview-card">
          <div class="preview-card-meta">
            <span class="mini-badge">Lecture Series</span>
            <span class="entry-date">Summer 2026</span>
          </div>
          <h3 class="preview-card-title">
            <a href="${escapeHtml(rel(basePath, "blog/#lecture-notes"))}">PPCA RISC-V CPU Simulator Notes (01–04)</a>
          </h3>
          <p class="preview-card-desc">Four Chinese lecture notes covering digital hardware, single-cycle RV32I datapaths, five-stage pipelining &amp; hazards, and Tomasulo's out-of-order algorithm—with slides.</p>
          <ul class="mini-note-links">
            ${lectureNotes
              .map(
                (n) =>
                  `<li><a href="${escapeHtml(rel(basePath, `blog/${n.slug}/`))}">${String(n.seriesOrder).padStart(2, "0")}. ${escapeHtml(n.title.replace(/^PPCA RISC-V 讲义 \d+：/, ""))}</a></li>`
              )
              .join("")}
          </ul>
        </div>
        ${
          blogPosts[0]
            ? `
        <div class="preview-card">
          <div class="preview-card-meta">
            <span class="mini-badge">Latest Post</span>
            <span class="entry-date">${escapeHtml(formatDateLabel(blogPosts[0].date))}</span>
          </div>
          <h3 class="preview-card-title">
            <a href="${escapeHtml(rel(basePath, `blog/${blogPosts[0].slug}/`))}">${escapeHtml(blogPosts[0].title)}</a>
          </h3>
          <p class="preview-card-desc">${escapeHtml(blogPosts[0].summary)}</p>
          <div class="preview-card-footer">
            <a class="inline-more" href="${escapeHtml(rel(basePath, `blog/${blogPosts[0].slug}/`))}">Read article &rarr;</a>
          </div>
        </div>`
            : ""
        }
      </div>
    </section>

    <section id="teaching" class="section">
      <div class="section-head">
        <h2 class="section-title">Teaching</h2>
      </div>
      <ol class="entry-list compact">${teachingHtml}</ol>
    </section>

    <section id="awards" class="section">
      <div class="section-head">
        <h2 class="section-title">Honors &amp; Awards</h2>
      </div>
      <ol class="entry-list compact">${awardsHtml}</ol>
    </section>

    <section id="skills" class="section">
      <div class="section-head">
        <h2 class="section-title">Technical Skills</h2>
      </div>
      <dl class="skills-grid">${skillsHtml}</dl>
    </section>
  `;

  return renderLayout({
    site,
    profile,
    title: site.title,
    description: site.description,
    canonicalPath: "/",
    basePath,
    activeNav: "home",
    headExtra,
    bodyHtml,
  });
}

function buildProjectsPage(data) {
  const { site, profile } = data;
  const basePath = "..";
  const filters = [
    { id: "all", label: "All" },
    { id: "security", label: "Security & TEE" },
    { id: "compilers", label: "Compilers" },
    { id: "architecture", label: "Architecture" },
    { id: "systems", label: "Systems & Storage" },
    { id: "ml", label: "ML & Embodied AI" },
  ];

  const allItems = [...data.research, ...data.projects];
  const filterBtns = filters
    .map((f) => {
      const count = f.id === "all" ? allItems.length : allItems.filter((it) => (it.categories || []).includes(f.id)).length;
      const active = f.id === "all" ? " active" : "";
      return `<button type="button" class="filter-pill${active}" data-filter="${escapeHtml(f.id)}" aria-pressed="${f.id === "all" ? "true" : "false"}">${escapeHtml(f.label)} <span class="filter-count">${count}</span></button>`;
    })
    .join("");

  const bodyHtml = `
    <section class="page-intro">
      <h1>Research &amp; Projects</h1>
      <p class="page-lead">
        Complete archive of my research projects and systems, compiler, and hardware engineering work.
      </p>
      <div class="filter-bar" data-filter-group="projects" role="group" aria-label="Filter by topic">
        ${filterBtns}
      </div>
    </section>

    <section id="research" class="section" data-filter-section>
      <div class="section-head">
        <h2 class="section-title">Research Experience</h2>
        <span class="section-count" data-section-count>${data.research.length} entries</span>
      </div>
      <ol class="entry-list">
        ${data.research.map((r) => renderEntryCard(r, { showCategories: true })).join("")}
      </ol>
    </section>

    <section id="projects" class="section" data-filter-section>
      <div class="section-head">
        <h2 class="section-title">Systems &amp; Hardware Projects</h2>
        <span class="section-count" data-section-count>${data.projects.length} entries</span>
      </div>
      <ol class="entry-list">
        ${data.projects.map((p) => renderEntryCard(p, { showCategories: true })).join("")}
      </ol>
    </section>
  `;

  return renderLayout({
    site,
    profile,
    title: `Research & Projects — ${site.shortTitle}`,
    description: `Research experience and systems, compiler, and RISC-V architecture projects by ${profile.name}.`,
    canonicalPath: "/projects/",
    basePath,
    activeNav: "projects",
    bodyHtml,
  });
}

function buildBlogIndexPage(data, posts) {
  const { site, profile } = data;
  const basePath = "..";

  const blogPosts = posts
    .filter((p) => p.category === "blog")
    .sort((a, b) => b.date.localeCompare(a.date));
  const lectureNotes = posts
    .filter((p) => p.category === "notes")
    .sort((a, b) => (a.seriesOrder || 0) - (b.seriesOrder || 0));

  const renderPostItem = (p) => `
    <li class="post-item" data-categories="${escapeHtml(p.category)}">
      <div class="post-item-head">
        <div class="entry-title-group">
          <h3 class="post-item-title">
            <a href="${escapeHtml(rel(basePath, `blog/${p.slug}/`))}">${escapeHtml(p.title)}</a>
          </h3>
          ${
            p.pdf
              ? `<a class="repo-link" href="${escapeHtml(rel(basePath, p.pdf))}" target="_blank" rel="noopener noreferrer">Slides PDF${ICONS.arrowUpRight}</a>`
              : ""
          }
        </div>
        <span class="entry-date">${escapeHtml(formatDateLabel(p.date))}</span>
      </div>
      <p class="post-item-summary">${escapeHtml(p.summary)}</p>
      <div class="post-item-meta">
        <span>${p.readingMinutes} min read</span>
        ${p.tags.length ? `<ul class="tag-row inline-tags">${p.tags.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>` : ""}
      </div>
    </li>`;

  const bodyHtml = `
    <section class="page-intro">
      <div class="page-intro-row">
        <h1>Blog &amp; Notes</h1>
        <a class="link-pill rss-pill" href="${escapeHtml(rel(basePath, "feed.xml"))}">
          ${ICONS.rss}
          <span>Atom Feed</span>
        </a>
      </div>
      <p class="page-lead">
        Technical notes on computer systems, hardware security, compilers, and teaching materials from SJTU ACM Honors Class. Some additional posts are encrypted inside the <a href="${escapeHtml(rel(basePath, "vault/"))}">Flag Vault</a>.
      </p>
      <div class="filter-bar" data-filter-group="blog" role="group" aria-label="Filter posts">
        <button type="button" class="filter-pill active" data-filter="all" aria-pressed="true">All <span class="filter-count" data-blog-all-count>${posts.length}</span></button>
        <button type="button" class="filter-pill" data-filter="blog" aria-pressed="false">Blog <span class="filter-count">${blogPosts.length}</span></button>
        <button type="button" class="filter-pill" data-filter="notes" aria-pressed="false">Lecture Notes <span class="filter-count">${lectureNotes.length}</span></button>
        <button type="button" class="filter-pill filter-pill-unlocked" data-filter="unlocked" data-unlocked-filter-pill aria-pressed="false" hidden>Unlocked <span class="filter-count" data-unlocked-filter-count>0</span></button>
      </div>
    </section>

    <section id="unlocked-posts" class="section" data-filter-section data-unlocked-blog-section hidden>
      <div class="section-head">
        <h2 class="section-title">Unlocked Posts · From Flag Vault</h2>
        <span class="section-count" data-section-count>0 posts</span>
      </div>
      <p class="section-lead">
        Decrypted locally in your browser from the <a href="${escapeHtml(rel(basePath, "vault/"))}">Flag Vault</a>.
      </p>
      <ol class="post-list" data-unlocked-blog-list></ol>
    </section>

    <section id="posts" class="section" data-filter-section>
      <div class="section-head">
        <h2 class="section-title">Blog Posts</h2>
        <span class="section-count" data-section-count>${blogPosts.length} ${blogPosts.length === 1 ? "post" : "posts"}</span>
      </div>
      <ol class="post-list">
        ${blogPosts.map(renderPostItem).join("")}
      </ol>
    </section>

    <section id="lecture-notes" class="section" data-filter-section>
      <div class="section-head">
        <h2 class="section-title">Lecture Notes · PPCA RISC-V CPU Simulator</h2>
        <span class="section-count" data-section-count>${lectureNotes.length} lectures</span>
      </div>
      <p class="section-lead">
        Written as Teaching Assistant for SJTU ACM Honors Class PPCA (Summer 2026). Each lecture is readable directly in the browser and includes downloadable Beamer PDF slides.
      </p>
      <ol class="post-list">
        ${lectureNotes.map(renderPostItem).join("")}
      </ol>
    </section>
  `;

  return renderLayout({
    site,
    profile,
    title: `Blog & Notes — ${site.shortTitle}`,
    description: `Technical blog posts and PPCA RISC-V lecture notes by ${profile.name}.`,
    canonicalPath: "/blog/",
    basePath,
    activeNav: "blog",
    bodyHtml,
  });
}

function buildUnlockedPostReaderPage(data) {
  const { site, profile } = data;
  const basePath = "../..";

  const bodyHtml = `
    <div data-unlocked-reader-root>
      <div class="vault-card" data-unlocked-reader-locked>
        <div class="vault-card-head">
          <div class="vault-slot-meta">
            <span class="vault-slot-hex">LOCKED</span>
            <h1 class="vault-slot-label">Encrypted Post</h1>
          </div>
          <span class="vault-state-badge">AES-256-GCM</span>
        </div>
        <p class="vault-prompt-text">
          This article lives inside the encrypted Flag Vault and has not been unlocked in this browser yet.
        </p>
        <div class="vault-secret-actions">
          <a class="btn-primary btn-sm" href="${escapeHtml(rel(basePath, "vault/"))}">Go to Flag Vault &rarr;</a>
          <a class="btn-ghost btn-sm" href="${escapeHtml(rel(basePath, "blog/"))}">&larr; Back to Blog &amp; Notes</a>
        </div>
      </div>

      <div class="article-shell has-toc" data-unlocked-reader-article hidden>
        <article class="article-main" data-reader-article-el>
          <div class="article-back">
            <a href="${escapeHtml(rel(basePath, "blog/"))}">&larr; Back to Blog &amp; Notes</a>
          </div>
          <header class="article-header">
            <div class="article-meta-row">
              <span class="mini-badge mini-badge-success">Unlocked · Vault</span>
              <time data-reader-date></time>
              <span>&middot;</span>
              <span data-reader-reading></span>
            </div>
            <h1 data-reader-title></h1>
            <p class="article-summary" data-reader-summary></p>
            <div class="article-actions">
              <ul class="tag-row inline-tags" data-reader-tags></ul>
            </div>
          </header>

          <details class="toc-mobile" data-reader-toc-mobile hidden>
            <summary data-reader-toc-summary>On this page</summary>
            <ul class="toc-list" data-reader-toc-mobile-list></ul>
          </details>

          <div class="prose" data-reader-prose></div>
        </article>

        <aside class="article-toc" aria-label="Table of contents" data-reader-toc-aside hidden>
          <p class="toc-title">On this page</p>
          <ul class="toc-list" data-reader-toc-desktop-list></ul>
        </aside>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    profile,
    title: `Unlocked Post — ${site.shortTitle}`,
    description: `Client-side decrypted post from the Flag Vault of ${profile.name}.`,
    canonicalPath: "/blog/unlocked/",
    basePath,
    activeNav: "blog",
    mainClass: "container container-wide",
    bodyHtml,
  });
}

function buildPostPage(data, post, seriesSiblings) {
  const { site, profile } = data;
  const basePath = "../..";

  const tocItemsHtml = post.toc
    .map(
      (item) =>
        `<li class="toc-level-${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
    )
    .join("");

  const hasToc = post.toc.length >= 2;

  let seriesNavHtml = "";
  if (post.series && seriesSiblings.length > 1) {
    const idx = seriesSiblings.findIndex((s) => s.slug === post.slug);
    const prev = idx > 0 ? seriesSiblings[idx - 1] : null;
    const next = idx >= 0 && idx < seriesSiblings.length - 1 ? seriesSiblings[idx + 1] : null;
    seriesNavHtml = `
      <nav class="series-nav" aria-label="Lecture series navigation">
        <div class="series-nav-slot">
          ${
            prev
              ? `<a class="series-nav-link" href="${escapeHtml(rel(basePath, `blog/${prev.slug}/`))}">
                  <span class="series-nav-dir">&larr; Previous</span>
                  <span class="series-nav-title">${escapeHtml(prev.title)}</span>
                </a>`
              : ""
          }
        </div>
        <div class="series-nav-slot series-nav-right">
          ${
            next
              ? `<a class="series-nav-link" href="${escapeHtml(rel(basePath, `blog/${next.slug}/`))}">
                  <span class="series-nav-dir">Next &rarr;</span>
                  <span class="series-nav-title">${escapeHtml(next.title)}</span>
                </a>`
              : ""
          }
        </div>
      </nav>`;
  }

  const bodyHtml = `
    <div class="article-shell${hasToc ? " has-toc" : ""}">
      <article class="article-main" lang="${escapeHtml(post.lang || "en")}">
        <div class="article-back">
          <a href="${escapeHtml(rel(basePath, "blog/"))}">&larr; Back to Blog &amp; Notes</a>
        </div>

        <header class="article-header">
          <div class="article-meta-row">
            <span class="mini-badge">${post.category === "notes" ? "Lecture Notes" : "Blog"}</span>
            <time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDateLabel(post.date))}</time>
            <span>&middot;</span>
            <span>${post.readingMinutes} min read</span>
          </div>
          <h1>${escapeHtml(post.title)}</h1>
          ${post.summary ? `<p class="article-summary">${escapeHtml(post.summary)}</p>` : ""}
          <div class="article-actions">
            ${
              post.pdf
                ? `<a class="link-pill link-pill-accent" href="${escapeHtml(rel(basePath, post.pdf))}" target="_blank" rel="noopener noreferrer">${ICONS.download}<span>Download Slides (PDF)</span></a>`
                : ""
            }
            ${
              post.tags.length
                ? `<ul class="tag-row inline-tags">${post.tags.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>`
                : ""
            }
          </div>
        </header>

        ${
          hasToc
            ? `<details class="toc-mobile">
                <summary>On this page (${post.toc.length} sections)</summary>
                <ul class="toc-list">${tocItemsHtml}</ul>
              </details>`
            : ""
        }

        <div class="prose">
          ${post.html}
        </div>

        ${seriesNavHtml}
      </article>

      ${
        hasToc
          ? `<aside class="article-toc" aria-label="Table of contents">
              <p class="toc-title">On this page</p>
              <ul class="toc-list">${tocItemsHtml}</ul>
            </aside>`
          : ""
      }
    </div>
  `;

  return renderLayout({
    site,
    profile,
    title: `${post.title} — ${site.shortTitle}`,
    description: post.summary || site.description,
    canonicalPath: `/blog/${post.slug}/`,
    basePath,
    activeNav: "blog",
    lang: post.lang || "en",
    mainClass: hasToc ? "container container-wide" : "container",
    bodyHtml,
  });
}

function renderPgpSection(data, pgpData, basePath) {
  if (!pgpData) return "";
  const { site, profile } = data;
  const keyPublicUrl = `${site.url}/${pgpData.publicPath}`;
  const cliSnippet = [
    `# 1. Fetch & import public key`,
    `curl -sL ${keyPublicUrl} | gpg --import`,
    ``,
    `# 2. Verify fingerprint`,
    `gpg --fingerprint ${pgpData.fingerprint}`,
    ``,
    `# 3. Encrypt a text message (ASCII armor) or any file`,
    `gpg --encrypt --armor -r ${pgpData.fingerprint} message.txt`,
    `gpg --encrypt -r ${pgpData.fingerprint} attachment.pdf`,
  ].join("\n");

  return `
    <section id="pgp" class="section">
      <div class="section-head">
        <h2 class="section-title">Public-Key Encryption</h2>
        <span class="section-count">OpenPGP &middot; ${escapeHtml(pgpData.algorithm)} &middot; Client-side</span>
      </div>
      <p class="section-lead">
        Encrypt arbitrary text or files locally in your browser using my PGP public key, then copy the ciphertext, download the encrypted file, or send it directly to <a href="mailto:${escapeHtml(profile.email)}">${escapeHtml(profile.email)}</a>. Nothing is uploaded—encryption runs strictly on your device.
      </p>

      <article class="vault-card pgp-card" data-pgp-tool>
        <div class="vault-card-head">
          <div class="vault-slot-meta">
            <span class="vault-slot-hex">PGP</span>
            <h3 class="vault-slot-label">Encrypt for ${escapeHtml(profile.name)}</h3>
            <span class="vault-cat-label">${escapeHtml(pgpData.algorithm)} &middot; Subkey ${escapeHtml(pgpData.encryptionSubkeyId)}</span>
          </div>
          <span class="vault-state-badge" data-pgp-key-badge>LOADING KEY…</span>
        </div>

        <div class="pgp-key-strip">
          <div class="pgp-key-meta">
            <div class="pgp-fp-row">
              <span class="pgp-meta-label">Fingerprint</span>
              <code class="pgp-fp-value">${escapeHtml(pgpData.formattedFingerprint)}</code>
            </div>
            <p class="pgp-key-submeta">
              Key ID <code>${escapeHtml(pgpData.keyId)}</code>
              <span aria-hidden="true">&middot;</span>
              UID <span>${escapeHtml(pgpData.uid)}</span>
              <span aria-hidden="true">&middot;</span>
              Expires <code>${escapeHtml(pgpData.expires)}</code>
            </p>
          </div>
          <div class="pgp-key-actions">
            <button
              type="button"
              class="btn-ghost btn-sm pgp-inline-btn"
              data-copy="${escapeHtml(pgpData.fingerprint)}"
              title="Copy 40-character PGP fingerprint"
            >
              ${ICONS.copy}
              <span data-copy-label>Copy Fingerprint</span>
            </button>
            <a
              class="btn-ghost btn-sm pgp-inline-btn"
              href="${escapeHtml(rel(basePath, pgpData.publicPath))}"
              download="yuetian-wang-pgp.asc"
              title="Download ASCII-armored PGP public key"
            >
              ${ICONS.download}
              <span>pgp.asc</span>
            </a>
          </div>
        </div>

        <div class="pgp-tabs" role="tablist" aria-label="Encryption input mode">
          <button
            type="button"
            class="filter-pill active"
            role="tab"
            id="pgp-tab-text"
            aria-selected="true"
            aria-controls="pgp-panel-text"
            data-pgp-tab="text"
          >
            Encrypt Text
          </button>
          <button
            type="button"
            class="filter-pill"
            role="tab"
            id="pgp-tab-file"
            aria-selected="false"
            aria-controls="pgp-panel-file"
            data-pgp-tab="file"
          >
            Encrypt File
          </button>
        </div>

        <div id="pgp-panel-text" class="pgp-panel" role="tabpanel" aria-labelledby="pgp-tab-text" data-pgp-panel="text">
          <div class="pgp-field-head">
            <label class="pgp-field-label" for="pgp-plaintext">Plaintext message</label>
            <span class="pgp-byte-counter" data-pgp-text-counter>0 bytes</span>
          </div>
          <textarea
            id="pgp-plaintext"
            class="pgp-textarea"
            rows="6"
            placeholder="Paste or type any message, note, credentials, or arbitrary text to encrypt…"
            spellcheck="false"
            data-pgp-text-input
          ></textarea>
          <div class="pgp-action-row">
            <button type="button" class="btn-primary" data-pgp-encrypt-text>
              ${ICONS.lock}
              <span>Encrypt Message</span>
            </button>
            <button type="button" class="btn-ghost btn-sm" data-pgp-clear-text>Clear</button>
            <span class="pgp-shortcut-hint">Shortcut: <kbd>Ctrl</kbd> / <kbd>&#8984;</kbd> + <kbd>Enter</kbd></span>
          </div>
        </div>

        <div id="pgp-panel-file" class="pgp-panel" role="tabpanel" aria-labelledby="pgp-tab-file" data-pgp-panel="file" hidden>
          <div class="pgp-dropzone" data-pgp-dropzone tabindex="0" role="button" aria-label="Choose or drop a file to encrypt">
            <input type="file" id="pgp-file-input" class="sr-only" data-pgp-file-input />
            <div class="pgp-dropzone-icon">${ICONS.upload}</div>
            <p class="pgp-dropzone-title">Drop any file here, or <span class="pgp-dropzone-browse">click to browse</span></p>
            <p class="pgp-dropzone-sub">Any binary or text file (PDF, ZIP, image, document) &middot; encrypted locally in memory (recommended &le; 50 MB)</p>
          </div>

          <div class="pgp-selected-file" data-pgp-file-info hidden>
            <div class="pgp-selected-file-meta">
              <span class="discovery-kind">Selected</span>
              <span class="pgp-selected-file-name" data-pgp-file-name></span>
              <span class="pgp-selected-file-size" data-pgp-file-size></span>
            </div>
            <button type="button" class="btn-ghost btn-sm" data-pgp-remove-file>Remove</button>
          </div>

          <div class="pgp-format-row" role="radiogroup" aria-label="Encrypted file format">
            <span class="pgp-meta-label">Output format</span>
            <label class="pgp-radio-pill">
              <input type="radio" name="pgp-file-format" value="binary" checked data-pgp-file-format />
              <span>Binary <code>.pgp</code> (compact)</span>
            </label>
            <label class="pgp-radio-pill">
              <input type="radio" name="pgp-file-format" value="armored" data-pgp-file-format />
              <span>ASCII Armor <code>.asc</code> (text-safe)</span>
            </label>
          </div>

          <div class="pgp-action-row">
            <button type="button" class="btn-primary" data-pgp-encrypt-file disabled>
              ${ICONS.lock}
              <span>Encrypt File</span>
            </button>
            <button type="button" class="btn-ghost btn-sm" data-pgp-clear-file hidden>Clear</button>
          </div>
        </div>

        <p class="vault-status pgp-status" data-pgp-status role="status" aria-live="polite"></p>

        <div class="pgp-output" data-pgp-output hidden>
          <div class="pgp-output-head">
            <div class="pgp-output-meta">
              <span class="mini-badge mini-badge-success" data-pgp-output-badge>ENCRYPTED</span>
              <code class="pgp-output-filename" data-pgp-output-filename></code>
              <span class="pgp-output-stats" data-pgp-output-stats></span>
            </div>
            <button type="button" class="btn-ghost btn-sm" data-pgp-reset-output>Reset</button>
          </div>

          <textarea
            class="pgp-textarea pgp-output-textarea"
            rows="9"
            readonly
            aria-label="Encrypted PGP output"
            data-pgp-output-text
            hidden
          ></textarea>

          <div class="pgp-binary-box" data-pgp-output-binary hidden>
            <p class="pgp-binary-title" data-pgp-binary-summary></p>
            <p class="pgp-binary-sub">Decryptable locally by the recipient with <code>gpg -d &lt;file&gt;</code>. Original filename is sealed inside the encrypted OpenPGP literal packet.</p>
          </div>

          <div class="pgp-output-actions">
            <button type="button" class="btn-primary btn-sm" data-pgp-copy-output hidden>
              ${ICONS.copy}
              <span data-pgp-copy-label>Copy Ciphertext</span>
            </button>
            <button type="button" class="btn-primary btn-sm" data-pgp-download-output>
              ${ICONS.download}
              <span data-pgp-download-label>Download</span>
            </button>
            <a class="btn-ghost btn-sm" href="mailto:${escapeHtml(profile.email)}" data-pgp-mailto>
              ${ICONS.mail}
              <span>Send via Email</span>
            </a>
          </div>
          <p class="pgp-mailto-note" data-pgp-mailto-note hidden></p>
        </div>

        <details class="vault-hint pgp-cli-details">
          <summary>Prefer zero web trust? Verify &amp; encrypt locally with GnuPG CLI</summary>
          <div class="pgp-cli-body">
            <div class="pgp-cli-block-head">
              <span class="pgp-meta-label">Local GnuPG commands</span>
              <button type="button" class="btn-ghost btn-sm pgp-inline-btn" data-copy="${escapeHtml(cliSnippet)}">
                ${ICONS.copy}
                <span data-copy-label>Copy CLI</span>
              </button>
            </div>
            <pre class="code-block pgp-code-block"><code>${escapeHtml(cliSnippet)}</code></pre>

            <div class="pgp-cli-block-head">
              <span class="pgp-meta-label">ASCII-armored public key</span>
              <button type="button" class="btn-ghost btn-sm pgp-inline-btn" data-copy="${escapeHtml(pgpData.armoredPublicKey)}">
                ${ICONS.copy}
                <span data-copy-label>Copy Public Key</span>
              </button>
            </div>
            <pre class="code-block pgp-code-block pgp-armor-preview"><code>${escapeHtml(pgpData.armoredPublicKey.trim())}</code></pre>
          </div>
        </details>
      </article>
    </section>`;
}

function buildVaultPage(data, vaultData, pgpData) {
  const { site, profile } = data;
  const basePath = "..";
  const challenges = vaultData.challenges || [];
  const entries = vaultData.entries || [];

  const cardsHtml = challenges
    .map((ch) => {
      const chEntries = entries.filter((e) => e.challengeId === ch.id && !e.hidden);
      const sampleCipher = chEntries[0]?.payload?.ciphertext
        ? chEntries[0].payload.ciphertext.slice(0, 24) + "…"
        : "";
      const codeHtml = ch.challengeCode
        ? `<pre class="code-block vault-challenge-code"><code>${escapeHtml(ch.challengeCode)}</code></pre>`
        : "";
      const hintHtml = ch.hint
        ? `<details class="vault-hint"><summary>Need a hint?</summary><p>${escapeHtml(ch.hint)}</p></details>`
        : "";

      const inlineFormHtml = ch.multiAnswer
        ? `
          <form class="vault-form vault-inline-form" data-vault-form data-challenge-id="${escapeHtml(ch.id)}" autocomplete="off">
            <label class="sr-only" for="vault-input-${escapeHtml(ch.id)}">Answer for ${escapeHtml(ch.title)}</label>
            <div class="vault-input-wrap">
              <span class="vault-prompt" aria-hidden="true">whoami&gt;</span>
              <input
                id="vault-input-${escapeHtml(ch.id)}"
                class="vault-input"
                type="text"
                name="flag"
                placeholder="${escapeHtml(ch.placeholder || "Enter an answer…")}"
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
                required
              />
            </div>
            <button type="submit" class="btn-primary vault-submit">Try</button>
          </form>
          <p class="vault-status vault-inline-status" data-challenge-status="${escapeHtml(ch.id)}" role="status" aria-live="polite"></p>
          <div class="vault-discoveries" data-challenge-discoveries="${escapeHtml(ch.id)}"></div>
        `
        : "";

      return `
      <article class="vault-card${ch.multiAnswer ? " vault-card-featured" : ""}" data-vault-challenge="${escapeHtml(ch.id)}" data-multi="${ch.multiAnswer ? "true" : "false"}">
        <div class="vault-card-head">
          <div class="vault-slot-meta">
            <span class="vault-slot-hex">${escapeHtml(ch.slot)}</span>
            <h3 class="vault-slot-label">${escapeHtml(ch.title)}</h3>
            <span class="vault-cat-label">${escapeHtml(ch.category)}</span>
          </div>
          <span class="vault-state-badge" data-challenge-badge="${escapeHtml(ch.id)}">${
            ch.multiAnswer ? "0 discovered" : `${escapeHtml(ch.difficulty)} · LOCKED`
          }</span>
        </div>

        <div class="vault-locked-view" data-challenge-locked="${escapeHtml(ch.id)}">
          <p class="vault-prompt-text">${escapeHtml(ch.prompt)}</p>
          ${codeHtml}
          ${inlineFormHtml}
          ${
            !ch.multiAnswer && sampleCipher
              ? `<div class="vault-cipher-meta"><span>ciphertext:</span><code>${escapeHtml(sampleCipher)}</code></div>`
              : ""
          }
          ${hintHtml}
        </div>

        ${!ch.multiAnswer ? `<div class="vault-unlocked-view" data-challenge-unlocked="${escapeHtml(ch.id)}" hidden></div>` : ""}
      </article>`;
    })
    .join("");

  const hasMultipleChallenges = challenges.length > 1;
  const bodyHtml = `
    <section class="page-intro">
      <div class="page-intro-row">
        <h1>Flag Vault</h1>
        <div class="vault-intro-actions">
          <a class="btn-ghost btn-sm pgp-jump-link" href="#pgp">${ICONS.key}<span>PGP Encrypt &darr;</span></a>
          <span class="attestation-pill" data-attestation-pill>0 UNLOCKED</span>
          <button type="button" class="btn-ghost btn-sm" data-vault-reset hidden>Lock all</button>
        </div>
      </div>
      <p class="page-lead">
        ${
          hasMultipleChallenges
            ? `An interactive enclave built into this static site. Try <strong>Who am I?</strong> and the puzzles below—or jump straight to <a href="#pgp">Public-Key Encryption</a> to encrypt arbitrary text or files with my PGP key.`
            : `An interactive enclave built into this static site. Try <strong>Who am I?</strong> to unlock hidden posts, friend links, or replies—or jump to <a href="#pgp">Public-Key Encryption</a> to encrypt arbitrary text or files with my PGP key.`
        }
      </p>
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">${hasMultipleChallenges ? "Challenges" : "Challenge"}</h2>
        <span class="section-count">${challenges.length} ${challenges.length === 1 ? "slot" : "slots"}</span>
      </div>
      <div class="vault-grid">
        ${cardsHtml}
      </div>
    </section>

    <section class="section vault-hidden-section" data-vault-hidden-section hidden>
      <div class="section-head">
        <h2 class="section-title">Private Decrypted Slots</h2>
        <span class="section-count">Hidden keys</span>
      </div>
      <div class="vault-grid" data-vault-hidden-grid></div>
    </section>

    ${renderPgpSection(data, pgpData, basePath)}

    <section class="section vault-note-section">
      <div class="vault-footnote">
        <p><strong>Have a private key?</strong> Hidden Flag Vault answers never show a placeholder card—enter them in the prompt above and matching replies, blog posts, or links will decrypt automatically.</p>
        <p class="vault-footnote-sub">Crypto details: Flag Vault derives a 256-bit secret via <code>PBKDF2-HMAC-SHA256</code> (100,000 iterations), unwraps a per-entry DEK, and decrypts via <code>AES-256-GCM</code> in Web Crypto. Public-Key Encryption uses self-hosted <code>OpenPGP.js v6.3.3</code> (<code>RSA-4096</code> + <code>AES-256</code>) with zero third-party CDNs or network transmission.</p>
      </div>
    </section>
  `;

  return renderLayout({
    site,
    profile,
    title: `Flag Vault & PGP — ${site.shortTitle}`,
    description: hasMultipleChallenges
      ? `Interactive client-side AES-256-GCM Flag Vault, PGP public-key encryptor, and systems puzzles by ${profile.name}.`
      : `Interactive client-side AES-256-GCM Flag Vault and PGP public-key encryptor by ${profile.name}.`,
    canonicalPath: "/vault/",
    basePath,
    activeNav: "vault",
    bodyHtml,
    includeVaultScript: true,
    includePgpScripts: Boolean(pgpData),
    includeModal: true,
  });
}

function buildAtomFeed(data, posts) {
  const { site, profile } = data;
  const sorted = [...posts].sort((a, b) => b.date.localeCompare(a.date));
  const updated = sorted[0]?.date ? `${sorted[0].date}T00:00:00Z` : new Date().toISOString();

  const entries = sorted
    .map((p) => {
      const url = `${site.url}/blog/${p.slug}/`;
      return `  <entry>
    <title>${escapeHtml(p.title)}</title>
    <link href="${escapeHtml(url)}" />
    <id>${escapeHtml(url)}</id>
    <updated>${escapeHtml(p.date)}T00:00:00Z</updated>
    <summary>${escapeHtml(p.summary)}</summary>
  </entry>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeHtml(profile.name)} — Blog &amp; Notes</title>
  <subtitle>${escapeHtml(site.description)}</subtitle>
  <link href="${escapeHtml(site.url)}/feed.xml" rel="self" />
  <link href="${escapeHtml(site.url)}/" />
  <id>${escapeHtml(site.url)}/</id>
  <updated>${escapeHtml(updated)}</updated>
  <author>
    <name>${escapeHtml(profile.name)}</name>
    <email>${escapeHtml(profile.email)}</email>
  </author>
${entries}
</feed>
`;
}

function loadPosts() {
  const postsDir = path.join(ROOT, "content", "posts");
  if (!fs.existsSync(postsDir)) return [];
  const files = fs
    .readdirSync(postsDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  return files.map((file) => {
    const raw = fs.readFileSync(path.join(postsDir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const { html, toc } = renderMarkdown(body);
    const slug = data.slug || file.replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/\.md$/, "");
    return {
      slug,
      title: data.title || slug,
      date: data.date || "2026-01-01",
      category: data.category || "blog",
      lang: data.lang || "en",
      series: data.series || null,
      seriesOrder: Number.isFinite(data.seriesOrder) ? data.seriesOrder : null,
      pdf: data.pdf || null,
      summary: data.summary || "",
      tags: Array.isArray(data.tags) ? data.tags : [],
      readingMinutes: estimateReadingMinutes(body),
      html,
      toc,
    };
  });
}

function main() {
  // Auto-sync local plaintext vault manifest if present (gitignored)
  if (fs.existsSync(VAULT_LOCAL_FILE)) {
    syncFromLocalManifest(VAULT_LOCAL_FILE);
  }

  const siteData = JSON.parse(fs.readFileSync(path.join(ROOT, "content", "site.json"), "utf8"));
  const posts = loadPosts();
  const vaultData = loadSealedVault();
  const pgpData = loadPgpData(siteData);

  // Emit browser-safe public vault payload script (ciphertext only)
  const vaultJs = `// Auto-generated from content/vault-sealed.json (ciphertext only — no plaintext answers, URLs, or secret posts).\nwindow.__VAULT_DATA__ = ${JSON.stringify(vaultData, null, 2)};\n`;
  writeOut("assets/vault-data.js", vaultJs);

  // Emit public PGP key at site root (/pgp.asc) and browser config script
  if (pgpData) {
    writeOut(pgpData.publicPath, pgpData.armoredPublicKey);
    const pgpJs = `// Auto-generated from ${pgpData.keyFile} and content/site.json (public key only).\nwindow.__PGP_DATA__ = ${JSON.stringify(pgpData, null, 2)};\n`;
    writeOut("assets/pgp-data.js", pgpJs);
  }

  // Build top-level pages
  writeOut("index.html", buildHomePage(siteData, posts));
  writeOut("projects/index.html", buildProjectsPage(siteData));
  writeOut("blog/index.html", buildBlogIndexPage(siteData, posts));
  writeOut("blog/unlocked/index.html", buildUnlockedPostReaderPage(siteData));
  writeOut("vault/index.html", buildVaultPage(siteData, vaultData, pgpData));
  writeOut("feed.xml", buildAtomFeed(siteData, posts));

  // Build individual blog & lecture pages
  for (const post of posts) {
    const siblings = post.series
      ? posts
          .filter((p) => p.series === post.series)
          .sort((a, b) => (a.seriesOrder || 0) - (b.seriesOrder || 0))
      : [];
    writeOut(`blog/${post.slug}/index.html`, buildPostPage(siteData, post, siblings));
  }

  console.log(
    `Built site: index.html, projects/, blog/ (${posts.length} posts + unlocked reader), vault/ (${vaultData.challenges.length} challenges, ${vaultData.entries.length} encrypted answers${pgpData ? ", PGP encryptor" : ""}), ${pgpData ? `${pgpData.publicPath}, ` : ""}feed.xml`
  );
}

main();
