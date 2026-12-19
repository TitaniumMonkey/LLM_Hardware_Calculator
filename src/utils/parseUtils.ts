export interface ParsedModelRef {
  modelId: string;
  fileName?: string;
}

const HF_HOSTS = /^(?:www\.)?(?:huggingface\.co|hf\.co)\//i;

export function parseModelRef(input: string): ParsedModelRef {
  let value = input.trim();
  if (!value) {
    throw new Error('Enter a Hugging Face model ID or URL.');
  }

  value = value.replace(/^https?:\/\//i, '');
  value = value.replace(HF_HOSTS, '');
  value = value.replace(/^models\//i, '');
  value = value.split(/[?#]/)[0];

  const parts = value.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new Error('Could not parse a Hugging Face model ID from that input.');
  }

  const stop = new Set(['tree', 'blob', 'resolve', 'commit', 'discussions', 'blame']);
  const stopIndex = parts.findIndex((part) => stop.has(part.toLowerCase()));
  const idParts = stopIndex === -1 ? parts : parts.slice(0, stopIndex);
  const remainder = stopIndex === -1 ? [] : parts.slice(stopIndex + 1);

  let modelId: string;
  if (idParts.length >= 2) {
    modelId = `${idParts[0]}/${idParts[1]}`;
  } else {
    modelId = idParts[0];
  }

  if (!/^[\w.-]+(?:\/[\w.-]+)?$/.test(modelId)) {
    throw new Error(`Invalid Hugging Face model ID: ${modelId}`);
  }

  const fileName = remainder.find((part) => /\.(gguf|safetensors|bin)$/i.test(part));
  return { modelId, fileName };
}

export function parseParameterCount(text: string | undefined | null): number | null {
  if (!text) return null;
  const moe = text.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*([MBT])\b/i);
  if (moe) {
    // Name-only MoE sizes such as 8x7B are not a reliable total; skip this pattern.
    return null;
  }

  const matches = [...text.matchAll(/(\d+(?:\.\d+)?)\s*([MBT])(?:illion)?\b/gi)];
  if (matches.length === 0) return null;

  // Prefer the largest size token so names like Qwen3-30B-A3B use total, not active, parameters.
  let best: number | null = null;
  for (const match of matches) {
    const amount = parseFloat(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const unit = match[2].toUpperCase();
    const multiplier = unit === 'T' ? 1e12 : unit === 'B' ? 1e9 : 1e6;
    const value = Math.round(amount * multiplier);
    if (best === null || value > best) best = value;
  }
  return best;
}

export function parseActiveParameterCount(text: string | undefined | null): number | null {
  if (!text) return null;
  const match = text.match(/(?:^|[-_])A(\d+(?:\.\d+)?)B\b/i);
  if (!match) return null;
  return Math.round(parseFloat(match[1]) * 1e9);
}
