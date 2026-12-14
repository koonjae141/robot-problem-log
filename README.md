# Robot Problem Log

Web app (PWA) for logging robot problems on the Die Casting line (AL3 / ZN4), for phones and tablets.
UI in a "liquid glass" style. Successor to the Excel 2013 `.xlsm` Robot Gripping Problem Log.

## What it does

- Problem log: machine, model (material auto-filled), main/sub program, category, severity, downtime, alarm code, symptom, root cause, corrective/preventive action, assignee, due date, status (Open / In Progress / Waiting Verify / Closed), evaluation (OK / NG), change history.
- Photos: take with the camera or pick from the device, tag *before / after*, caption. Photos are shrunk to 1600 px JPEG with a 400 px thumbnail.
- Machines: add/edit with photo, line, robot brand/model, location, which part models it runs, Active/Inactive.
- Master data: part models + material, robot programs (model, main, sub, description), problem categories.
- Dashboard: open / in progress / closed this month / MTTR, machine cards, top repeated problems, latest logs.
- Export Excel (.xlsx, opens in Excel 2013): Problem_Log, Machine_Master, Part_Master, Program_Master.
- Import Excel (.xlsx / .xlsm): the old Robot Gripping Problem Log workbook (1_Problem_Log, 3_Part_Master, 4_Program_Master) or a file exported from the app. Shows a preview first; rows already in the app are skipped.
- Backup / import (.json with photos) to move data between devices (merge or replace).
- Installable (Add to Home Screen) and works offline.

## Where the data lives

Local-first: every save goes to the device (IndexedDB) first, so the app works offline.
When Supabase is set up, changes and photos sync automatically (on save, every 60 s, when back online), and every device sees the same data.
Newest change wins per record; deletes sync too.

### Supabase setup (once)

1. Create a project at https://supabase.com (free tier is fine).
2. SQL Editor → New query → paste [`supabase/schema.sql`](supabase/schema.sql) → Run. This creates the `records` table and the private `robot-photos` bucket.
3. Project Settings → API: copy the **Project URL** and the **anon public** key.
4. In the app: อื่นๆ / ตั้งค่า → ฐานข้อมูลออนไลน์ (Supabase) → paste both → ทดสอบและบันทึก.
5. For other phones/tablets: press **คัดลอกลิงก์ตั้งค่าเครื่องอื่น** and send the link inside the team; opening it connects that device.

The URL and key are stored on each device, never in this public repository. Anyone who has both can read and write the data, so share them only inside the team.

Without Supabase the data stays on the device only: download a backup regularly (Settings → ดาวน์โหลด Backup).
Set a device tag (Settings → รหัสอุปกรณ์, e.g. `T1`) on each device so Log Nos. made offline on two devices don't clash.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # output in dist/
```

## Deploy on Vercel

1. Sign in at https://vercel.com with GitHub.
2. Add New → Project → import this repository.
3. Framework preset: **Vite** (build `npm run build`, output `dist`). Deploy.
4. Open the `*.vercel.app` URL on the phone/tablet, then Add to Home Screen.

## Deploy on GitHub Pages (alternative)

The build uses relative paths and hash routing, so `dist/` works under any sub-path.
Use the workflow in `.github/workflows/pages.yml` and set Settings → Pages → Source: GitHub Actions
(GitHub Pages on a private repo needs a paid GitHub plan).

## Stack

React 19 + TypeScript + Vite, Dexie (IndexedDB), Supabase (Postgres + Storage) sync, SheetJS (xlsx export), vite-plugin-pwa, IBM Plex Sans Thai (bundled).
