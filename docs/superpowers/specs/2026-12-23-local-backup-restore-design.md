# EasyInvoice — Local Mode Backup and Restore Design

**Date:** 2026-12-23  
**Status:** Draft — pending user review  
**Context:** Local mode stores records as JSON under `data/` and vault attachments under `data/tax-uploads/` when `pnpm dev` is running. If the local file API is unavailable, JSON falls back to browser `localStorage` and attachments cannot be stored. There is no Settings UI to download a disaster-recovery copy or to restore one.

---

## 1. Summary

Local mode Settings gains a **Backup** tab. The user can download a zip of as much local data as the current runtime can reach, and restore that zip after a disaster. Restore replaces the current local workspace. Before replacing anything, the app downloads a safety backup of the current state so a bad restore can be undone.

Cloud / Supabase mode is unchanged. The Backup tab is hidden there.

### Goals

- Download a zip of local-mode records and attachments from Settings
- Always include as much as possible: full `data/` when the file API is up; JSON from the browser when the API is down
- Restore a previously downloaded backup zip
- Replace current local data on restore, after a confirmation and a safety backup download
- Leave current data unchanged when backup or restore validation fails
- Reload the app after a successful restore so every screen reads the restored records

### Non-goals

- Cloud / Supabase backup or restore
- Encryption or a passphrase on the zip
- Scheduled or automatic backups
- Merge restore
- Backing up the OpenAI session key (it is never stored)
- Changing invoice, tax, or vault behaviour outside backup and restore

---

## 2. Decisions (from brainstorming)

| Topic | Choice |
|-------|--------|
| Scope | Local mode only |
| Completeness | Backup as much as the runtime can reach |
| File API up | Server-side zip of `data/` JSON plus `tax-uploads/` |
| File API down | Browser-built JSON-only zip from `localStorage` |
| Restore | Replace everything |
| Undo | Download a safety backup of current data before restore |
| UI | New Settings tab **Backup**, local mode only |
| After restore | Reload the page |

---

## 3. Architecture

```
┌─────────────────────────────────┐
│  Settings → Backup tab          │
│  localBackup.ts (client)        │
└──────────────┬──────────────────┘
               │
     file API up│                 file API down
               │                         │
               ▼                         ▼
┌──────────────────────────┐   ┌─────────────────────────┐
│ GET  /api/local-backup   │   │ JSZip from localStorage │
│ POST /api/local-restore  │   │ JSON keys only          │
└────────────┬─────────────┘   └─────────────────────────┘
             │
             ▼
┌──────────────────────────┐
│  EasyInvoice/data/       │
│  *.json                  │
│  tax-uploads/            │
└──────────────────────────┘
```

When the file API is up, the Vite plugin is the source of truth for both backup and restore. After a successful file restore, the page reloads and existing hydrate copies the restored JSON into `localStorage`.

When the file API is down, backup and restore stay in the browser. Attachments are omitted, and the UI says the zip is JSON only.

### Zip layout

```
easyinvoice-backup-YYYY-MM-DD-HHmm.zip
  manifest.json
  data/
    documents.json
    businesses.json
    buyers.json
    line-items.json
    notes.json
    self-billed.json
    suppliers.json
    settings.json
    tax-profile.json
    tax-years.json
    tax-ledger.json
    tax-vault.json
    tax-books.json
    meta.json
    tax-uploads/          # present only when includesAttachments is true
      {YA}/{category}/...
```

Safety backups use the same layout and the filename `easyinvoice-safety-backup-YYYY-MM-DD-HHmm.zip`.

### Manifest

```ts
type LocalBackupManifest = {
  app: "EasyInvoice";
  kind: "local-backup";
  version: 1;
  createdAt: string; // ISO timestamp
  source: "file" | "browser";
  includesAttachments: boolean;
};
```

A zip is an EasyInvoice backup only when `manifest.json` matches this shape. Restore also requires every present JSON file under `data/` to parse. Together those files must form a valid local snapshot; missing JSON files are treated as the empty defaults the local data API already uses.

---

## 4. API

Local-only, served by the existing Vite middleware in development:

| Method | Path | Behavior |
|--------|------|----------|
| `GET` | `/api/local-backup` | Build a zip of current `data/` JSON and `tax-uploads/`. Return `application/zip` with `Content-Disposition` filename `easyinvoice-backup-YYYY-MM-DD-HHmm.zip`. `source` is `file`. `includesAttachments` is `true`. |
| `POST` | `/api/local-restore` | Accept the zip as the raw request body (`application/zip`). Validate, then replace `data/` JSON and `tax-uploads/`. Return `{ ok: true }`. |

### Restore replace rules

- JSON files in the zip overwrite the matching files in `data/`.
- Missing JSON files in an otherwise valid backup are written as the same empty defaults the local data API already uses.
- `tax-uploads/` is replaced as a whole:
  - If `includesAttachments` is `true`, the restored tree becomes the zip’s `data/tax-uploads/`.
  - If `includesAttachments` is `false`, `data/tax-uploads/` is cleared. A JSON-only backup represents a workspace with no stored attachments.

### Atomic restore

1. Read the zip into a temp directory under the OS temp folder or a sibling of `data/`.
2. Validate manifest, paths, JSON files, and vault files.
3. If validation fails, delete the temp directory and leave `data/` unchanged.
4. If validation succeeds, swap the restored tree into `data/`.
5. If the swap fails, restore the previous `data/` tree from a same-disk backup copy taken immediately before the swap, then return `500`.

### Constraints

- Localhost / Vite dev server only, same trust model as `/api/local-data`
- Reject a body that is not a zip, a zip that is not an EasyInvoice backup, or JSON that does not form a valid local snapshot, with `400`
- Reject path traversal (`..`, absolute paths, paths outside `data/`)
- Vault files in the zip must use the existing allowed types: PDF, JPG, JPEG, PNG, WEBP
- Reject a restore body larger than 512 MB with `413`
- Do not follow symlinks when packing or unpacking

---

## 5. Client behaviour

### Probe

The Backup tab uses the same file-API probe as local data hydrate (`isFileBackendActive()` after boot). It does not invent a second source of truth.

### Download backup

1. If the file API is active, `GET /api/local-backup` and save the response as a download.
2. If the file API is inactive, build a zip in the browser with JSZip:
   - Write `manifest.json` with `source: "browser"` and `includesAttachments: false`
   - Write each current `localStorage` snapshot field as the matching `data/*.json` file, using the same mapping as the local data snapshot
   - Omit `tax-uploads/`
3. Show a toast on success or failure.
4. When the zip is JSON only, the tab states that attachments were not included.

### Restore backup

1. User picks a `.zip` file.
2. Confirm: current local data will be replaced, and a safety backup will download first.
3. Download a safety backup of the current state using the same download path as **Download backup**. If the safety download fails, stop and leave current data unchanged.
4. If the file API is active, `POST /api/local-restore` with the chosen zip.
5. If the file API is inactive:
   - Unzip in the browser
   - Validate the manifest and JSON files
   - Write the snapshot into `localStorage` with the existing snapshot-to-browser mapping
   - If the zip contains attachments, restore the JSON and toast that attachments could not be written because the local file API is unavailable
6. On success, reload the page.
7. On failure after the safety backup downloaded, toast that restore failed and that the safety zip can be restored.

Buttons disable while a backup or restore is running.

### JSON mapping for browser backup

Browser backup uses `snapshotFromBrowserStorage` and writes:

| Snapshot field | Zip path |
|----------------|----------|
| `documents` | `data/documents.json` |
| `businesses` | `data/businesses.json` |
| `buyers` | `data/buyers.json` |
| `lineItems` | `data/line-items.json` |
| `notes` | `data/notes.json` |
| `selfBilled` | `data/self-billed.json` |
| `suppliers` | `data/suppliers.json` |
| `settings` | `data/settings.json` |
| `taxProfile` | `data/tax-profile.json` |
| `taxYears` | `data/tax-years.json` |
| `taxLedger` | `data/tax-ledger.json` |
| `taxVault` | `data/tax-vault.json` |
| `taxBooks` | `data/tax-books.json` |
| `meta` | `data/meta.json` |

`activeBusinessId` is stored in `meta.json`, matching the on-disk layout.

---

## 6. Settings UI

Local mode tabs become: **Defaults**, **Businesses**, **Saved catalog**, **Backup**.

The Backup tab contains:

- A short explanation that the zip is for disaster recovery and should be kept somewhere safe
- **Download backup**
- **Restore backup** with a file picker limited to `.zip`
- A note when the current runtime can only produce a JSON-only backup

Cloud mode Settings stays as it is today.

Copy uses the existing Settings visual language: white card, slate border, brand primary button, `sonner` toasts, `confirm()` before the destructive restore.

---

## 7. Components

| Piece | Role |
|-------|------|
| `apps/web/vite-plugin-local-data.ts` | Add backup and restore middleware next to the existing local data and tax upload APIs |
| `apps/web/src/lib/localBackup.ts` | Client download, browser zip fallback, restore, validation helpers |
| `apps/web/src/lib/localBackupManifest.ts` | Manifest type, parse, and validation (shared by plugin and client if practical) |
| `apps/web/src/pages/SettingsPage.tsx` | Backup tab, local mode only |
| `apps/web/src/lib/localBackup.test.ts` | Manifest, zip contents, path rejection, browser JSON backup |
| `README.md` | Local mode tips: backup and restore from Settings |

JSZip is already a dependency of `@easy-invoice/web`. The Vite plugin may use the same library to pack and unpack.

---

## 8. Error handling

| Error | Behavior |
|-------|----------|
| Backup API or zip build fails | Toast; current data unchanged |
| Safety backup download fails | Restore does not start; current data unchanged |
| User cancels confirm or file picker | No change |
| Zip is not an EasyInvoice backup | Toast; current data unchanged |
| Path traversal or disallowed vault file | Toast; current data unchanged |
| Restore body over 512 MB | `413`; current data unchanged |
| File restore swap fails | Roll back `data/`; toast; tell the user to restore the safety zip if the workspace looks wrong |
| Browser restore of a zip that includes attachments | JSON is restored; toast that attachments need the local file API |
| File API unavailable at restore of a file-source zip | Restore JSON into the browser; warn that attachments were not written |

---

## 9. Testing

- Unit: manifest accept / reject
- Unit: browser backup zip contains `manifest.json` and the JSON files, and omits `tax-uploads/`
- Unit: reject path traversal and unexpected vault extensions
- Unit: JSON-only restore mapping writes the browser keys
- Manual: with `pnpm dev`, download a backup, confirm the zip contains JSON and current vault files
- Manual: change or delete a document and a vault file, restore the backup, confirm both return after reload
- Manual: restore downloads a safety zip first
- Manual: invalid zip is rejected and current data stays
- Manual: cloud mode Settings has no Backup tab

---

## 10. Out of scope

- Encryption
- Cloud backup
- Scheduled backups
- Merge restore
- Folder picker / File System Access API
- Changing `.gitignore` (`/data/` stays ignored)
- Production static hosting of the Vite backup API

---

## 11. Success criteria

- Local mode Settings shows a Backup tab; cloud mode does not
- With `pnpm dev`, **Download backup** saves a zip that contains current JSON and `tax-uploads/` files
- With the file API down, **Download backup** still saves a JSON zip of browser records
- Restore asks for confirmation, downloads a safety backup, then replaces local data
- After restore and reload, documents, catalog, tax records, and vault files match the backup
- A bad zip does not change current data
- README local-mode tips mention backup and restore
