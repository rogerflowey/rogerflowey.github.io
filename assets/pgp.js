(function () {
  "use strict";

  var root = document.querySelector("[data-pgp-tool]");
  var pgpData = window.__PGP_DATA__;
  if (!root || !pgpData) return;

  var MAX_FILE_BYTES = 200 * 1024 * 1024; // 200 MB hard guard
  var WARN_FILE_BYTES = 50 * 1024 * 1024; // 50 MB advisory threshold
  var MAX_MAILTO_URI_LENGTH = 1800;
  var MAX_INLINE_PREVIEW_CHARS = 250000;

  var keyBadge = root.querySelector("[data-pgp-key-badge]");
  var tabButtons = Array.prototype.slice.call(root.querySelectorAll("[data-pgp-tab]"));
  var panels = Array.prototype.slice.call(root.querySelectorAll("[data-pgp-panel]"));

  var textInput = root.querySelector("[data-pgp-text-input]");
  var textCounter = root.querySelector("[data-pgp-text-counter]");
  var encryptTextBtn = root.querySelector("[data-pgp-encrypt-text]");
  var clearTextBtn = root.querySelector("[data-pgp-clear-text]");

  var dropzone = root.querySelector("[data-pgp-dropzone]");
  var fileInput = root.querySelector("[data-pgp-file-input]");
  var fileInfoBox = root.querySelector("[data-pgp-file-info]");
  var fileNameEl = root.querySelector("[data-pgp-file-name]");
  var fileSizeEl = root.querySelector("[data-pgp-file-size]");
  var removeFileBtn = root.querySelector("[data-pgp-remove-file]");
  var encryptFileBtn = root.querySelector("[data-pgp-encrypt-file]");
  var clearFileBtn = root.querySelector("[data-pgp-clear-file]");
  var fileFormatRadios = Array.prototype.slice.call(root.querySelectorAll("[data-pgp-file-format]"));

  var statusEl = root.querySelector("[data-pgp-status]");

  var outputBox = root.querySelector("[data-pgp-output]");
  var outputBadge = root.querySelector("[data-pgp-output-badge]");
  var outputFilenameEl = root.querySelector("[data-pgp-output-filename]");
  var outputStatsEl = root.querySelector("[data-pgp-output-stats]");
  var outputTextEl = root.querySelector("[data-pgp-output-text]");
  var outputBinaryBox = root.querySelector("[data-pgp-output-binary]");
  var outputBinarySummary = root.querySelector("[data-pgp-binary-summary]");
  var copyOutputBtn = root.querySelector("[data-pgp-copy-output]");
  var copyOutputLabel = root.querySelector("[data-pgp-copy-label]");
  var downloadOutputBtn = root.querySelector("[data-pgp-download-output]");
  var downloadOutputLabel = root.querySelector("[data-pgp-download-label]");
  var mailtoLink = root.querySelector("[data-pgp-mailto]");
  var mailtoNoteEl = root.querySelector("[data-pgp-mailto-note]");
  var resetOutputBtn = root.querySelector("[data-pgp-reset-output]");

  var parsedPublicKey = null;
  var keyReadyPromise = null;
  var selectedFile = null;
  var currentOutput = null; // { kind, format, filename, blobUrl, armoredText, sizeBytes }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function formatTimestampForFilename(date) {
    function pad(n) {
      return String(n).padStart(2, "0");
    }
    return (
      date.getFullYear() +
      pad(date.getMonth() + 1) +
      pad(date.getDate()) +
      "-" +
      pad(date.getHours()) +
      pad(date.getMinutes()) +
      pad(date.getSeconds())
    );
  }

  function setStatus(message, tone) {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    if (tone) {
      statusEl.setAttribute("data-tone", tone);
    } else {
      statusEl.removeAttribute("data-tone");
    }
  }

  function setKeyBadge(text, stateClass) {
    if (keyBadge) keyBadge.textContent = text;
    root.classList.remove("is-key-ready", "is-key-error");
    if (stateClass) root.classList.add(stateClass);
  }

  async function sha256ShortHex(bytes) {
    if (!window.crypto || !window.crypto.subtle) return null;
    try {
      var digest = await window.crypto.subtle.digest("SHA-256", bytes);
      var arr = new Uint8Array(digest);
      var hex = "";
      for (var i = 0; i < 6; i += 1) {
        hex += arr[i].toString(16).padStart(2, "0");
      }
      return hex;
    } catch (e) {
      return null;
    }
  }

  function copyStringToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error("Clipboard copy failed"));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  function revokeCurrentOutput() {
    if (currentOutput && currentOutput.blobUrl) {
      try {
        URL.revokeObjectURL(currentOutput.blobUrl);
      } catch (e) {}
    }
    currentOutput = null;
  }

  function clearOutput() {
    revokeCurrentOutput();
    if (outputBox) outputBox.hidden = true;
    if (outputTextEl) {
      outputTextEl.value = "";
      outputTextEl.hidden = true;
    }
    if (outputBinaryBox) outputBinaryBox.hidden = true;
    if (copyOutputBtn) copyOutputBtn.hidden = true;
    if (mailtoNoteEl) {
      mailtoNoteEl.textContent = "";
      mailtoNoteEl.hidden = true;
    }
  }

  function getSelectedFileFormat() {
    for (var i = 0; i < fileFormatRadios.length; i += 1) {
      if (fileFormatRadios[i].checked) return fileFormatRadios[i].value;
    }
    return "binary";
  }

  function switchTab(mode) {
    tabButtons.forEach(function (btn) {
      var active = btn.getAttribute("data-pgp-tab") === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    panels.forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-pgp-panel") !== mode;
    });
  }

  function updateTextCounter() {
    if (!textInput || !textCounter) return;
    var val = textInput.value || "";
    var bytes = new TextEncoder().encode(val).length;
    textCounter.textContent =
      formatBytes(bytes) + (val.length ? " · " + val.length + " chars" : "");
  }

  function setSelectedFile(file) {
    selectedFile = file || null;
    if (!selectedFile) {
      if (fileInput) fileInput.value = "";
      if (fileInfoBox) fileInfoBox.hidden = true;
      if (encryptFileBtn) encryptFileBtn.disabled = true;
      if (clearFileBtn) clearFileBtn.hidden = true;
      return;
    }

    if (fileNameEl) fileNameEl.textContent = selectedFile.name;
    if (fileSizeEl) fileSizeEl.textContent = "(" + formatBytes(selectedFile.size) + ")";
    if (fileInfoBox) fileInfoBox.hidden = false;
    if (encryptFileBtn) encryptFileBtn.disabled = false;
    if (clearFileBtn) clearFileBtn.hidden = false;

    if (selectedFile.size > MAX_FILE_BYTES) {
      setStatus(
        "✗ File exceeds 200 MB browser safety limit (" +
          formatBytes(selectedFile.size) +
          "). Please encrypt locally with the GnuPG CLI commands below.",
        "error"
      );
      if (encryptFileBtn) encryptFileBtn.disabled = true;
    } else if (selectedFile.size > WARN_FILE_BYTES) {
      setStatus(
        "Large file (" +
          formatBytes(selectedFile.size) +
          ") — browser encryption may take a few seconds. Binary (.pgp) format is recommended.",
        null
      );
    } else {
      setStatus("", null);
    }
  }

  async function initPublicKey() {
    if (!window.openpgp) {
      setKeyBadge("OPENPGP UNAVAILABLE", "is-key-error");
      setStatus(
        "✗ Failed to load self-hosted OpenPGP.js. You can still download pgp.asc and encrypt locally with gpg.",
        "error"
      );
      throw new Error("OpenPGP.js not loaded");
    }

    try {
      var key = await window.openpgp.readKey({ armoredKey: pgpData.armoredPublicKey });
      var actualFp = key.getFingerprint().toUpperCase();
      var expectedFp = String(pgpData.fingerprint || "").replace(/\s+/g, "").toUpperCase();
      if (!expectedFp || actualFp !== expectedFp) {
        throw new Error(
          "Fingerprint mismatch: expected " + expectedFp + " but parsed " + actualFp
        );
      }

      // Confirm an active, non-expired encryption subkey exists
      var encSubkey = await key.getEncryptionKey();
      var subkeyId = encSubkey.getKeyID().toHex().toUpperCase();
      if (
        pgpData.encryptionSubkeyId &&
        subkeyId !== String(pgpData.encryptionSubkeyId).toUpperCase()
      ) {
        throw new Error(
          "Unexpected encryption subkey: " + subkeyId
        );
      }

      var expTime = await key.getExpirationTime();
      var expLabel =
        expTime instanceof Date && !isNaN(expTime.getTime())
          ? expTime.toISOString().slice(0, 10)
          : pgpData.expires || "NO EXPIRY";

      parsedPublicKey = key;
      setKeyBadge("KEY VERIFIED · EXP " + expLabel, "is-key-ready");
      return key;
    } catch (err) {
      parsedPublicKey = null;
      setKeyBadge("KEY VERIFICATION FAILED", "is-key-error");
      setStatus("✗ PGP key check failed: " + (err && err.message ? err.message : String(err)), "error");
      throw err;
    }
  }

  async function ensurePublicKey() {
    if (parsedPublicKey) return parsedPublicKey;
    if (!keyReadyPromise) keyReadyPromise = initPublicKey();
    return keyReadyPromise;
  }

  async function presentOutput(opts) {
    revokeCurrentOutput();

    var isArmored = opts.format === "armored";
    var dataBytes = isArmored ? new TextEncoder().encode(opts.data) : opts.data;
    var mimeType = isArmored ? "text/plain;charset=utf-8" : "application/pgp-encrypted";
    var blob = new Blob([dataBytes], { type: mimeType });
    var blobUrl = URL.createObjectURL(blob);
    var digestShort = await sha256ShortHex(dataBytes);

    currentOutput = {
      kind: opts.kind, // "text" | "file"
      format: opts.format, // "armored" | "binary"
      filename: opts.filename,
      blobUrl: blobUrl,
      armoredText: isArmored ? opts.data : null,
      sizeBytes: dataBytes.length,
      mailtoAutoCopy: false,
    };

    if (outputBadge) {
      outputBadge.textContent = isArmored ? "PGP ARMORED" : "PGP BINARY";
    }
    if (outputFilenameEl) {
      outputFilenameEl.textContent = opts.filename;
    }
    if (outputStatsEl) {
      outputStatsEl.textContent =
        formatBytes(dataBytes.length) + (digestShort ? " · sha256:" + digestShort : "");
    }

    var canPreviewInline = isArmored && opts.data.length <= MAX_INLINE_PREVIEW_CHARS;
    if (outputTextEl) {
      if (canPreviewInline) {
        outputTextEl.value = opts.data;
        outputTextEl.hidden = false;
      } else {
        outputTextEl.value = "";
        outputTextEl.hidden = true;
      }
    }

    if (outputBinaryBox && outputBinarySummary) {
      if (!canPreviewInline) {
        outputBinaryBox.hidden = false;
        outputBinarySummary.textContent = isArmored
          ? "Encrypted ASCII-armored file ready (" +
            opts.filename +
            ", " +
            formatBytes(dataBytes.length) +
            "). Inline preview omitted for large output."
          : "Encrypted binary OpenPGP file ready: " +
            opts.filename +
            " (" +
            formatBytes(opts.origSize) +
            " → " +
            formatBytes(dataBytes.length) +
            ").";
      } else {
        outputBinaryBox.hidden = true;
      }
    }

    if (copyOutputBtn && copyOutputLabel) {
      copyOutputBtn.hidden = !isArmored;
      copyOutputLabel.textContent = "Copy Ciphertext";
      copyOutputBtn.classList.remove("copied");
    }

    if (downloadOutputLabel) {
      downloadOutputLabel.textContent = "Download " + (isArmored ? ".asc" : ".pgp");
    }

    // Configure smart mailto: link (keep '@' unencoded per RFC 6068 for mail client compatibility)
    var email = pgpData.recipientEmail || "";
    var mailtoAddr = email.trim();
    if (mailtoLink && mailtoAddr) {
      var subject =
        opts.kind === "file"
          ? "Encrypted File (PGP): " + opts.filename
          : "Encrypted Message (PGP)";

      if (opts.kind === "text" && isArmored) {
        var directHref =
          "mailto:" +
          mailtoAddr +
          "?subject=" +
          encodeURIComponent(subject) +
          "&body=" +
          encodeURIComponent(opts.data);

        if (directHref.length <= MAX_MAILTO_URI_LENGTH) {
          mailtoLink.href = directHref;
          currentOutput.mailtoAutoCopy = false;
          if (mailtoNoteEl) {
            mailtoNoteEl.textContent =
              "Clicking Send via Email opens your mail client with the encrypted block pre-filled.";
            mailtoNoteEl.hidden = false;
          }
        } else {
          var fallbackBody =
            "[Paste the copied PGP ciphertext below, or attach " + opts.filename + "]\n\n";
          mailtoLink.href =
            "mailto:" +
            mailtoAddr +
            "?subject=" +
            encodeURIComponent(subject) +
            "&body=" +
            encodeURIComponent(fallbackBody);
          currentOutput.mailtoAutoCopy = true;
          if (mailtoNoteEl) {
            mailtoNoteEl.textContent =
              "Ciphertext exceeds safe mailto: URL length—clicking Send via Email copies it to your clipboard and opens an email draft so you can paste or attach " +
              opts.filename +
              ".";
            mailtoNoteEl.hidden = false;
          }
        }
      } else {
        var fileBody =
          "Please attach the downloaded encrypted file (" +
          opts.filename +
          ") to this email before sending.\n";
        mailtoLink.href =
          "mailto:" +
          mailtoAddr +
          "?subject=" +
          encodeURIComponent(subject) +
          "&body=" +
          encodeURIComponent(fileBody);
        currentOutput.mailtoAutoCopy = false;
        if (mailtoNoteEl) {
          mailtoNoteEl.textContent =
            "Download " +
            opts.filename +
            " first, then attach it to the email draft opened by Send via Email.";
          mailtoNoteEl.hidden = false;
        }
      }
    }

    if (outputBox) outputBox.hidden = false;
  }

  async function handleEncryptText() {
    if (!textInput) return;
    var plaintext = textInput.value;
    if (!plaintext) {
      setStatus("Enter or paste a message to encrypt first.", "error");
      textInput.focus();
      return;
    }

    if (encryptTextBtn) encryptTextBtn.disabled = true;
    setStatus("Encrypting locally with RSA-4096 + AES-256…", null);

    try {
      var key = await ensurePublicKey();
      var origBytes = new TextEncoder().encode(plaintext).length;
      var message = await window.openpgp.createMessage({ text: plaintext });
      var armored = await window.openpgp.encrypt({
        message: message,
        encryptionKeys: key,
        format: "armored",
      });

      var outName = "message-" + formatTimestampForFilename(new Date()) + ".asc";
      await presentOutput({
        kind: "text",
        format: "armored",
        filename: outName,
        data: armored,
        origSize: origBytes,
      });

      setStatus(
        "✓ Encrypted " +
          formatBytes(origBytes) +
          " → " +
          formatBytes(new TextEncoder().encode(armored).length) +
          " ASCII-armored PGP message locally (key " +
          pgpData.encryptionSubkeyId +
          ").",
        "success"
      );
    } catch (err) {
      setStatus(
        "✗ Encryption failed: " + (err && err.message ? err.message : String(err)),
        "error"
      );
    } finally {
      if (encryptTextBtn) encryptTextBtn.disabled = false;
    }
  }

  async function handleEncryptFile() {
    if (!selectedFile) {
      setStatus("Choose or drop a file to encrypt first.", "error");
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setStatus("✗ File exceeds 200 MB browser limit.", "error");
      return;
    }

    var format = getSelectedFileFormat();
    if (encryptFileBtn) encryptFileBtn.disabled = true;
    setStatus(
      "Reading & encrypting " +
        selectedFile.name +
        " (" +
        formatBytes(selectedFile.size) +
        ") locally…",
      null
    );

    try {
      var key = await ensurePublicKey();
      var buf = await selectedFile.arrayBuffer();
      var bytes = new Uint8Array(buf);
      var message = await window.openpgp.createMessage({
        binary: bytes,
        filename: selectedFile.name,
      });
      var encrypted = await window.openpgp.encrypt({
        message: message,
        encryptionKeys: key,
        format: format,
      });

      var ext = format === "armored" ? ".asc" : ".pgp";
      var outName = selectedFile.name + ext;
      await presentOutput({
        kind: "file",
        format: format,
        filename: outName,
        data: encrypted,
        origSize: bytes.length,
      });

      var outLen =
        format === "armored"
          ? new TextEncoder().encode(encrypted).length
          : encrypted.length;
      setStatus(
        "✓ Encrypted " +
          selectedFile.name +
          " (" +
          formatBytes(bytes.length) +
          " → " +
          formatBytes(outLen) +
          ") locally. Ready to download.",
        "success"
      );
    } catch (err) {
      setStatus(
        "✗ File encryption failed: " + (err && err.message ? err.message : String(err)),
        "error"
      );
    } finally {
      if (encryptFileBtn) {
        encryptFileBtn.disabled = !selectedFile || selectedFile.size > MAX_FILE_BYTES;
      }
    }
  }

  // ---- Event Bindings ----
  tabButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      switchTab(btn.getAttribute("data-pgp-tab") || "text");
    });
  });

  if (textInput) {
    textInput.addEventListener("input", updateTextCounter);
    textInput.addEventListener("keydown", function (evt) {
      if ((evt.ctrlKey || evt.metaKey) && evt.key === "Enter") {
        evt.preventDefault();
        handleEncryptText();
      }
    });
    updateTextCounter();
  }

  if (encryptTextBtn) {
    encryptTextBtn.addEventListener("click", handleEncryptText);
  }

  if (clearTextBtn) {
    clearTextBtn.addEventListener("click", function () {
      if (textInput) {
        textInput.value = "";
        updateTextCounter();
        textInput.focus();
      }
      clearOutput();
      setStatus("", null);
    });
  }

  if (dropzone && fileInput) {
    dropzone.addEventListener("click", function () {
      fileInput.click();
    });
    dropzone.addEventListener("keydown", function (evt) {
      if (evt.key === "Enter" || evt.key === " ") {
        evt.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener("change", function () {
      if (fileInput.files && fileInput.files[0]) {
        setSelectedFile(fileInput.files[0]);
      }
    });

    ["dragenter", "dragover"].forEach(function (eventName) {
      dropzone.addEventListener(eventName, function (evt) {
        evt.preventDefault();
        evt.stopPropagation();
        dropzone.classList.add("is-dragover");
      });
    });

    ["dragleave", "dragend"].forEach(function (eventName) {
      dropzone.addEventListener(eventName, function (evt) {
        evt.preventDefault();
        evt.stopPropagation();
        dropzone.classList.remove("is-dragover");
      });
    });

    dropzone.addEventListener("drop", function (evt) {
      evt.preventDefault();
      evt.stopPropagation();
      dropzone.classList.remove("is-dragover");
      var files = evt.dataTransfer && evt.dataTransfer.files;
      if (files && files.length > 0) {
        setSelectedFile(files[0]);
      }
    });
  }

  if (removeFileBtn) {
    removeFileBtn.addEventListener("click", function () {
      setSelectedFile(null);
      setStatus("", null);
    });
  }

  if (clearFileBtn) {
    clearFileBtn.addEventListener("click", function () {
      setSelectedFile(null);
      clearOutput();
      setStatus("", null);
    });
  }

  if (encryptFileBtn) {
    encryptFileBtn.addEventListener("click", handleEncryptFile);
  }

  if (copyOutputBtn) {
    copyOutputBtn.addEventListener("click", function () {
      if (!currentOutput || !currentOutput.armoredText) return;
      copyStringToClipboard(currentOutput.armoredText)
        .then(function () {
          copyOutputBtn.classList.add("copied");
          if (copyOutputLabel) copyOutputLabel.textContent = "Copied!";
          setTimeout(function () {
            copyOutputBtn.classList.remove("copied");
            if (copyOutputLabel) copyOutputLabel.textContent = "Copy Ciphertext";
          }, 1600);
        })
        .catch(function () {
          setStatus("Could not access clipboard — select the output box to copy manually.", "error");
        });
    });
  }

  if (downloadOutputBtn) {
    downloadOutputBtn.addEventListener("click", function () {
      if (!currentOutput || !currentOutput.blobUrl) return;
      var a = document.createElement("a");
      a.href = currentOutput.blobUrl;
      a.download = currentOutput.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  }

  if (mailtoLink) {
    mailtoLink.addEventListener("click", function () {
      if (currentOutput && currentOutput.mailtoAutoCopy && currentOutput.armoredText) {
        copyStringToClipboard(currentOutput.armoredText).catch(function () {});
      }
    });
  }

  if (resetOutputBtn) {
    resetOutputBtn.addEventListener("click", function () {
      clearOutput();
      setStatus("Output cleared from memory.", null);
    });
  }

  window.addEventListener("pagehide", revokeCurrentOutput);

  // Kick off background public key verification immediately on load
  keyReadyPromise = initPublicKey();
  keyReadyPromise.catch(function () {});
})();
