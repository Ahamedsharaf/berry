<p align="center">
  <img src="assets/brand/png/icon-128.png" alt="Berry icon" width="88">
</p>

<h1 align="center">Berry</h1>

<p align="center"><strong>A calmer place for your work, ideas and everyday life.</strong></p>

<p align="center">
  An offline-first desktop workspace by <a href="https://orsenlabs.com/">Orsen Labs</a>.<br>
  Notes, tasks, meetings, files and a private vault, together on your computer.
</p>

<p align="center">
  <a href="#explore-berry">Explore Berry</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#privacy-and-security">Privacy &amp; security</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#documentation">Documentation</a>
</p>

---

Berry was previously called **Orsen Folio**. Some filenames, technical identifiers and historical documentation retain the former name for compatibility. The application is designed for Windows 10 and 11 on 64-bit PCs.

## At a glance

| Platform | Storage | Source |
| --- | --- | --- |
| Windows 10/11 (x64) | Local-first; the encrypted vault is separate from the general workspace | Electron application with an MIT license |

Start with [the Berry site](https://berry.ahamedsaraf18.workers.dev/) to see the product, or jump to [Build from source](#build-from-source) for development. Existing releases may still use the Orsen Folio name.

## Explore Berry

| Space | What you can do |
| --- | --- |
| **Notes** | Write and organize pages with headings, lists, tables, images, code and links between pages. |
| **Tasks & projects** | Plan work with subtasks, due dates, recurring tasks and multiple views. |
| **Meetings** | Keep agendas, notes, decisions and action items together; record audio where supported. |
| **Calendar** | Plan events and reminders, and import or export calendar files. |
| **Databases** | Organize structured information with properties, filters and different views. |
| **Files & canvas** | Keep track of files and explore ideas visually. |
| **Vault** | Store sensitive items separately in an encrypted vault with a master password and recovery key. |
| **Backups** | Create and verify local backups, including optional encrypted backups. |

Berry also includes search, templates, multiple workspaces, light and dark themes, and optional AI features using a provider and key you configure. AI is not required to use the core workspace.

## Getting started

The current source is version **1.0.2**. The [GitHub releases](../../releases) currently include the earlier **Orsen Folio 1.0.0** release; do not mistake that installer for Berry 1.0.2.

To build Berry 1.0.2 from source, follow [Build from source](#build-from-source). The packaged Windows installer is unsigned, so Windows may show an unknown publisher warning. Obtain installers from a trusted source and verify their checksums.

If you are moving from Orsen Folio, make a backup and close it before installing Berry. Berry retains the existing workspace location and backup format for compatibility.

## Privacy and security

- **Local workspace:** your notes, tasks, meetings and files stay on your computer. Ordinary workspace data is not encrypted by Berry; consider full-disk encryption.
- **Separate vault:** vault content is encrypted using AES-256-GCM with keys derived using scrypt. Keep your master password and recovery key safe.
- **Backups:** you can choose a local, external or already-synced folder. A synced folder stores backup files; it is not live multi-device sync. Backup encryption is optional.
- **Optional AI:** requests are initiated by you and send selected content to the provider you configure. Review content before sending.
- **Current limitations:** the project has not had an independent security audit; native Windows security and device-specific behavior require further verification. Use caution with irreplaceable secrets and maintain tested backups.

See the [security design and limitations](release/Orsen-Folio-Security.md) and [feature status](release/FEATURE-STATUS.md) for detail. Those documents describe the earlier Orsen Folio release and may not reflect every 1.0.2 change.

## Build from source

### Requirements

- Node.js 20 or newer and npm
- Git
- Windows 10 or 11, 64-bit, for the intended desktop release

### Install and run

```bash
git clone https://github.com/Ahamedsharaf/berry.git
cd berry
npm ci
npm test
npm run build
npm start
```

### Useful commands

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check TypeScript types. |
| `npm test` | Run unit and integration tests. |
| `npm run build` | Build the Electron main process and app interface. |
| `npm start` | Launch the built desktop app. |
| `npm run pack:win` | Build the Windows x64 installer and portable ZIP in `release-build/`. |

Packaging may download additional build tools. The [build guide](release/Orsen-Folio-Build-Guide.md) contains further instructions; some filenames and examples refer to version 1.0.0.

## Project structure

```text
electron/       Desktop process, preload bridge and OS integration
src/core/       Storage, vault, search, backups and application logic
src/renderer/   React interface and workspace modules
assets/         Brand and installer assets
tests/          Automated tests
scripts/        Build, packaging and verification scripts
release/        Earlier release documentation and third-party notices
```

Berry is built with Electron, React, TypeScript and SQLite WebAssembly. For more detail, read the [architecture overview](release/Orsen-Folio-Architecture.md).

## Documentation

- [User guide](release/Orsen-Folio-User-Guide.pdf)
- [Build guide](release/Orsen-Folio-Build-Guide.md)
- [Architecture](release/Orsen-Folio-Architecture.md)
- [Security design](release/Orsen-Folio-Security.md)
- [Feature status and known limitations](release/FEATURE-STATUS.md)
- [Test report](release/Orsen-Folio-Test-Report.md)
- [Third-party notices](release/THIRD-PARTY-NOTICES.txt)

These documents were originally written for Orsen Folio 1.0.0; check the current source and release notes for changes.

## Feedback and contributions

Found a problem or have an idea? Please [open an issue](../../issues) with clear steps, your Windows version and relevant screenshots. Avoid sharing passwords, vault contents, personal documents or API keys. See [CONTRIBUTING.md](CONTRIBUTING.md) for development and contribution guidance.

For sensitive security issues, please contact Orsen Labs through [orsenlabs.com](https://orsenlabs.com/) rather than posting secrets publicly.

## License

Berry's source code is available under the [MIT License](LICENSE). Third-party components are subject to their own licenses; see [third-party notices](release/THIRD-PARTY-NOTICES.txt). Earlier releases may include their original installer terms.
