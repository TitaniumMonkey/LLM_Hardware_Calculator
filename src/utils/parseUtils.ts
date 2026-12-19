import { INPUT_LIMITS } from './securityUtils';

export interface ParsedModelRef {
  modelId: string;
  fileName?: string;
}

const HF_HOSTS = new Set(['huggingface.co', 'www.huggingface.co', 'hf.co', 'www.hf.co']);
const MODEL_ID_SEGMENT = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,94}[A-Za-z0-9])?$/;
const SAFE_WEIGHT_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.(gguf|safetensors|bin)$/i;
const STOP_SEGMENTS = new Set(['tree', 'blob', 'resolve', 'commit', 'discussions', 'blame']);

export function isValidHfModelId(modelId: string): boolean {
  if (!modelId || modelId.length > 193) return false;
  const parts = modelId.split('/');
  if (parts.length < 1 || parts.length > 2) return false;
  return parts.every((part) => MODEL_ID_SEGMENT.test(part));
}

function looksLikeUrl(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) || value.startsWith('//');
}

function looksLikeHfHostPath(value: string): boolean {
  return /^(?:www\.)?(?:huggingface\.co|hf\.co)\//i.test(value);
}

function pathFromUserInput(value: string): string {
  if (!looksLikeUrl(value) && !looksLikeHfHostPath(value)) {
    return value;
  }

  if (value.startsWith('//') || (looksLikeUrl(value) && !/^https?:\/\//i.test(value))) {
    throw new Error('Only Hugging Face model IDs and http(s) URLs are supported.');
  }

  let parsed: URL;
  try {
    parsed = new URL(value.includes('://') ? value : `https://${value}`);
  } catch {
    throw new Error('Could not parse a Hugging Face model ID from that input.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only Hugging Face model IDs and http(s) URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Hugging Face URLs must not include credentials.');
  }
  if (!HF_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Only huggingface.co and hf.co model URLs are supported.');
  }

  try {
    return decodeURIComponent(parsed.pathname);
  } catch {
    throw new Error('Could not parse a Hugging Face model ID from that input.');
  }
}

export function parseModelRef(input: string): ParsedModelRef {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Enter a Hugging Face model ID or URL.');
  }
  if (trimmed.length > INPUT_LIMITS.modelInputLength) {
    throw new Error('Model ID or URL is too long.');
  }

  let value = pathFromUserInput(trimmed);
  value = value.replace(/^\/+/, '');
  value = value.replace(/^models\//i, '');
  value = value.split(/[?#]/)[0];

  const parts = value.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new Error('Could not parse a Hugging Face model ID from that input.');
  }
  if (parts.some((part) => part === '.' || part === '..')) {
    throw new Error('Invalid Hugging Face model ID.');
  }

  const stopIndex = parts.findIndex((part) => STOP_SEGMENTS.has(part.toLowerCase()));
  const idParts = stopIndex === -1 ? parts : parts.slice(0, stopIndex);
  const remainder = stopIndex === -1 ? [] : parts.slice(stopIndex + 1);

  let modelId: string;
  if (idParts.length >= 2) {
    modelId = `${idParts[0]}/${idParts[1]}`;
  } else {
    modelId = idParts[0] ?? '';
  }

  if (!isValidHfModelId(modelId)) {
    throw new Error(`Invalid Hugging Face model ID: ${modelId}`);
  }

  const fileName = remainder.find((part) => SAFE_WEIGHT_FILE.test(part));
  return { modelId, fileName };
}

export function parseParameterCount(text: string | undefined | null): number | null {
  if (!text) return null;
  const clipped = text.slice(0, INPUT_LIMITS.displayTextLength);
  const moe = clipped.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*([MBT])\b/i);
  if (moe) {
    // Name-only MoE sizes such as 8x7B are not a reliable total; skip this pattern.
    return null;
  }

  const matches = [...clipped.matchAll(/(\d+(?:\.\d+)?)\s*([MBT])(?:illion)?\b/gi)];
  if (matches.length === 0) return null;

  // Prefer the largest size token so names like Qwen3-30B-A3B use total, not active, parameters.
  let best: number | null = null;
  for (const match of matches) {
    const amount = parseFloat(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const unit = match[2].toUpperCase();
    const multiplier = unit === 'T' ? 1e12 : unit === 'B' ? 1e9 : 1e6;
    const value = Math.round(amount * multiplier);
    if (!Number.isFinite(value) || value <= 0) continue;
    if (best === null || value > best) best = value;
  }
  return best;
}

export function parseActiveParameterCount(text: string | undefined | null): number | null {
  if (!text) return null;
  const match = text.slice(0, INPUT_LIMITS.displayTextLength).match(/(?:^|[-_])A(\d+(?:\.\d+)?)B\b/i);
  if (!match) return null;
  const value = Math.round(parseFloat(match[1]) * 1e9);
  return Number.isFinite(value) && value > 0 ? value : null;
}
