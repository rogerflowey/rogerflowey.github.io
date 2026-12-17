(function () {
  "use strict";

  var STORAGE_UNLOCKED_KEY = "rogerflowey_vault_unlocked_v2";
  var STORAGE_POSTS_KEY = "rogerflowey_vault_posts_v2";
  var STORAGE_THEME_KEY = "theme";
  var BASE = document.documentElement.getAttribute("data-base") || ".";

  function safeParseJson(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function loadUnlockedMap() {
    try {
      return safeParseJson(localStorage.getItem(STORAGE_UNLOCKED_KEY), {});
    } catch (e) {
      return {};
    }
  }

  function saveUnlockedMap(map) {
    try {
      localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function loadUnlockedPosts() {
    try {
      return safeParseJson(localStorage.getItem(STORAGE_POSTS_KEY), {});
    } catch (e) {
      return {};
    }
  }

  function saveUnlockedPosts(map) {
    try {
      localStorage.setItem(STORAGE_POSTS_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function escapeText(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateLabel(isoDate) {
    if (!isoDate) return "";
    var parts = String(isoDate).split("-");
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var mon = months[Number(parts[1]) - 1];
    if (!mon) return isoDate;
    return parts[2] ? mon + " " + Number(parts[2]) + ", " + parts[0] : mon + " " + parts[0];
  }

  function resolveBasePlaceholders(html) {
    return String(html || "").replace(/\{\{BASE\}\}/g, BASE);
  }

  function relUrl(path) {
    var clean = String(path || "").replace(/^\/+/, "");
    return BASE + "/" + clean;
  }

  function hasPhosphorUnlocked() {
    var map = loadUnlockedMap();
    return Object.keys(map).some(function (id) {
      return map[id] && map[id].payload && map[id].payload.themeUnlock === "phosphor";
    });
  }

  // ---- Theme Switcher (Light / Dark / unlockable Phosphor) ----
  function getEffectiveTheme() {
    var explicit = document.documentElement.getAttribute("data-theme");
    if (explicit) return explicit;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch (e) {}
    syncThemeButtons();
  }

  function syncThemeButtons() {
    var current = getEffectiveTheme();
    document.querySelectorAll("[data-activate-phosphor]").forEach(function (btn) {
      btn.textContent = current === "phosphor" ? "Exit Phosphor Theme" : "Activate Phosphor Enclave Theme";
    });
  }

  function bindPhosphorButtons(root) {
    root.querySelectorAll("[data-activate-phosphor]").forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        var next = getEffectiveTheme() === "phosphor" ? "dark" : "phosphor";
        applyTheme(next);
      });
    });
    syncThemeButtons();
  }

  var themeToggleBtn = document.getElementById("theme-toggle");
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", function () {
      var current = getEffectiveTheme();
      var phosphorReady = hasPhosphorUnlocked();
      var order = phosphorReady ? ["light", "dark", "phosphor"] : ["light", "dark"];
      var idx = order.indexOf(current);
      var next = order[(idx + 1) % order.length];
      applyTheme(next);
    });
  }

  // ---- Copy Buttons ----
  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var value = btn.getAttribute("data-copy");
      var label = btn.querySelector("[data-copy-label]");
      if (!value) return;
      var origLabel = btn.dataset.origLabel || (label ? label.textContent : "Copy");
      btn.dataset.origLabel = origLabel;

      function markCopied() {
        btn.classList.add("copied");
        if (label) label.textContent = "Copied";
        setTimeout(function () {
          btn.classList.remove("copied");
          if (label) label.textContent = origLabel;
        }, 1600);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(markCopied).catch(function () {});
      } else {
        var ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          markCopied();
        } catch (e) {}
        document.body.removeChild(ta);
      }
    });
  });

  // ---- Nav Vault Dot ----
  function updateNavDot(unlockedCount) {
    document.querySelectorAll("[data-vault-nav-dot]").forEach(function (dot) {
      if (unlockedCount >= 3) {
        dot.setAttribute("data-state", "complete");
      } else if (unlockedCount > 0) {
        dot.setAttribute("data-state", "partial");
      } else {
        dot.removeAttribute("data-state");
      }
    });
  }

  (function initNavDot() {
    var count = Object.keys(loadUnlockedMap()).length;
    if (count > 0) updateNavDot(count);
  })();

  // ---- Blog Index: Dynamically Inject Unlocked Vault Posts ----
  (function initUnlockedBlogIndex() {
    var section = document.querySelector("[data-unlocked-blog-section]");
    var listEl = document.querySelector("[data-unlocked-blog-list]");
    var filterPill = document.querySelector("[data-unlocked-filter-pill]");
    var filterCountEl = document.querySelector("[data-unlocked-filter-count]");
    var allCountEl = document.querySelector("[data-blog-all-count]");
    if (!section || !listEl) return;

    var postsMap = loadUnlockedPosts();
    var unlockedPosts = Object.keys(postsMap)
      .map(function (slug) {
        return postsMap[slug];
      })
      .filter(Boolean)
      .sort(function (a, b) {
        return String(b.date || "").localeCompare(String(a.date || ""));
      });

    if (unlockedPosts.length === 0) return;

    section.hidden = false;
    if (filterPill) filterPill.hidden = false;
    if (filterCountEl) filterCountEl.textContent = String(unlockedPosts.length);
    if (allCountEl) {
      var baseAll = Number(allCountEl.textContent) || 0;
      allCountEl.textContent = String(baseAll + unlockedPosts.length);
    }

    var countLabel = section.querySelector("[data-section-count]");
    if (countLabel) {
      countLabel.textContent =
        unlockedPosts.length + " " + (unlockedPosts.length === 1 ? "post" : "posts");
    }

    listEl.innerHTML = unlockedPosts
      .map(function (p) {
        var tagsHtml =
          Array.isArray(p.tags) && p.tags.length
            ? '<ul class="tag-row inline-tags">' +
              p.tags
                .map(function (t) {
                  return "<li>" + escapeText(t) + "</li>";
                })
                .join("") +
              "</ul>"
            : "";
        return (
          '<li class="post-item" data-categories="unlocked">' +
          '<div class="post-item-head">' +
          '<div class="entry-title-group">' +
          '<h3 class="post-item-title"><a href="' +
          escapeText(relUrl("blog/unlocked/#" + encodeURIComponent(p.slug))) +
          '">' +
          escapeText(p.title) +
          "</a></h3>" +
          '<span class="mini-badge mini-badge-success">Unlocked</span>' +
          "</div>" +
          '<span class="entry-date">' +
          escapeText(formatDateLabel(p.date)) +
          "</span>" +
          "</div>" +
          (p.summary ? '<p class="post-item-summary">' + escapeText(p.summary) + "</p>" : "") +
          '<div class="post-item-meta"><span>' +
          (p.readingMinutes || 1) +
          " min read</span>" +
          tagsHtml +
          "</div>" +
          "</li>"
        );
      })
      .join("");
  })();

  // ---- Filter Bars (Projects & Blog) ----
  document.querySelectorAll("[data-filter-group]").forEach(function (bar) {
    var buttons = Array.prototype.slice.call(bar.querySelectorAll("[data-filter]"));
    var sections = Array.prototype.slice.call(document.querySelectorAll("[data-filter-section]"));

    function applyFilter(filterId) {
      buttons.forEach(function (btn) {
        var active = btn.getAttribute("data-filter") === filterId;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });

      sections.forEach(function (sec) {
        var items = Array.prototype.slice.call(sec.querySelectorAll("[data-categories]"));
        var visibleCount = 0;
        items.forEach(function (item) {
          var cats = (item.getAttribute("data-categories") || "").split(",").map(function (s) {
            return s.trim();
          });
          var show = filterId === "all" || cats.indexOf(filterId) !== -1;
          item.hidden = !show;
          if (show) visibleCount += 1;
        });
        sec.hidden = visibleCount === 0;
        var countEl = sec.querySelector("[data-section-count]");
        if (countEl) {
          var unit = countEl.textContent.replace(/^\d+\s*/, "");
          countEl.textContent = visibleCount + " " + unit;
        }
      });
    }

    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyFilter(btn.getAttribute("data-filter") || "all");
      });
    });
  });

  // ---- Unlocked Secret Post Reader (/blog/unlocked/#<slug>) ----
  function initTocScrollSpy() {
    var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".article-toc .toc-list a"));
    if (tocLinks.length === 0 || !("IntersectionObserver" in window)) return;

    var headings = tocLinks
      .map(function (a) {
        return document.getElementById(a.getAttribute("href").slice(1));
      })
      .filter(Boolean);

    var activeId = null;
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) activeId = entry.target.id;
        });
        if (activeId) {
          tocLinks.forEach(function (a) {
            a.classList.toggle("active", a.getAttribute("href") === "#" + activeId);
          });
        }
      },
      { rootMargin: "-72px 0px -70% 0px", threshold: 0 }
    );
    headings.forEach(function (h) {
      observer.observe(h);
    });
  }

  (function initUnlockedReader() {
    var root = document.querySelector("[data-unlocked-reader-root]");
    if (!root) return;

    function renderReader() {
      var lockedBox = root.querySelector("[data-unlocked-reader-locked]");
      var articleBox = root.querySelector("[data-unlocked-reader-article]");
      var slug = decodeURIComponent((window.location.hash || "").replace(/^#/, ""));
      var postsMap = loadUnlockedPosts();
      var post = slug ? postsMap[slug] : null;

      if (!post) {
        if (lockedBox) lockedBox.hidden = false;
        if (articleBox) articleBox.hidden = true;
        return;
      }

      if (lockedBox) lockedBox.hidden = true;
      if (articleBox) articleBox.hidden = false;

      document.title = post.title + " — Yuetian Wang";
      var artEl = root.querySelector("[data-reader-article-el]");
      if (artEl && post.lang) artEl.setAttribute("lang", post.lang);
      var titleEl = root.querySelector("[data-reader-title]");
      if (titleEl) titleEl.textContent = post.title;
      var dateEl = root.querySelector("[data-reader-date]");
      if (dateEl) {
        dateEl.textContent = formatDateLabel(post.date);
        dateEl.setAttribute("datetime", post.date || "");
      }
      var readEl = root.querySelector("[data-reader-reading]");
      if (readEl) readEl.textContent = (post.readingMinutes || 1) + " min read";
      var sumEl = root.querySelector("[data-reader-summary]");
      if (sumEl) {
        sumEl.textContent = post.summary || "";
        sumEl.hidden = !post.summary;
      }
      var tagsEl = root.querySelector("[data-reader-tags]");
      if (tagsEl) {
        tagsEl.innerHTML = (post.tags || [])
          .map(function (t) {
            return "<li>" + escapeText(t) + "</li>";
          })
          .join("");
      }
      var proseEl = root.querySelector("[data-reader-prose]");
      if (proseEl) proseEl.innerHTML = resolveBasePlaceholders(post.html);

      var toc = Array.isArray(post.toc) ? post.toc : [];
      var hasToc = toc.length >= 2;
      var tocHtml = toc
        .map(function (item) {
          return (
            '<li class="toc-level-' +
            item.level +
            '"><a href="#' +
            escapeText(item.id) +
            '">' +
            escapeText(item.text) +
            "</a></li>"
          );
        })
        .join("");

      var tocMobile = root.querySelector("[data-reader-toc-mobile]");
      var tocAside = root.querySelector("[data-reader-toc-aside]");
      if (hasToc) {
        articleBox.classList.add("has-toc");
        if (tocMobile) {
          tocMobile.hidden = false;
          var summary = root.querySelector("[data-reader-toc-summary]");
          if (summary) summary.textContent = "On this page (" + toc.length + " sections)";
          var mList = root.querySelector("[data-reader-toc-mobile-list]");
          if (mList) mList.innerHTML = tocHtml;
        }
        if (tocAside) {
          tocAside.hidden = false;
          var dList = root.querySelector("[data-reader-toc-desktop-list]");
          if (dList) dList.innerHTML = tocHtml;
        }
        initTocScrollSpy();
      } else {
        articleBox.classList.remove("has-toc");
        if (tocMobile) tocMobile.hidden = true;
        if (tocAside) tocAside.hidden = true;
      }
    }

    renderReader();
    window.addEventListener("hashchange", renderReader);
  })();

  initTocScrollSpy();

  // ---- Web Crypto v2 Engine: O(1) PBKDF2-SHA256 + DEK Unwrap + AES-256-GCM ----
  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function bytesToB64(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function concatBytes(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }

  async function deriveMasterForVault(vaultData, text) {
    var subtle = window.crypto && window.crypto.subtle;
    if (!subtle) throw new Error("NO_SUBTLE");
    var enc = new TextEncoder();
    var km = await subtle.importKey("raw", enc.encode(text), { name: "PBKDF2" }, false, ["deriveBits"]);
    var masterBuf = await subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: b64ToBytes(vaultData.kdf.salt),
        iterations: vaultData.kdf.iterations,
        hash: "SHA-256",
      },
      km,
      256
    );
    var masterBytes = new Uint8Array(masterBuf);
    var lookupBuf = await subtle.digest("SHA-256", concatBytes(masterBytes, enc.encode(":lookup")));
    var kekBuf = await subtle.digest("SHA-256", concatBytes(masterBytes, enc.encode(":kek")));
    var kekKey = await subtle.importKey("raw", kekBuf, { name: "AES-GCM" }, false, ["decrypt"]);
    return {
      lookupTag: bytesToB64(new Uint8Array(lookupBuf)),
      kekKey: kekKey,
    };
  }

  async function verifyAgainstVaultV2(vaultData, rawInput, preferredChallengeId) {
    var subtle = window.crypto && window.crypto.subtle;
    if (!subtle) throw new Error("NO_SUBTLE");
    var trimmed = String(rawInput || "").trim();
    if (!trimmed) return null;

    var candidates = trimmed === trimmed.toLowerCase() ? [trimmed] : [trimmed, trimmed.toLowerCase()];
    var entries = vaultData.entries || [];

    // Order entries so preferred challenge is checked first when submitting via an inline challenge form
    var ordered = preferredChallengeId
      ? entries.filter(function (e) {
          return e.challengeId === preferredChallengeId;
        }).concat(
          entries.filter(function (e) {
            return e.challengeId !== preferredChallengeId;
          })
        )
      : entries;

    for (var c = 0; c < candidates.length; c += 1) {
      var derived = await deriveMasterForVault(vaultData, candidates[c]);
      for (var i = 0; i < ordered.length; i += 1) {
        var entry = ordered[i];
        var keys = entry.keys || [];
        for (var k = 0; k < keys.length; k += 1) {
          if (keys[k].lookupTag !== derived.lookupTag) continue;
          try {
            var dekBuf = await subtle.decrypt(
              { name: "AES-GCM", iv: b64ToBytes(keys[k].iv) },
              derived.kekKey,
              b64ToBytes(keys[k].wrappedDek)
            );
            var dekKey = await subtle.importKey("raw", dekBuf, { name: "AES-GCM" }, false, ["decrypt"]);
            var plainBuf = await subtle.decrypt(
              { name: "AES-GCM", iv: b64ToBytes(entry.payload.iv) },
              dekKey,
              b64ToBytes(entry.payload.ciphertext)
            );
            return {
              entry: entry,
              payload: JSON.parse(new TextDecoder().decode(plainBuf)),
            };
          } catch (e) {
            // MAC mismatch
          }
        }
      }
    }
    return null;
  }

  // ---- Enclave Modal Controller (Text Reply / Friend Portal / Unlocked Posts) ----
  var modalBackdrop = document.querySelector("[data-vault-modal]");
  var activeRedirectTimer = null;

  function clearRedirectTimer() {
    if (activeRedirectTimer) {
      clearInterval(activeRedirectTimer);
      activeRedirectTimer = null;
    }
  }

  function closeVaultModal() {
    clearRedirectTimer();
    if (modalBackdrop) {
      modalBackdrop.hidden = true;
      document.body.classList.remove("modal-open");
    }
  }

  if (modalBackdrop) {
    modalBackdrop.addEventListener("click", function (evt) {
      if (evt.target === modalBackdrop) closeVaultModal();
    });
    modalBackdrop.querySelectorAll("[data-modal-close]").forEach(function (btn) {
      btn.addEventListener("click", closeVaultModal);
    });
    document.addEventListener("keydown", function (evt) {
      if (evt.key === "Escape" && !modalBackdrop.hidden) closeVaultModal();
    });
  }

  function openPayloadModal(slotLabel, payload, options) {
    if (!modalBackdrop) return;
    clearRedirectTimer();
    var opts = options || {};

    var slotEl = modalBackdrop.querySelector("[data-modal-slot]");
    var badgeEl = modalBackdrop.querySelector("[data-modal-badge]");
    var titleEl = modalBackdrop.querySelector("[data-modal-title]");
    var bodyEl = modalBackdrop.querySelector("[data-modal-body]");
    var actionsEl = modalBackdrop.querySelector("[data-modal-actions]");

    if (slotEl) slotEl.textContent = slotLabel || "ENCLAVE";
    if (badgeEl) badgeEl.textContent = payload.badge || "DECRYPTED";
    if (titleEl) titleEl.textContent = payload.title || "Unlocked";
    if (actionsEl) actionsEl.innerHTML = "";

    if (payload.type === "redirect") {
      var safeUrl = payload.url || "#";
      var delayMs = Number.isFinite(payload.delayMs) ? payload.delayMs : 1500;
      var autoGo = payload.autoRedirect !== false && opts.triggerRedirect !== false;

      if (bodyEl) {
        bodyEl.innerHTML =
          '<p class="modal-msg">' +
          escapeText(payload.message || "Jumping to friend link…") +
          "</p>" +
          '<div class="modal-url-box"><code>' +
          escapeText(safeUrl) +
          "</code></div>" +
          (autoGo ? '<p class="modal-countdown" data-redirect-countdown></p>' : "");
      }
      if (actionsEl) {
        actionsEl.innerHTML =
          '<a class="btn-primary btn-sm" href="' +
          escapeText(safeUrl) +
          '" target="_blank" rel="noopener noreferrer" data-jump-now>Open now &nearr;</a>' +
          '<button type="button" class="btn-ghost btn-sm" data-cancel-jump>' +
          (autoGo ? "Cancel jump" : "Close") +
          "</button>";
      }

      var cancelBtn = actionsEl && actionsEl.querySelector("[data-cancel-jump]");
      if (cancelBtn) {
        cancelBtn.addEventListener("click", function () {
          closeVaultModal();
        });
      }

      if (autoGo && delayMs >= 0) {
        var countdownEl = bodyEl && bodyEl.querySelector("[data-redirect-countdown]");
        var remaining = Math.max(0, delayMs);
        var updateCountdown = function () {
          if (countdownEl) {
            countdownEl.textContent = "Redirecting in " + (remaining / 1000).toFixed(1) + "s…";
          }
        };
        updateCountdown();
        activeRedirectTimer = setInterval(function () {
          remaining -= 100;
          if (remaining <= 0) {
            clearRedirectTimer();
            window.location.assign(safeUrl);
          } else {
            updateCountdown();
          }
        }, 100);
      }
    } else if (payload.type === "posts") {
      var posts = Array.isArray(payload.posts) ? payload.posts : [];
      var itemsHtml = posts
        .map(function (p) {
          var href = relUrl("blog/unlocked/#" + encodeURIComponent(p.slug));
          return (
            '<li class="modal-post-item">' +
            '<div class="modal-post-info">' +
            '<a class="modal-post-link" href="' +
            escapeText(href) +
            '">' +
            escapeText(p.title) +
            "</a>" +
            (p.summary ? '<p class="modal-post-summary">' + escapeText(p.summary) + "</p>" : "") +
            "</div>" +
            '<a class="btn-primary btn-sm" href="' +
            escapeText(href) +
            '">Read &rarr;</a>' +
            "</li>"
          );
        })
        .join("");

      if (bodyEl) {
        bodyEl.innerHTML =
          '<p class="modal-msg">' +
          escapeText(payload.message || "Unlocked hidden blog post(s).") +
          "</p>" +
          '<ul class="modal-post-list">' +
          itemsHtml +
          "</ul>";
      }
      if (actionsEl) {
        actionsEl.innerHTML =
          '<a class="btn-ghost btn-sm" href="' +
          escapeText(relUrl("blog/#unlocked-posts")) +
          '">View in Blog &amp; Notes</a>' +
          '<button type="button" class="btn-ghost btn-sm" data-modal-dismiss>Close</button>';
        var dismissBtn = actionsEl.querySelector("[data-modal-dismiss]");
        if (dismissBtn) dismissBtn.addEventListener("click", closeVaultModal);
      }
    } else {
      // Text reply
      if (bodyEl) {
        bodyEl.innerHTML =
          '<div class="vault-secret-body">' + resolveBasePlaceholders(payload.bodyHtml) + "</div>";
      }
      if (actionsEl) {
        var extra =
          payload.themeUnlock === "phosphor"
            ? '<button type="button" class="btn-primary btn-sm" data-activate-phosphor>Activate Phosphor Enclave Theme</button>'
            : "";
        actionsEl.innerHTML =
          extra + '<button type="button" class="btn-ghost btn-sm" data-modal-dismiss>Close</button>';
        bindPhosphorButtons(actionsEl);
        var closeBtn = actionsEl.querySelector("[data-modal-dismiss]");
        if (closeBtn) closeBtn.addEventListener("click", closeVaultModal);
      }
    }

    modalBackdrop.hidden = false;
    document.body.classList.add("modal-open");
  }

  // ---- Interactive Vault Controller (Home & /vault/) ----
  var vaultData = window.__VAULT_DATA__;
  var vaultForms = Array.prototype.slice.call(document.querySelectorAll("[data-vault-form]"));

  if (vaultData && vaultForms.length > 0) {
    var challenges = vaultData.challenges || [];
    var challengeById = {};
    challenges.forEach(function (c) {
      challengeById[c.id] = c;
    });

    var globalConsole = document.querySelector("[data-vault-console]");
    var globalStatus = globalConsole && globalConsole.querySelector("[data-vault-status]");
    var globalCounter = globalConsole && globalConsole.querySelector("[data-vault-counter]");
    var resetBtn = document.querySelector("[data-vault-reset]");
    var compactTray = globalConsole && globalConsole.querySelector("[data-vault-compact-tray]");
    var attestationPill = document.querySelector("[data-attestation-pill]");
    var hiddenSection = document.querySelector("[data-vault-hidden-section]");
    var hiddenGrid = document.querySelector("[data-vault-hidden-grid]");

    function renderDiscoveryChip(entryId, record) {
      var payload = record.payload;
      if (payload.type === "redirect") {
        return (
          '<div class="discovery-item discovery-redirect">' +
          '<div class="discovery-main">' +
          '<span class="discovery-kind">Friend Link</span>' +
          '<span class="discovery-title">' +
          escapeText(payload.title) +
          "</span>" +
          "</div>" +
          '<a class="repo-link" href="' +
          escapeText(payload.url) +
          '" target="_blank" rel="noopener noreferrer">Visit &nearr;</a>' +
          "</div>"
        );
      }
      if (payload.type === "posts") {
        var posts = Array.isArray(payload.posts) ? payload.posts : [];
        return posts
          .map(function (p) {
            return (
              '<div class="discovery-item discovery-post">' +
              '<div class="discovery-main">' +
              '<span class="discovery-kind">Unlocked Post</span>' +
              '<a class="discovery-title" href="' +
              escapeText(relUrl("blog/unlocked/#" + encodeURIComponent(p.slug))) +
              '">' +
              escapeText(p.title) +
              "</a>" +
              "</div>" +
              '<a class="repo-link" href="' +
              escapeText(relUrl("blog/unlocked/#" + encodeURIComponent(p.slug))) +
              '">Read &rarr;</a>' +
              "</div>"
            );
          })
          .join("");
      }
      return (
        '<div class="discovery-item discovery-reply">' +
        '<div class="discovery-main">' +
        '<span class="discovery-kind">Text Reply</span>' +
        '<span class="discovery-title">' +
        escapeText(payload.title) +
        "</span>" +
        "</div>" +
        '<button type="button" class="repo-link discovery-open-btn" data-open-discovery="' +
        escapeText(entryId) +
        '">View</button>' +
        "</div>"
      );
    }

    function bindDiscoveryButtons(root, unlockedMap) {
      root.querySelectorAll("[data-open-discovery]").forEach(function (btn) {
        if (btn.dataset.bound) return;
        btn.dataset.bound = "1";
        btn.addEventListener("click", function () {
          var id = btn.getAttribute("data-open-discovery");
          var rec = unlockedMap[id];
          if (!rec) return;
          var ch = rec.challengeId && challengeById[rec.challengeId];
          openPayloadModal(ch ? ch.slot + " · " + ch.title : "ENCLAVE", rec.payload, {
            triggerRedirect: false,
          });
        });
      });
    }

    function buildSingleUnlockedHtml(payload) {
      var extra =
        payload.themeUnlock === "phosphor"
          ? '<div class="vault-secret-actions"><button type="button" class="btn-primary btn-sm" data-activate-phosphor>Activate Phosphor Enclave Theme</button></div>'
          : "";
      return (
        '<h4 class="vault-secret-title">' +
        escapeText(payload.title) +
        "</h4>" +
        '<div class="vault-secret-body">' +
        resolveBasePlaceholders(payload.bodyHtml) +
        "</div>" +
        extra
      );
    }

    function renderVaultState() {
      var unlockedMap = loadUnlockedMap();
      var allIds = Object.keys(unlockedMap);
      var totalUnlocked = allIds.length;

      // Update each challenge card on /vault/
      challenges.forEach(function (ch) {
        var card = document.querySelector('[data-vault-challenge="' + ch.id + '"]');
        if (!card) return;
        var badge = card.querySelector('[data-challenge-badge="' + ch.id + '"]');
        var matchingIds = allIds.filter(function (id) {
          return unlockedMap[id] && unlockedMap[id].challengeId === ch.id;
        });

        if (ch.multiAnswer) {
          var discEl = card.querySelector('[data-challenge-discoveries="' + ch.id + '"]');
          card.classList.toggle("is-unlocked", matchingIds.length > 0);
          if (badge) {
            badge.textContent = matchingIds.length + " discovered";
          }
          if (discEl) {
            if (matchingIds.length > 0) {
              discEl.innerHTML =
                '<p class="discoveries-heading">Discovered</p><div class="discovery-list">' +
                matchingIds
                  .map(function (id) {
                    return renderDiscoveryChip(id, unlockedMap[id]);
                  })
                  .join("") +
                "</div>";
              bindDiscoveryButtons(discEl, unlockedMap);
            } else {
              discEl.innerHTML = "";
            }
          }
        } else {
          var lockedView = card.querySelector('[data-challenge-locked="' + ch.id + '"]');
          var unlockedView = card.querySelector('[data-challenge-unlocked="' + ch.id + '"]');
          var firstRec = matchingIds.length > 0 ? unlockedMap[matchingIds[0]] : null;
          if (firstRec) {
            card.classList.add("is-unlocked");
            if (badge) badge.textContent = firstRec.payload.badge || "UNLOCKED";
            if (lockedView) lockedView.hidden = true;
            if (unlockedView) {
              unlockedView.hidden = false;
              unlockedView.innerHTML = buildSingleUnlockedHtml(firstRec.payload);
              bindPhosphorButtons(unlockedView);
            }
          } else {
            card.classList.remove("is-unlocked");
            if (badge) badge.textContent = ch.difficulty + " · LOCKED";
            if (lockedView) lockedView.hidden = false;
            if (unlockedView) {
              unlockedView.hidden = true;
              unlockedView.innerHTML = "";
            }
          }
        }
      });

      // Private/standalone hidden discoveries on /vault/
      var standaloneIds = allIds.filter(function (id) {
        var rec = unlockedMap[id];
        return rec && (!rec.challengeId || !challengeById[rec.challengeId]);
      });
      if (hiddenSection && hiddenGrid) {
        if (standaloneIds.length > 0) {
          hiddenSection.hidden = false;
          hiddenGrid.innerHTML =
            '<div class="discovery-list">' +
            standaloneIds
              .map(function (id) {
                return renderDiscoveryChip(id, unlockedMap[id]);
              })
              .join("") +
            "</div>";
          bindDiscoveryButtons(hiddenGrid, unlockedMap);
        } else {
          hiddenSection.hidden = true;
          hiddenGrid.innerHTML = "";
        }
      }

      // Compact discovery tray on Home (/)
      if (compactTray) {
        if (allIds.length > 0) {
          compactTray.innerHTML =
            '<div class="discovery-list">' +
            allIds
              .map(function (id) {
                return renderDiscoveryChip(id, unlockedMap[id]);
              })
              .join("") +
            "</div>";
          bindDiscoveryButtons(compactTray, unlockedMap);
        } else {
          compactTray.innerHTML = "";
        }
      }

      // Update counters & pills
      if (globalCounter) {
        globalCounter.textContent = totalUnlocked + " unlocked";
        globalCounter.setAttribute("data-state", totalUnlocked >= 3 ? "complete" : "partial");
      }
      if (attestationPill) {
        var postsCount = Object.keys(loadUnlockedPosts()).length;
        attestationPill.textContent =
          totalUnlocked > 0
            ? totalUnlocked + " UNLOCKED" + (postsCount > 0 ? " · " + postsCount + " POST" + (postsCount > 1 ? "S" : "") : "")
            : "0 UNLOCKED";
        attestationPill.setAttribute("data-state", totalUnlocked >= 3 ? "complete" : "locked");
      }
      if (resetBtn) resetBtn.hidden = totalUnlocked === 0;
      updateNavDot(totalUnlocked);
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        saveUnlockedMap({});
        saveUnlockedPosts({});
        if (getEffectiveTheme() === "phosphor") applyTheme("dark");
        var statusTarget = globalStatus || document.querySelector("[data-challenge-status]");
        if (statusTarget) {
          statusTarget.textContent = "All unlocked answers and secret posts re-locked locally.";
          statusTarget.removeAttribute("data-tone");
        }
        renderVaultState();
      });
    }

    vaultForms.forEach(function (form) {
      var input = form.querySelector("input[name='flag']");
      var submitBtn = form.querySelector(".vault-submit");
      var challengeId = form.getAttribute("data-challenge-id") || null;
      var statusEl = challengeId
        ? document.querySelector('[data-challenge-status="' + challengeId + '"]')
        : globalStatus;
      var shakeTarget = challengeId
        ? document.querySelector('[data-vault-challenge="' + challengeId + '"]')
        : globalConsole;

      form.addEventListener("submit", async function (evt) {
        evt.preventDefault();
        if (!input) return;
        var rawAnswer = input.value.trim();
        if (!rawAnswer) return;

        if (!window.crypto || !window.crypto.subtle) {
          if (statusEl) {
            statusEl.textContent = "Web Crypto API requires HTTPS or localhost.";
            statusEl.setAttribute("data-tone", "error");
          }
          return;
        }

        if (submitBtn) submitBtn.disabled = true;
        if (statusEl) {
          statusEl.textContent = "Deriving key via PBKDF2-SHA256 & verifying AES-256-GCM tag…";
          statusEl.removeAttribute("data-tone");
        }

        var result = null;
        try {
          result = await verifyAgainstVaultV2(vaultData, rawAnswer, challengeId);
        } catch (err) {
          result = null;
        }

        if (submitBtn) submitBtn.disabled = false;

        if (result) {
          var entry = result.entry;
          var payload = result.payload;
          var unlockedMap = loadUnlockedMap();
          var already = Boolean(unlockedMap[entry.id]);

          unlockedMap[entry.id] = {
            challengeId: entry.challengeId,
            payload: payload,
            unlockedAt: Date.now(),
          };
          saveUnlockedMap(unlockedMap);

          // If this answer unlocks secret blog posts, persist them so /blog/ and /blog/unlocked/ show them
          if (payload.type === "posts" && Array.isArray(payload.posts)) {
            var postsMap = loadUnlockedPosts();
            payload.posts.forEach(function (p) {
              if (p && p.slug) postsMap[p.slug] = p;
            });
            saveUnlockedPosts(postsMap);
          }

          input.value = "";
          renderVaultState();

          var ch = entry.challengeId && challengeById[entry.challengeId];
          var slotLabel = ch ? ch.slot + " · " + ch.title : "PRIVATE SLOT";

          if (statusEl) {
            statusEl.textContent =
              (already ? "✓ Already discovered · " : "✓ AES-256-GCM decrypted · ") +
              (payload.title || "Unlocked");
            statusEl.setAttribute("data-tone", "success");
          }

          // Trigger interactive outcome (modal popup for reply, redirect portal, or unlocked posts)
          openPayloadModal(slotLabel, payload, { triggerRedirect: true });
        } else {
          if (statusEl) {
            statusEl.textContent = "✗ MAC mismatch — no matching answer found.";
            statusEl.setAttribute("data-tone", "error");
          }
          if (shakeTarget) {
            shakeTarget.classList.remove("vault-shake");
            void shakeTarget.offsetWidth;
            shakeTarget.classList.add("vault-shake");
          }
        }
      });
    });

    renderVaultState();
  }
})();
