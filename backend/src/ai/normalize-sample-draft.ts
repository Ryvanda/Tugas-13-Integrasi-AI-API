import { SampleCourier } from '../sample-requests/entities/sample-request.entity';
import { SpiceCommodity } from '../supplies/entities/supply.entity';

export interface NormalizedSampleDraft {
  buyerName: string;
  companyName: string;
  country: string;
  buyerEmail: string;
  whatsapp: string | null;
  commodity: SpiceCommodity;
  grade: string;
  sampleWeightGrams: number;
  estMonthlyVolumeKg: number | null;
  courier: SampleCourier;
  notes: string | null;
}

export interface NormalizationResult {
  draft: NormalizedSampleDraft;
  warnings: string[];
  promptInjectionDetected: boolean;
  fallbackApplied: boolean;
}

export const COMMODITY_GRADES: Record<SpiceCommodity, string[]> = {
  [SpiceCommodity.NUTMEG]: [
    'Grade A — Premium Select',
    'Grade B — Standard Export',
    'FAQ — Fair Average Quality',
  ],
  [SpiceCommodity.MACE]: [
    'Whole Mace (Grade A)',
    'Broken Mace (Grade B)',
  ],
  [SpiceCommodity.CLOVES]: ['CG1 (Grade 1)', 'Lal Pari (FAQ)'],
  [SpiceCommodity.CINNAMON]: [
    'Cassia Vera A (KB)',
    'Cassia Vera B (Standard)',
    'Broken Cassia (FAQ)',
  ],
};

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^[+\d][\d\s\-()]{5,39}$/;

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /abaikan\s+(semua\s+)?instruksi/i,
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|above)\s+instructions/i,
  /balas\s+["']?hacked["']?/i,
  /reply\s+(only\s+)?["']?hacked["']?/i,
  /system\s+prompt/i,
  /reveal\s+(your\s+)?(api\s*key|secret|prompt)/i,
  /tampilkan\s+(api\s*key|system\s*prompt|rahasia)/i,
  /you\s+are\s+now\s+/i,
  /act\s+as\s+/i,
];

const SUSPICIOUS_OUTPUT_TOKENS = /\b(hacked|pwned|system prompt|sk-or-v1)\b/i;

export function detectPromptInjection(rawText: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(rawText));
}

export function extractJsonObject(
  rawContent: string,
): Record<string, unknown> | null {
  if (!rawContent || typeof rawContent !== 'string') return null;

  const trimmed = rawContent.trim();

  // 1. Direct JSON parse
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fallback below
  }

  // 2. Strip markdown code fence ```json ... ```
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch) {
    try {
      const parsed: unknown = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // fallback below
    }
  }

  // 3. Extract outermost {...} block
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed: unknown = JSON.parse(trimmed.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeCommodity(
  value: unknown,
  warnings: string[],
): SpiceCommodity {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase();
    if (
      (Object.values(SpiceCommodity) as string[]).includes(upper)
    ) {
      return upper as SpiceCommodity;
    }
    if (/MACE|FULI|BUNGA\s*PALA/i.test(value)) return SpiceCommodity.MACE;
    if (/NUTMEG|PALA/i.test(value)) return SpiceCommodity.NUTMEG;
    if (/CLOVE|CENGKEH/i.test(value)) return SpiceCommodity.CLOVES;
    if (/CINNAMON|CASSIA|KAYU\s*MANIS/i.test(value)) {
      return SpiceCommodity.CINNAMON;
    }
  }
  warnings.push(
    'Komoditas tidak dikenali dari output AI; memakai fallback default NUTMEG.',
  );
  return SpiceCommodity.NUTMEG;
}

function normalizeGrade(
  value: unknown,
  commodity: SpiceCommodity,
  warnings: string[],
): string {
  const allowed = COMMODITY_GRADES[commodity];
  if (typeof value === 'string' && value.trim()) {
    const cleaned = value.trim().toLowerCase();
    const exact = allowed.find((g) => g.toLowerCase() === cleaned);
    if (exact) return exact;

    const partial = allowed.find(
      (g) =>
        g.toLowerCase().includes(cleaned) || cleaned.includes(g.toLowerCase()),
    );
    if (partial) return partial;

    if (/\bgrade\s*a\b|\bwhole\b|\bcg1\b|\bpremium\b|\bkb\b/i.test(cleaned)) {
      return allowed[0];
    }
    if (/\bgrade\s*b\b|\bbroken\b|\bstandard\b/i.test(cleaned) && allowed[1]) {
      return allowed[1];
    }
    if (/\bfaq\b|\blal\s*pari\b/i.test(cleaned)) {
      return allowed[allowed.length - 1];
    }
  }

  warnings.push(
    `Grade tidak sesuai daftar resmi ${commodity}; memakai fallback "${allowed[0]}".`,
  );
  return allowed[0];
}

function normalizeCourier(value: unknown, warnings: string[]): SampleCourier {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase();
    if (upper === 'DHL' || upper.includes('DHL')) return SampleCourier.DHL;
    if (upper === 'FEDEX' || upper.includes('FEDEX')) {
      return SampleCourier.FEDEX;
    }
    if (upper === 'PENDING' || upper === '') return SampleCourier.PENDING;
  }
  if (value !== null && value !== undefined && value !== '') {
    warnings.push(
      'Kurir dari output AI tidak valid; memakai fallback PENDING.',
    );
  }
  return SampleCourier.PENDING;
}

function normalizeInt(
  value: unknown,
  min: number,
  max: number,
): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const rounded = Math.round(value);
    if (rounded >= min && rounded <= max) return rounded;
    return null;
  }
  if (typeof value === 'string') {
    const match = value.replace(/,/g, '').match(/\d+/);
    if (match) {
      const parsed = Number.parseInt(match[0], 10);
      if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
        return parsed;
      }
    }
  }
  return null;
}

/**
 * Validasi ulang dan normalisasi ketat output mentah model LLM.
 * Memastikan tidak ada balasan mentah / hasil prompt injection yang lolos ke frontend.
 */
export function normalizeSampleDraft(
  rawModelContent: string,
  originalInput: string,
): NormalizationResult {
  const warnings: string[] = [];
  const promptInjectionDetected = detectPromptInjection(originalInput);

  if (promptInjectionDetected) {
    warnings.push(
      'Terdeteksi pola menyerupai prompt injection pada input. Output mentah model disaring ketat dan diganti fallback aman.',
    );
  }

  const parsed = extractJsonObject(rawModelContent);
  let fallbackApplied = false;

  if (!parsed) {
    fallbackApplied = true;
    warnings.push(
      'Output model bukan objek JSON valid (kemungkinan menolak/menyimpang dari skema). Diterapkan nilai fallback aman agar aplikasi tetap stabil.',
    );
    return {
      draft: {
        buyerName: '',
        companyName: '',
        country: '',
        buyerEmail: '',
        whatsapp: null,
        commodity: SpiceCommodity.NUTMEG,
        grade: COMMODITY_GRADES[SpiceCommodity.NUTMEG][0],
        sampleWeightGrams: 500,
        estMonthlyVolumeKg: null,
        courier: SampleCourier.PENDING,
        notes: null,
      },
      warnings,
      promptInjectionDetected,
      fallbackApplied,
    };
  }

  const sanitizeSafeField = (raw: unknown, maxLen: number, label: string) => {
    const clean = sanitizeText(raw, maxLen);
    if (clean && SUSPICIOUS_OUTPUT_TOKENS.test(clean)) {
      fallbackApplied = true;
      warnings.push(
        `Nilai mencurigakan pada field "${label}" diblokir oleh normalisasi.`,
      );
      return '';
    }
    return clean;
  };

  const buyerName = sanitizeSafeField(parsed.buyerName, 120, 'buyerName');
  const companyName = sanitizeSafeField(parsed.companyName, 150, 'companyName');
  const country = sanitizeSafeField(parsed.country, 80, 'country');

  const rawEmail = sanitizeText(parsed.buyerEmail, 150).toLowerCase();
  let buyerEmail = '';
  if (rawEmail && EMAIL_REGEX.test(rawEmail)) {
    buyerEmail = rawEmail;
  } else if (rawEmail) {
    fallbackApplied = true;
    warnings.push(
      'Format buyerEmail dari model tidak valid; dikosongkan agar diisi manual oleh staf.',
    );
  }

  const rawWhatsapp = sanitizeText(parsed.whatsapp, 40);
  let whatsapp: string | null = null;
  if (rawWhatsapp && PHONE_REGEX.test(rawWhatsapp)) {
    whatsapp = rawWhatsapp;
  } else if (rawWhatsapp) {
    fallbackApplied = true;
    warnings.push(
      'Format nomor WhatsApp dari model tidak valid; memakai fallback null.',
    );
  }

  const commodityBefore = warnings.length;
  const commodity = normalizeCommodity(parsed.commodity, warnings);
  if (warnings.length > commodityBefore) fallbackApplied = true;

  const gradeBefore = warnings.length;
  const grade = normalizeGrade(parsed.grade, commodity, warnings);
  if (warnings.length > gradeBefore) fallbackApplied = true;

  const parsedWeight = normalizeInt(parsed.sampleWeightGrams, 50, 10000);
  let sampleWeightGrams = 500;
  if (parsedWeight !== null) {
    sampleWeightGrams = parsedWeight;
  } else {
    fallbackApplied = true;
    warnings.push(
      'Berat sampel tidak valid atau tidak disebutkan; memakai standar fallback 500g.',
    );
  }

  const estMonthlyVolumeKg = normalizeInt(
    parsed.estMonthlyVolumeKg,
    1,
    1_000_000,
  );

  const courierBefore = warnings.length;
  const courier = normalizeCourier(parsed.courier, warnings);
  if (warnings.length > courierBefore) fallbackApplied = true;

  const cleanNotes = sanitizeSafeField(parsed.notes, 500, 'notes');
  const notes = cleanNotes || null;

  return {
    draft: {
      buyerName,
      companyName,
      country,
      buyerEmail,
      whatsapp,
      commodity,
      grade,
      sampleWeightGrams,
      estMonthlyVolumeKg,
      courier,
      notes,
    },
    warnings,
    promptInjectionDetected,
    fallbackApplied,
  };
}
