import { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COMMODITY_META,
  COURIER_LABEL,
  SAMPLE_STATUS_LABEL,
  type SampleCourier,
  type SampleRequest,
  type SampleStatus,
  type SpiceCommodity,
} from '../types';
import {
  aiApi,
  ApiError,
  type AiParseSampleResponse,
  type SampleRequestPayload,
} from '../lib/api';
import { AlertBanner } from './AlertBanner';

interface SampleModalProps {
  open: boolean;
  editing: SampleRequest | null;
  onClose: () => void;
  onSave: (payload: SampleRequestPayload, id?: string) => Promise<void>;
}

const COMMODITIES: SpiceCommodity[] = ['NUTMEG', 'MACE', 'CLOVES', 'CINNAMON'];
const COURIERS: SampleCourier[] = ['PENDING', 'DHL', 'FEDEX'];
const STATUSES: SampleStatus[] = [
  'NEW_INQUIRY',
  'PREPARING',
  'DISPATCHED',
  'DELIVERED',
  'APPROVED',
  'REJECTED',
];

const EXAMPLE_BUYER_INQUIRY =
  "Hi Ryco Spices team, I'm Elena Rostova from Nordic Spice Imports AB in Stockholm, Sweden. Please contact me at elena@nordicspice.se or WhatsApp +46 70 555 1920. We would like to request a 500g sample of Whole Mace Grade A shipped via DHL Express. Our estimated monthly demand is around 800 kg. Please include COA and EU aflatoxin report.";

export function SampleModal({
  open,
  editing,
  onClose,
  onSave,
}: SampleModalProps) {
  const [buyerName, setBuyerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [country, setCountry] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [commodity, setCommodity] = useState<SpiceCommodity>('NUTMEG');
  const [grade, setGrade] = useState(COMMODITY_META.NUTMEG.grades[0]);
  const [sampleWeightGrams, setSampleWeightGrams] = useState('500');
  const [estMonthlyVolumeKg, setEstMonthlyVolumeKg] = useState('');
  const [courier, setCourier] = useState<SampleCourier>('PENDING');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [status, setStatus] = useState<SampleStatus>('NEW_INQUIRY');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(
    null,
  );

  // AI Assistant state (Human-in-the-loop: only populates draft, never auto-saves)
  const [aiRawText, setAiRawText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<{
    message: string;
    code?: string;
  } | null>(null);
  const [aiDraftResult, setAiDraftResult] =
    useState<AiParseSampleResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving && !aiLoading) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, aiLoading, onClose]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAiError(null);
    setAiDraftResult(null);
    setAiRawText('');

    if (editing) {
      setBuyerName(editing.buyerName);
      setCompanyName(editing.companyName);
      setCountry(editing.country);
      setBuyerEmail(editing.buyerEmail);
      setWhatsapp(editing.whatsapp || '');
      setCommodity(editing.commodity);
      setGrade(editing.grade);
      setSampleWeightGrams(String(editing.sampleWeightGrams));
      setEstMonthlyVolumeKg(
        editing.estMonthlyVolumeKg !== null
          ? String(editing.estMonthlyVolumeKg)
          : '',
      );
      setCourier(editing.courier);
      setTrackingNumber(editing.trackingNumber || '');
      setStatus(editing.status);
      setNotes(editing.notes || '');
    } else {
      setBuyerName('');
      setCompanyName('');
      setCountry('');
      setBuyerEmail('');
      setWhatsapp('');
      setCommodity('NUTMEG');
      setGrade(COMMODITY_META.NUTMEG.grades[0]);
      setSampleWeightGrams('500');
      setEstMonthlyVolumeKg('500');
      setCourier('PENDING');
      setTrackingNumber('');
      setStatus('NEW_INQUIRY');
      setNotes('');
    }
  }, [open, editing]);

  if (!open) return null;

  const meta = COMMODITY_META[commodity];

  function handleCommodityChange(next: SpiceCommodity) {
    setCommodity(next);
    if (!editing) {
      setGrade(COMMODITY_META[next].grades[0]);
    }
  }

  async function handleGenerateAiDraft() {
    setAiError(null);
    setAiDraftResult(null);

    if (aiRawText.trim().length < 10) {
      setAiError({
        message:
          'Tempelkan teks inquiry buyer minimal 10 karakter sebelum memanggil Asisten AI.',
        code: 'VALIDASI',
      });
      return;
    }

    setAiLoading(true);
    try {
      const result = await aiApi.parseSampleRequest(aiRawText.trim());
      const { draft } = result;

      // Human-in-the-loop: HANYA mengisi state form sebagai draf, TIDAK memanggil API simpan database.
      setBuyerName(draft.buyerName);
      setCompanyName(draft.companyName);
      setCountry(draft.country);
      setBuyerEmail(draft.buyerEmail);
      setWhatsapp(draft.whatsapp || '');
      setCommodity(draft.commodity);
      setGrade(draft.grade);
      setSampleWeightGrams(String(draft.sampleWeightGrams));
      setEstMonthlyVolumeKg(
        draft.estMonthlyVolumeKg !== null
          ? String(draft.estMonthlyVolumeKg)
          : '',
      );
      setCourier(draft.courier);
      setNotes(draft.notes || '');
      setAiDraftResult(result);
    } catch (err) {
      setAiError({
        message:
          err instanceof Error
            ? err.message
            : 'Gagal memproses teks menggunakan layanan AI.',
        code: err instanceof ApiError ? `HTTP ${err.status}` : 'ERROR',
      });
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave(
        {
          buyerName: buyerName.trim(),
          companyName: companyName.trim(),
          country: country.trim(),
          buyerEmail: buyerEmail.trim(),
          whatsapp: whatsapp.trim() || null,
          commodity,
          grade: grade.trim(),
          sampleWeightGrams: Number(sampleWeightGrams) || 500,
          estMonthlyVolumeKg:
            estMonthlyVolumeKg === '' ? null : Number(estMonthlyVolumeKg),
          courier,
          trackingNumber: trackingNumber.trim() || null,
          status,
          notes: notes.trim() || null,
        },
        editing?.id,
      );
      onClose();
    } catch (err) {
      setError({
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan data request sample.',
        code: err instanceof ApiError ? `HTTP ${err.status}` : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14200B]/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-backdrop"
      onClick={() => !saving && !aiLoading && onClose()}
    >
      <div
        className="bg-white w-full max-w-2xl rounded-2xl border border-[#2D5016]/18 modal-elevated max-h-[92vh] overflow-y-auto animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#2D5016]/12 bg-[#F8F6F0]">
          <div>
            <h2 className="font-heading text-xl font-bold text-[#2D5016]">
              {editing
                ? 'Perbarui Request Sample Buyer'
                : 'Catat Request Sample Baru'}
            </h2>
            <p className="text-xs text-[#5E6659] mt-0.5">
              Standar paket sampel Ryco Spices: 500g + Spec Sheet, kirim 3–5 hari
              kerja via DHL/FedEx.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E6659] hover:text-[#2D5016] hover:bg-[#2D5016]/10 transition-colors cursor-pointer"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* AI Assistant Panel (Human-in-the-loop Draft Generator) */}
          {!editing && (
            <div className="rounded-2xl border border-[#C9A959]/45 bg-gradient-to-br from-[#FBF8EE] to-[#F5F1E8] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#2D5016] text-[#E5C97B] flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#2D5016]">
                      Asisten AI · Ekstrak Draf dari Email / WhatsApp Buyer
                    </h3>
                    <p className="text-[11.5px] text-[#5E6659]">
                      Prinsip <strong>Human-in-the-Loop</strong>: AI hanya
                      mengisi draf form di bawah, tidak otomatis menyimpan ke
                      database.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-ai-example"
                  onClick={() => setAiRawText(EXAMPLE_BUYER_INQUIRY)}
                  className="text-[11.5px] font-semibold text-[#8B4513] hover:underline cursor-pointer"
                >
                  Isi Contoh Pesan Buyer
                </button>
              </div>

              <textarea
                id="ai-raw-text"
                rows={3}
                value={aiRawText}
                onChange={(e) => setAiRawText(e.target.value)}
                placeholder="Tempelkan email atau chat WhatsApp permintaan sampel dari buyer luar negeri di sini..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#2D5016]/22 bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#5E6659] tabular-nums">
                  {aiRawText.length} / 2000 karakter · Endpoint:{' '}
                  <code className="font-code text-[#8B4513]">
                    POST /api/ai/parse-sample-request
                  </code>
                </span>
                <button
                  type="button"
                  id="btn-ai-parse"
                  disabled={aiLoading}
                  onClick={handleGenerateAiDraft}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#8B4513] hover:bg-[#70360E] disabled:opacity-60 text-white text-xs font-semibold tracking-[0.04em] shadow-sm transition-all cursor-pointer"
                >
                  {aiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {aiLoading ? 'Menganalisis via OpenRouter...' : 'Buat Draf AI'}
                </button>
              </div>

              {aiError && (
                <AlertBanner
                  tone="error"
                  title="Layanan AI Tidak Tersedia — Lanjutkan Input Manual"
                  message={aiError.message}
                  codeBadge={aiError.code}
                  onDismiss={() => setAiError(null)}
                />
              )}

              {aiDraftResult && (
                <div
                  id="ai-draft-banner"
                  className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1.5 ${
                    aiDraftResult.promptInjectionDetected
                      ? 'bg-[#FCECE9] border-[#B43C24]/30 text-[#7A2717]'
                      : 'bg-[#EBF3E6] border-[#2D5016]/25 text-[#1F380F]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {aiDraftResult.promptInjectionDetected ? (
                      <ShieldAlert className="w-4 h-4 shrink-0 text-[#B43C24]" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#2D5016]" />
                    )}
                    <span>
                      {aiDraftResult.promptInjectionDetected
                        ? 'Pola Prompt Injection Dinetralkan oleh Normalizer Backend'
                        : `Draf AI berhasil diisi (${aiDraftResult.meta.provider} · ${aiDraftResult.meta.model})`}
                    </span>
                  </div>
                  <p className="leading-relaxed">
                    <strong>Status: DRAF (Belum Tersimpan).</strong> Periksa
                    kembali seluruh field di bawah, perbaiki jika perlu, lalu
                    klik <strong>Simpan Request Sample</strong> untuk menyimpan
                    ke PostgreSQL.
                  </p>
                  {aiDraftResult.warnings.length > 0 && (
                    <ul className="mt-1 space-y-1 pt-1 border-t border-current/15">
                      {aiDraftResult.warnings.map((w, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <AlertBanner
              tone="error"
              title="Gagal Menyimpan Request Sample"
              message={error.message}
              codeBadge={error.code}
              onDismiss={() => setError(null)}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Nama Buyer *
              </label>
              <input
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="John Smith"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Perusahaan *
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="European Spice Import GmbH"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Negara Tujuan *
              </label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Germany"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Email Buyer *
              </label>
              <input
                type="email"
                required
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="buyer@company.com"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                WhatsApp (opsional)
              </label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+49 170 1234567"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Komoditas Diminta *
              </label>
              <select
                value={commodity}
                onChange={(e) =>
                  handleCommodityChange(e.target.value as SpiceCommodity)
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              >
                {COMMODITIES.map((c) => (
                  <option key={c} value={c}>
                    {COMMODITY_META[c].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Grade Sample *
              </label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
              >
                {meta.grades.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                  Berat Sample (g)
                </label>
                <input
                  type="number"
                  min={50}
                  value={sampleWeightGrams}
                  onChange={(e) => setSampleWeightGrams(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                  Est. Vol (kg/bln)
                </label>
                <input
                  type="number"
                  min={1}
                  value={estMonthlyVolumeKg}
                  onChange={(e) => setEstMonthlyVolumeKg(e.target.value)}
                  placeholder="500"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Kurir Pengiriman
              </label>
              <select
                value={courier}
                onChange={(e) => setCourier(e.target.value as SampleCourier)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white"
              >
                {COURIERS.map((c) => (
                  <option key={c} value={c}>
                    {COURIER_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Nomor Resi / AWB
              </label>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="AWB-8842190341"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
                Status Tracking Sample
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SampleStatus)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {SAMPLE_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5E6659] mb-1.5">
              Catatan Spesifikasi / Feedback Buyer
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Target CIF Rotterdam, butuh COA & Phytosanitary..."
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#2D5016]/22 bg-[#FCFBF8] focus:bg-white focus:outline-none focus:border-[#2D5016] focus:ring-3 focus:ring-[#2D5016]/10 transition-all"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#2D5016]/12">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full border border-[#2D5016]/25 text-xs font-semibold text-[#2D5016] hover:bg-[#F8F6F0] transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              id="btn-save-sample"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#2D5016] hover:bg-[#1F380F] active:scale-[0.985] disabled:opacity-60 text-white text-xs font-semibold tracking-[0.06em] uppercase shadow-sm transition-all cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Menyimpan...' : 'Simpan Request Sample'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
