# Planora v2 — Agile & Scrum Project Management

**Planora v2** adalah evolusi dari Planora v1 yang dirancang khusus agar ramah terhadap **SDLC Agile / Scrum**, tersinkronisasi penuh antara Frontend React/Vite dan Backend Express/PostgreSQL, serta siap deploy gratis dalam satu domain di **Vercel + Neon PostgreSQL**.

## Fitur Utama Agile & Scrum

### 1. Fondasi Kolaborasi (Full API Sync)
- Seluruh workspace (`projects`, `sprints`, `tasks`, `comments`, `checklist`, `attachments`, `activity_log`, `import_batches`) tersinkron ke backend API (`/api/workspace` dan REST endpoints).
- **Auto-Bootstrap PostgreSQL**: Saat `DATABASE_URL` tersedia (mis. Neon / Supabase), server otomatis membuat tabel (`CREATE TABLE IF NOT EXISTS`) dan mengisi data demo awal jika masih kosong.
- Tanpa `DATABASE_URL` di lokal, backend otomatis fallback ke JSON lokal (`server/data/users.json` & `server/data/workspace.json`).

### 2. Siklus Hidup Scrum (Sprint & Backlog)
- **Product Backlog & Sprint Planning**: Pisahkan item backlog dari sprint aktif/rencana, susun ranking prioritas (naik/turun), dan pindahkan item antar Backlog & Sprint.
- **Manajemen Sprint**: Buat Sprint (`planned`), atur **Sprint Goal** dan tanggal mulai/selesai, **Start Sprint** (maks. 1 sprint aktif per proyek), serta **Complete Sprint** dengan pemindahan otomatis (*carry-over*) item belum selesai ke Sprint berikutnya atau Product Backlog + catatan **Sprint Retrospective**.
- **Tipe Item & Story Points**: Mendukung `Epic`, `Story`, `Task`, `Bug`, dan `Spike` lengkap dengan estimasi **Story Points (Fibonacci: 1–21)**.
- **RBAC Agile (*Self-Organizing Team*)**: Role `member` (Dev/QA) kini dapat membuat item/bug baru, mengambil (*self-assign*) task yang `Unassigned`, memperbarui status, estimasi, checklist (*Definition of Done*), komentar, dan attachment.

### 3. Metrik & Kualitas Agile
- **Sprint Burndown Chart**: Grafik ideal vs sisa Story Points aktual per hari sprint.
- **Sprint Velocity Chart**: Perbandingan komitmen vs Story Points selesai per sprint.
- **Cycle Time & Lead Time**: Rata-rata durasi `In Progress → Done` dan `Created → Done`.
- **WIP Limit per Kolom**: Batas *Work In Progress* (`In Progress` & `In Review`) yang dapat dikonfigurasi per proyek dengan indikator peringatan visual.
- **Deteksi Blocked Otomatis**: Item dengan `dependencies` yang belum `Done` otomatis ditandai sebagai **Blocked** di Board, Backlog, Drawer, dan Report.

## Menjalankan di Lokal

```bash
npm install
npm run server
npm run dev
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:4000`

### Akun Demo
- **Admin:** `admin@planora.local` / `Admin123!`
- **Manager (PO / Scrum Master):** `manager@planora.local` / `Manager123!`
- **Member (Developer / QA):** `member@planora.local` / `Member123!`

## Deploy Gratis ke Vercel + Neon PostgreSQL

Repo ini sudah siap deploy langsung ke **Vercel (Hobby Plan — Gratis)** dalam satu domain:
- `vercel.json` mengarahkan `/api/*` ke `api/index.ts` (Express Serverless Function) dan rute lainnya ke SPA Vite (`dist/`).
- `server/index.ts` otomatis mengaktifkan `trust proxy`, CORS untuk `VERCEL_URL`, lazy initialization, dan auto-create tabel PostgreSQL.

### Langkah Singkat Deploy
1. Import repositori ini di [Vercel New Project](https://vercel.com/new) (Framework Preset: **Vite**, Build: `npm run build`, Output: `dist`).
2. Pasang integrasi gratis **Neon Postgres** dari [Vercel Marketplace](https://vercel.com/marketplace/neon) agar `DATABASE_URL` otomatis terisi.
3. Tambahkan Environment Variables berikut di **Settings → Environment Variables**:
   - `JWT_SECRET`: string acak panjang (wajib di production).
   - `CORS_ORIGINS`: URL produksi Vercel Anda (mis. `https://planora-v2.vercel.app`).
   - *(Opsional)* `VITE_API_URL`: kosongkan saja agar frontend otomatis memanggil `/api/...` di domain yang sama.
4. Klik **Redeploy** — tabel database dan akun demo akan otomatis dibuat saat request pertama masuk.

## Skrip Pengembangan

```bash
npm run lint     # Oxlint
npm test         # Vitest unit tests (date, import, scrum metrics)
npm run build    # TypeScript check + Vite production build
```
