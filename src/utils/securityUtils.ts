export const INPUT_LIMITS = {
  modelInputLength: 512,
  apiKeyLength: 256,
  errorDetailLength: 240,
  displayTextLength: 200,
  apiJsonBytes: 8 * 1024 * 1024,
  configJsonBytes: 1 * 1024 * 1024,
  parameters: 1e14,
  contextLength: 16_777_216,
  hiddenSize: 1_048_576,
  numLayers: 4096,
  batchSize: 4096,
  heads: 4096,
  headDim: 65_536,
  kvRank: 65_536,
  experts: 100_000,
  bytes: 1e16,
} as const;

function stripControlChars(value: string): string {
  let cleaned = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    cleaned += code < 32 || code === 127 ? ' ' : char;
  }
  return cleaned;
}

export function clampPositiveNumber(value: unknown, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.min(value, max);
}

export function clampPositiveInt(value: unknown, max: number): number | undefined {
  const clamped = clampPositiveNumber(value, max);
  if (clamped === undefined) return undefined;
  return Math.min(Math.max(1, Math.floor(clamped)), max);
}

export function parseClampedInt(raw: string, max: number): number | undefined {
  if (!raw.trim()) return undefined;
  return clampPositiveInt(Number.parseInt(raw, 10), max);
}

export function parseClampedFloat(raw: string, max: number): number | undefined {
  if (!raw.trim()) return undefined;
  return clampPositiveNumber(Number.parseFloat(raw), max);
}

export function sanitizeDisplayText(value: unknown, maxLength: number = INPUT_LIMITS.displayTextLength): string {
  if (typeof value !== 'string') return '';
  return stripControlChars(value).replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizeErrorDetail(value: unknown): string {
  const text = sanitizeDisplayText(value, INPUT_LIMITS.errorDetailLength);
  return text || 'Unknown error';
}

export function sanitizeApiKey(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > INPUT_LIMITS.apiKeyLength || stripControlChars(trimmed) !== trimmed) {
    throw new Error('Hugging Face API key is invalid.');
  }
  return trimmed;
}

export function encodeHfModelPath(modelId: string): string {
  return modelId.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

export function isSafeRepoFilePath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!value || value.length > 512) return false;
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0')) return false;
  return !value.split('/').some((part) => part === '' || part === '.' || part === '..');
}

export async function readJsonLimited<T>(response: Response, maxBytes: number): Promise<T> {
  const lengthHeader = response.headers.get('content-length');
  if (lengthHeader) {
    const declared = Number(lengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error('Hugging Face response was too large to parse safely.');
    }
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new Error('Hugging Face response was too large to parse safely.');
  }

  const text = new TextDecoder().decode(buffer);
  return JSON.parse(text) as T;
}
