# Rancangan Arsitektur Fitur AI — Ryco Spices Internal Operations Portal (Pekan 13)

Dokumen ini disusun **sebelum implementasi kode** sesuai ketentuan Pekan 13: menetapkan arsitektur end-to-end, *trust boundary*, penempatan kredensial API key, transformasi input bebas menjadi output terstruktur, serta prinsip *human-in-the-loop*.

---

## 1. Masalah Bisnis & Transformasi Input → Output Terstruktur

Pada operasional ekspor **Ryco Spices**, permintaan sampel dari importir luar negeri sering masuk sebagai **teks tidak terstruktur** (email bisnis, pesan WhatsApp, atau catatan dari formulir kontak). Staf Export Sales sebelumnya harus menyalin manual 10+ field ke form **Catat Request Sample Baru**.

### Input Pengguna (Unstructured Text)
Teks bebas (10–2.000 karakter) berisi pesan inquiry buyer, contoh:
> *"Hi Ryco Spices, I'm Elena Rostova from Nordic Spice Imports AB in Stockholm, Sweden. Please reach me at elena@nordicspice.se or WhatsApp +46 70 555 1920. We want to request a 500g sample of Whole Mace Grade A via DHL Express. Estimated demand is around 800 kg per month. Need COA and EU aflatoxin test report."*

### Output Terstruktur (Normalized Sample Request Draft)
AI (OpenRouter LLM) diminta mengekstrak teks menjadi JSON, lalu divalidasi ulang dan dinormalisasi oleh fungsi `normalizeSampleDraft()` di backend menjadi kontrak terstruktur berikut:

| Field | Tipe | Aturan Validasi & Fallback (`normalizeSampleDraft()`) |
| :--- | :--- | :--- |
| `buyerName` | `string` | Trim, hapus karakter kontrol/HTML, maks 120 char; fallback `""` |
| `companyName` | `string` | Trim, sanitasi, maks 150 char; fallback `""` |
| `country` | `string` | Trim, sanitasi, maks 80 char; fallback `""` |
| `buyerEmail` | `string` | Wajib lolos regex email valid, maks 150 char; fallback `""` |
| `whatsapp` | `string \| null` | Hanya digit/spasi/`+`/`-`/`()`, maks 40 char; fallback `null` |
| `commodity` | `SpiceCommodity` | Whitelist ketat: `NUTMEG \| MACE \| CLOVES \| CINNAMON`; fallback `'NUTMEG'` |
| `grade` | `string` | Whitelist grade resmi sesuai `commodity` (dari `COMMODITY_META`); fallback grade pertama komoditas tersebut |
| `sampleWeightGrams` | `number` | Integer dalam rentang `50..10000`; fallback `500` |
| `estMonthlyVolumeKg` | `number \| null` | Integer dalam rentang `1..1000000`; fallback `null` |
| `courier` | `SampleCourier` | Whitelist ketat: `PENDING \| DHL \| FEDEX`; fallback `'PENDING'` |
| `notes` | `string \| null` | Sanitasi teks & netralisasi tag/markup, maks 500 char; fallback `null` |
| `warnings` | `string[]` | Catatan field yang memakai fallback atau indikasi *prompt injection* |

---

## 2. Diagram Arsitektur & Trust Boundary

```mermaid
flowchart LR
    subgraph TB1["UNTRUSTED ZONE — Browser (Frontend React + Vite)"]
        U["Staf Export Sales\n(Human-in-the-Loop)"]
        UI["SampleModal.tsx\n1. Input teks bebas buyer\n2. Terima Draf AI (tidak auto-save)\n3. Review & klik Simpan"]
        U --> UI
    end

    subgraph TB2["TRUSTED APPLICATION ZONE — Backend NestJS (Port 3000)"]
        G["JwtAuthGuard + ThrottlerGuard\n(Verifikasi JWT Bearer + Rate Limit)"]
        DTO["ValidationPipe + ParseSampleRequestDto\n(Min 10, Max 2000 char, whitelist)"]
        SVC["AiService\n- Baca OPENROUTER_API_KEY dari .env\n- System prompt + delimiter anti-injection\n- Timeout 20s & Error Mapping"]
        NORM["normalizeSampleDraft()\n- Whitelist enum komoditas, grade, kurir\n- Validasi email, range angka, panjang string\n- Fallback aman & deteksi prompt injection"]
        DB[("PostgreSQL\nryco_ops_db\n(Hanya ditulis saat user\nklik Simpan -> POST /api/sample-requests)")]
        G --> DTO --> SVC --> NORM
    end

    subgraph TB3["EXTERNAL UNTRUSTED AI ZONE — Third-Party LLM"]
        OR["OpenRouter API\nPOST https://openrouter.ai/api/v1/chat/completions\nModel: openrouter/free"]
    end

    UI -- "1. POST /api/ai/parse-sample-request\nHeader: Authorization: Bearer <JWT>\nBody: { rawText }" --> G
    SVC -- "2. HTTPS + Authorization: Bearer $OPENROUTER_API_KEY\n(API Key HANYA di server)" --> OR
    OR -- "3. Raw LLM JSON / Text Output\n(Diperlakukan sebagai UNTRUSTED!)" --> SVC
    NORM -- "4. HTTP 200 { draft, warnings, meta }\n(Hanya mengisi state form sebagai Draf)" --> UI
    UI -. "5. Setelah staf review & klik Simpan:\nPOST /api/sample-requests" .-> DB
```

### Penjelasan 2 Trust Boundary Utama
1. **Trust Boundary 1 — Browser (Frontend) ↔ Backend NestJS (`/api/ai/parse-sample-request`)**:
   - Semua permintaan dari browser dianggap *untrusted*. Backend memaksa autentikasi **JWT (`JwtAuthGuard`)**, membatasi laju permintaan (**`@Throttle`** — 15 req/menit per IP), serta memvalidasi payload input via **`ParseSampleRequestDto` + global `ValidationPipe`**.
   - **`OPENROUTER_API_KEY`** disimpan eksklusif di file `backend/.env` (dibaca via `ConfigService` di `AiService`) dan **tidak pernah dikirim atau direferensikan** di kode frontend maupun response API.
2. **Trust Boundary 2 — Backend NestJS ↔ OpenRouter API (Provider AI Eksternal)**:
   - Balasan dari model LLM eksternal dianggap **untrusted output** karena LLM dapat berhalusinasi, mengeluarkan format non-JSON, atau terpengaruh *prompt injection* dari teks buyer.
   - Oleh karena itu, seluruh balasan mentah dari OpenRouter **wajib melewati fungsi `normalizeSampleDraft()`** di backend sebelum dikembalikan ke frontend, dan **tidak pernah langsung ditulis ke database PostgreSQL** (*human-in-the-loop*).

