# Orsen Folio 1.0.0 — Security Design

Status: design documentation written by the developers. **Orsen Folio has not had an independent security audit or penetration test.** Version 1.0.0 binaries are **not code-signed**. Please read §7 before trusting the Vault with irreplaceable secrets.

## 1. Threat model

| In scope | Out of scope |
|---|---|
| Someone who obtains the disk, a copied workspace folder or a backup file (lost laptop, cloud-synced backup folder, stolen drive). | Malware running as the same Windows user while the vault is unlocked (it can read process memory, keystrokes and the screen). |
| Accidental leakage of vault content into search indexes, logs, notifications, AI requests, temporary files. | A compromised operating system, firmware or Electron/Chromium zero-day. |
| Tampering with encrypted data or backups (detected, not silently accepted). | Forced disclosure of the master password. |
| Untrusted content inside notes/files trying to run code in the app (renderer hardening). | Supply-chain compromise of upstream open-source packages (mitigated only by lockfile pinning). |

## 2. Application hardening (Electron)

- Renderer: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The preload exposes one narrow bridge (`window.folio.rpc / on / pathForFile`); all file-system, crypto and database work happens in the main process behind a fixed allow-list of RPC methods.
- Content Security Policy: `default-src 'self'; script-src 'self'` — no inline or `eval`ed script (the visual-audit tooling was changed to respect this rather than weakening it).
- Navigation is blocked except to the app's own files; `window.open` is denied and http(s) links open in the system browser.
- Permission requests are denied except microphone/camera media (for user-started recordings), sanitized clipboard write and notifications.
- Local media/attachments are served through a privileged custom `folio:` protocol limited to the workspace, not through `file://` access from the renderer.
- No telemetry, analytics, crash upload, accounts or auto-update channel. The app makes **no network requests** unless the user enables AI and sends a request, or opens an external link.

## 3. Secure Vault cryptography

Implemented in `src/core/crypto.ts` and `src/core/vault.ts` with Node.js's built-in `crypto` (OpenSSL 3, shipped inside Electron). No custom ciphers.

| Element | Choice |
|---|---|
| Key derivation | **scrypt**, N = 2^17, r = 8, p = 1, 32-byte output, 16-byte random salt per key, password normalised with NFKC |
| Data encryption key (DEK) | random 256-bit key, generated once per vault |
| Key wrapping | DEK sealed with AES-256-GCM under the password-derived KEK (AAD `dek-v1`) and, separately, under the recovery-key-derived key (AAD `dek-rec-v1`) |
| Item encryption | Each vault item (title, category, fields, notes, tags, dates, attachment metadata) is serialised and sealed as **one AES-256-GCM blob** with AAD `item:<id>` — no plaintext metadata columns |
| Attachments | Each file sealed with AES-256-GCM (AAD `file:<id>`) into `vault/blobs/<id>.enc` |
| Nonces | fresh random 96-bit nonce per encryption (`crypto.randomBytes(12)`); uniqueness covered by a unit test |
| Format | `version(1) ‖ nonce(12) ‖ tag(16) ‖ ciphertext` |
| Integrity | GCM authentication; binding AAD to the item id prevents swapping blobs between items; tampered ciphertext is rejected (unit-tested) |
| Recovery key | 160 random bits shown once as 8 groups of 4 Crockford-style base-32 characters; can reset the master password |
| Password check | a sealed known value (`orsen-vault-ok`) verifies the key without exposing data |

Key lifecycle: KEKs are zeroed (`Buffer.fill(0)`) immediately after wrapping/unwrapping; the DEK lives only in main-process memory while unlocked and is zeroed on lock. The vault locks automatically after the configured idle time (default 5 min), when Windows locks the session, on system suspend, and on demand (Ctrl+Shift+L). Copied secret fields are cleared from the clipboard after a configurable delay (default 20 s) if the clipboard still holds them.

Isolation: the vault is a separate database (`vault/vault.sqlite`) and is **never** written to the workspace full-text index (unit-tested); vault items are not included in AI requests, notifications show no confidential content, and search inside the vault happens only in memory while unlocked.

## 4. Backups

- A backup is a ZIP containing the workspace database snapshot, the (already-encrypted) vault database and blobs, attachments, audio and a `manifest.json` with a SHA-256 for every entry. A `.sha256` side-car file is written and each scheduled backup is verified after writing.
- **Encrypted backups**: the whole archive is sealed with AES-256-GCM under a scrypt-derived key from a separate backup passphrase (AAD `backup-v1`, header `magic ‖ kdf-json ‖ blob`). The passphrase is kept only in memory for the session.
- Restore always targets a new, empty workspace folder and refuses non-empty targets; tampered or truncated backups are rejected (unit-tested).
- The live database is never placed in a sync folder; only finished backup files are.

## 5. Storage reliability

Writes are atomic (temp file → fsync → rename), the previous generation is kept as `.prev` and used automatically if the primary is unreadable, schema migrations run in transactions with a pre-migration backup, and an integrity check is available in Settings → Storage.

## 6. Optional AI

Disabled by default; the core product never needs it. API keys entered by the user are encrypted with Electron `safeStorage` (Windows DPAPI, bound to the Windows user account) and are never written in plaintext; if `safeStorage` is unavailable the key is refused rather than stored insecurely. No developer keys are embedded. Each request is user-initiated and shows the exact text to be sent; vault content is excluded. When AI is disabled the request function throws before any network call (unit-tested).

## 7. Known limitations (honest list)

1. **No independent security audit** has been performed.
2. **Unsigned executables.** The installer and `Orsen Folio.exe` are not Authenticode-signed; SmartScreen will warn, and users cannot verify the publisher cryptographically. Verify downloads against `SHA256SUMS.txt` obtained from a trusted channel. Signing requires an Orsen Labs code-signing certificate (configure `CSC_LINK` / `CSC_KEY_PASSWORD`).
3. **Windows Hello is not implemented** in 1.0.0 (the UI says so).
4. **No unlock rate-limiting.** Online guessing inside the app is not throttled; offline resistance relies on scrypt cost (N = 2^17). Use a long master password.
5. **Memory hygiene is best-effort.** Keys are Buffers and are zeroed, but decrypted item text exists as JavaScript strings (in the main process and the renderer while displayed) that the garbage collector, not the app, clears. Windows may page memory to disk.
6. **Exports are plaintext by design.** "Export file" from the Vault writes the decrypted attachment to a location the user chooses.
7. Workspace data outside the Vault (notes, tasks, meetings, recordings, files) is **not encrypted at rest** by the app; use BitLocker/device encryption, or encrypted backups for off-device copies.
8. Runtime security behaviours that depend on Windows (DPAPI, session-lock events, notifications) were **not verified on native Windows** for this release; they were verified only in code review and, where possible, on Linux.
9. The bundled Electron 33 / Chromium must be updated for future security fixes; there is no auto-update channel.
