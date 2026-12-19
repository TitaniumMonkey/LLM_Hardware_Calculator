const DTYPE_BYTES: Record<string, number> = {
  F64: 8,
  F32: 4,
  FP32: 4,
  FLOAT32: 4,
  F16: 2,
  FP16: 2,
  FLOAT16: 2,
  BF16: 2,
  BFLOAT16: 2,
  F8: 1,
  FP8: 1,
  F8_E4M3: 1,
  F8_E5M2: 1,
  I8: 1,
  INT8: 1,
  U8: 1,
  Q8: 1,
  Q8_0: 1.0625,
  I4: 0.5,
  INT4: 0.5,
  U4: 0.5,
  NF4: 0.5,
  FP4: 0.5,
  GPTQ: 0.5,
  AWQ: 0.5,
  GGUF: 0.5,
  Q4_K_M: 0.606,
  Q4_K_S: 0.57,
  Q4_0: 0.5625,
  Q5_K_M: 0.711,
  Q5_K_S: 0.69,
  Q5_0: 0.6875,
  Q6_K: 0.82,
  Q3_K_M: 0.49,
  Q3_K_S: 0.43,
  Q2_K: 0.328,
};

const ALIASES: Record<string, string> = {
  F32: 'FP32',
  FLOAT32: 'FP32',
  FP32: 'FP32',
  F16: 'FP16',
  FLOAT16: 'FP16',
  FP16: 'FP16',
  BF16: 'BF16',
  BFLOAT16: 'BF16',
  F8: 'FP8',
  FP8: 'FP8',
  F8_E4M3: 'FP8',
  F8_E5M2: 'FP8',
  E4M3: 'FP8',
  I8: 'INT8',
  U8: 'INT8',
  INT8: 'INT8',
  Q8: 'Q8_0',
  Q8_0: 'Q8_0',
  I4: 'INT4',
  U4: 'INT4',
  INT4: 'INT4',
  NF4: 'NF4',
  FP4: 'INT4',
  GPTQ: 'GPTQ',
  AWQ: 'AWQ',
  GGUF: 'GGUF',
};

export function normalizeQuantization(value: string | undefined | null): string {
  if (!value) return 'FP16';
  const raw = value.trim().toUpperCase().replace(/-/g, '_');
  if (ALIASES[raw]) return ALIASES[raw];
  if (DTYPE_BYTES[raw] !== undefined) return raw;
  if (raw.includes('GPTQ')) return 'GPTQ';
  if (raw.includes('AWQ')) return 'AWQ';
  if (raw.includes('FP8') || raw.includes('F8')) return 'FP8';
  if (raw.includes('BF16')) return 'BF16';
  if (raw.includes('FP16') || raw.includes('F16')) return 'FP16';
  if (raw.includes('FP32') || raw.includes('F32')) return 'FP32';
  if (raw.includes('INT8') || raw.includes('8BIT') || raw.includes('8_BIT')) return 'INT8';
  if (raw.includes('INT4') || raw.includes('4BIT') || raw.includes('4_BIT')) return 'INT4';
  const gguf = raw.match(/Q[2-8](?:_K(?:_[SMLX]+)?)?(?:_\d)?/);
  if (gguf) return gguf[0];
  return raw;
}

export function bytesPerParameter(quantization: string | undefined | null): number {
  const normalized = normalizeQuantization(quantization);
  if (DTYPE_BYTES[normalized] !== undefined) return DTYPE_BYTES[normalized];
  if (normalized.startsWith('Q2')) return 0.33;
  if (normalized.startsWith('Q3')) return 0.49;
  if (normalized.startsWith('Q4')) return 0.58;
  if (normalized.startsWith('Q5')) return 0.70;
  if (normalized.startsWith('Q6')) return 0.82;
  if (normalized.startsWith('Q8')) return 1.06;
  if (normalized.startsWith('IQ2')) return 0.30;
  if (normalized.startsWith('IQ3')) return 0.43;
  if (normalized.startsWith('IQ4')) return 0.53;
  return 2;
}

export function dtypeBytes(dtype: string): number | null {
  const key = dtype.trim().toUpperCase();
  if (key === 'I32' || key === 'U32' || key === 'I16') {
    // Packed quantized weights are often reported as I32 logical tensors.
    return null;
  }
  return DTYPE_BYTES[key] ?? DTYPE_BYTES[normalizeQuantization(key)] ?? null;
}

export function formatParameterCount(parameters: number): string {
  if (parameters >= 1e12) return `${(parameters / 1e12).toFixed(2)}T`;
  if (parameters >= 1e9) return `${(parameters / 1e9).toFixed(2)}B`;
  if (parameters >= 1e6) return `${(parameters / 1e6).toFixed(2)}M`;
  if (parameters >= 1e3) return `${(parameters / 1e3).toFixed(2)}K`;
  return String(parameters);
}

export const WEIGHT_QUANT_OPTIONS = [
  'FP32',
  'FP16',
  'BF16',
  'FP8',
  'INT8',
  'INT4',
  'GPTQ',
  'AWQ',
  'Q4_K_M',
  'Q5_K_M',
  'Q8_0',
] as const;

export const KV_QUANT_OPTIONS = ['FP16', 'FP8', 'INT8', 'INT4'] as const;
