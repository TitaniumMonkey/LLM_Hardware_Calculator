import { AttentionKind, ModelData } from '../types/model';
import { inferAttentionKind } from './calculationUtils';
import {
  formatParameterCount,
  normalizeQuantization,
} from './quantization';
import {
  isValidHfModelId,
  parseActiveParameterCount,
  parseModelRef,
  parseParameterCount,
} from './parseUtils';
import {
  clampPositiveInt,
  clampPositiveNumber,
  encodeHfModelPath,
  INPUT_LIMITS,
  isSafeRepoFilePath,
  readJsonLimited,
  sanitizeApiKey,
  sanitizeDisplayText,
  sanitizeErrorDetail,
} from './securityUtils';

const HF_API = 'https://huggingface.co/api/models';
const DEFAULT_CONTEXT = 4096;
const PREFERRED_CONTEXT_CAP = 8192;

interface HfSibling {
  rfilename: string;
  size?: number;
}

interface HfModelInfo {
  id?: string;
  modelId?: string;
  pipeline_tag?: string;
  gated?: boolean | string;
  private?: boolean;
  license?: string;
  cardData?: Record<string, unknown>;
  config?: {
    architectures?: string[];
    model_type?: string;
    quantization_config?: {
      bits?: number;
      quant_method?: string;
    };
    num_experts_per_tok?: number;
  };
  safetensors?: {
    parameters?: Record<string, number>;
    total?: number;
    totalFileSize?: number;
  };
  gguf?: {
    total?: number;
    architecture?: string;
    context_length?: number;
    totalFileSize?: number;
  };
  siblings?: HfSibling[];
  usedStorage?: number;
}

interface HfConfigJson {
  architectures?: string[];
  model_type?: string;
  hidden_size?: number;
  n_embd?: number;
  d_model?: number;
  num_hidden_layers?: number;
  n_layer?: number;
  num_layers?: number;
  n_layers?: number;
  num_attention_heads?: number;
  n_head?: number;
  num_key_value_heads?: number;
  num_kv_heads?: number;
  multi_query?: boolean;
  head_dim?: number;
  max_position_embeddings?: number;
  max_sequence_length?: number;
  seq_length?: number;
  n_positions?: number;
  sliding_window?: number | null;
  kv_lora_rank?: number;
  qk_rope_head_dim?: number;
  num_local_experts?: number;
  num_experts?: number;
  n_routed_experts?: number;
  num_experts_per_tok?: number;
  torch_dtype?: string;
  quantization_config?: {
    bits?: number;
    quant_method?: string;
  };
  text_config?: HfConfigJson;
}

export class ModelExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelExtractError';
  }
}

function authHeaders(hfApiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = sanitizeApiKey(hfApiKey);
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function readErrorMessage(response: Response): Promise<string> {
  const headerMessage = response.headers.get('x-error-message');
  if (headerMessage) return sanitizeErrorDetail(headerMessage);
  try {
    const body = await readJsonLimited<{ error?: string }>(response, INPUT_LIMITS.configJsonBytes);
    if (body?.error) return sanitizeErrorDetail(body.error);
  } catch {
    // Ignore non-JSON or oversized error bodies.
  }
  return sanitizeErrorDetail(response.statusText || `HTTP ${response.status}`);
}

async function fetchModelInfo(modelId: string, hfApiKey?: string): Promise<HfModelInfo> {
  const response = await fetch(`${HF_API}/${encodeHfModelPath(modelId)}?blobs=true`, {
    headers: authHeaders(hfApiKey),
  });

  if (response.ok) {
    try {
      return await readJsonLimited<HfModelInfo>(response, INPUT_LIMITS.apiJsonBytes);
    } catch (err) {
      throw new ModelExtractError(
        err instanceof Error ? err.message : 'Could not parse Hugging Face model metadata.',
      );
    }
  }

  const detail = await readErrorMessage(response);
  if (response.status === 401 || response.status === 403) {
    if (/gated|restricted|authenticated|authorized/i.test(detail)) {
      throw new ModelExtractError(
        `Access to ${modelId} is gated or private. Provide a Hugging Face API key with permission to view it.`,
      );
    }
    throw new ModelExtractError(
      `Could not find model "${modelId}" on Hugging Face, or it requires an API key.`,
    );
  }
  if (response.status === 404) {
    throw new ModelExtractError(`Model "${modelId}" was not found on Hugging Face.`);
  }
  throw new ModelExtractError(`Hugging Face API error (${response.status}): ${detail}`);
}

async function fetchConfigJson(modelId: string, hfApiKey?: string): Promise<HfConfigJson | null> {
  if (!isValidHfModelId(modelId)) return null;
  const response = await fetch(`https://huggingface.co/${encodeHfModelPath(modelId)}/resolve/main/config.json`, {
    headers: authHeaders(hfApiKey),
  });
  if (!response.ok) return null;
  try {
    return await readJsonLimited<HfConfigJson>(response, INPUT_LIMITS.configJsonBytes);
  } catch {
    return null;
  }
}

function nestedConfig(config: HfConfigJson | null): HfConfigJson | null {
  if (!config) return null;
  if (config.hidden_size || config.num_hidden_layers || config.n_embd || config.d_model) {
    return config;
  }
  return config.text_config ?? config;
}

function baseModelId(info: HfModelInfo): string | null {
  const raw = info.cardData?.base_model;
  const candidate = typeof raw === 'string'
    ? raw
    : Array.isArray(raw) && typeof raw[0] === 'string'
      ? raw[0]
      : null;
  if (!candidate) return null;
  const trimmed = candidate.trim();
  return isValidHfModelId(trimmed) ? trimmed : null;
}

function licenseFrom(info: HfModelInfo): string {
  const cardLicense = info.cardData?.license;
  if (typeof cardLicense === 'string') {
    const sanitized = sanitizeDisplayText(cardLicense, 80);
    if (sanitized) return sanitized;
  }
  if (typeof info.license === 'string') {
    const sanitized = sanitizeDisplayText(info.license, 80);
    if (sanitized) return sanitized;
  }
  return 'Unknown';
}

function architectureFrom(info: HfModelInfo, config: HfConfigJson | null): string {
  const candidates = [
    config?.architectures?.[0],
    info.config?.architectures?.[0],
    config?.model_type,
    info.config?.model_type,
    info.gguf?.architecture,
    info.pipeline_tag,
  ];
  for (const candidate of candidates) {
    const sanitized = sanitizeDisplayText(candidate, 80);
    if (sanitized) return sanitized;
  }
  return 'Unknown';
}

function ggufFiles(info: HfModelInfo): HfSibling[] {
  return (info.siblings ?? []).filter((file) => (
    isSafeRepoFilePath(file.rfilename) && file.rfilename.toLowerCase().endsWith('.gguf')
  ));
}

function pickGgufFile(files: HfSibling[], requestedFile?: string): HfSibling | undefined {
  if (files.length === 0) return undefined;
  if (requestedFile) {
    const exact = files.find((file) => file.rfilename === requestedFile || file.rfilename.endsWith(`/${requestedFile}`));
    if (exact) return exact;
  }
  const preferred = ['Q4_K_M', 'Q4_K_S', 'Q4_0', 'Q5_K_M', 'Q8_0', 'Q6_K'];
  for (const quant of preferred) {
    const match = files.find((file) => file.rfilename.toUpperCase().includes(quant));
    if (match) return match;
  }
  return [...files].sort((a, b) => (a.size ?? 0) - (b.size ?? 0))[Math.floor(files.length / 2)];
}

function quantizationFromGgufName(fileName: string | undefined): string | null {
  if (!fileName) return null;
  const match = fileName.toUpperCase().match(/(IQ[1-4]_[A-Z0-9]+|Q[2-8](?:_K(?:_[SMLX]+)?)?|F16|BF16|F32)/);
  return match ? normalizeQuantization(match[1]) : 'GGUF';
}

function dominantSafetensorsDtype(parameters: Record<string, number> | undefined): string | null {
  if (!parameters || typeof parameters !== 'object') return null;
  let bestKey: string | null = null;
  let bestCount = -1;
  for (const [dtype, count] of Object.entries(parameters)) {
    if (typeof count !== 'number' || !Number.isFinite(count)) continue;
    if (count > bestCount) {
      bestKey = dtype;
      bestCount = count;
    }
  }
  return bestKey;
}

function detectQuantization(
  modelId: string,
  info: HfModelInfo,
  config: HfConfigJson | null,
  ggufFile?: HfSibling,
): string {
  const quantConfig = config?.quantization_config ?? info.config?.quantization_config;
  if (quantConfig?.quant_method && typeof quantConfig.quant_method === 'string') {
    const method = quantConfig.quant_method.toLowerCase();
    if (method.includes('gptq')) return 'GPTQ';
    if (method.includes('awq')) return 'AWQ';
    if (method.includes('fp8')) return 'FP8';
    if (method.includes('bitsandbytes')) {
      return quantConfig.bits === 8 ? 'INT8' : 'NF4';
    }
    if (quantConfig.bits === 8) return 'INT8';
    if (quantConfig.bits === 4) return 'INT4';
  }

  const fromName = `${modelId} ${ggufFile?.rfilename ?? ''}`.match(
    /(gptq|awq|gguf|fp8|bf16|fp16|fp32|int8|int4|q[2-8]_k(?:_[smlx]+)?|q[2-8]_0)/i,
  );
  if (ggufFile) {
    return quantizationFromGgufName(ggufFile.rfilename) ?? 'GGUF';
  }
  if (fromName) return normalizeQuantization(fromName[1]);

  const dominant = dominantSafetensorsDtype(info.safetensors?.parameters);
  if (dominant) {
    const normalized = normalizeQuantization(dominant);
    if (normalized !== 'I32' && normalized !== 'U32') return normalized;
  }

  if (typeof config?.torch_dtype === 'string') return normalizeQuantization(config.torch_dtype);
  return 'FP16';
}

function parameterCountFrom(
  modelId: string,
  info: HfModelInfo,
): { parameters: number; source: string } | null {
  const safetensorsTotal = clampPositiveNumber(info.safetensors?.total, INPUT_LIMITS.parameters);
  if (safetensorsTotal) {
    return { parameters: safetensorsTotal, source: 'safetensors' };
  }
  const ggufTotal = clampPositiveNumber(info.gguf?.total, INPUT_LIMITS.parameters);
  if (ggufTotal) {
    return { parameters: ggufTotal, source: 'gguf' };
  }

  const cardParams = info.cardData?.parameters;
  const cardNumber = clampPositiveNumber(cardParams, INPUT_LIMITS.parameters);
  if (cardNumber) {
    return { parameters: cardNumber, source: 'model card' };
  }
  if (typeof cardParams === 'string') {
    const parsed = parseParameterCount(cardParams);
    const clamped = clampPositiveNumber(parsed, INPUT_LIMITS.parameters);
    if (clamped) return { parameters: clamped, source: 'model card' };
  }

  const fromId = parseParameterCount(modelId);
  const clampedFromId = clampPositiveNumber(fromId, INPUT_LIMITS.parameters);
  if (clampedFromId) return { parameters: clampedFromId, source: 'model name' };
  return null;
}

function defaultContextLength(maxContext: number | undefined): number {
  if (!maxContext || maxContext <= 0) return DEFAULT_CONTEXT;
  return Math.min(maxContext, PREFERRED_CONTEXT_CAP);
}

function firstClampedInt(values: Array<number | undefined>, max: number): number | undefined {
  for (const value of values) {
    const clamped = clampPositiveInt(value, max);
    if (clamped !== undefined) return clamped;
  }
  return undefined;
}

function attentionFields(config: HfConfigJson | null): Pick<
  ModelData,
  | 'hiddenSize'
  | 'numLayers'
  | 'numAttentionHeads'
  | 'numKeyValueHeads'
  | 'headDim'
  | 'kvLoraRank'
  | 'qkRopeHeadDim'
  | 'attentionKind'
  | 'maxContextLength'
  | 'isMoE'
  | 'numExperts'
  | 'numExpertsPerTok'
> {
  if (!config) return { attentionKind: 'unknown' };

  const hiddenSize = firstClampedInt(
    [config.hidden_size, config.n_embd, config.d_model],
    INPUT_LIMITS.hiddenSize,
  );
  const numLayers = firstClampedInt(
    [config.num_hidden_layers, config.n_layer, config.num_layers, config.n_layers],
    INPUT_LIMITS.numLayers,
  );
  const numAttentionHeads = firstClampedInt(
    [config.num_attention_heads, config.n_head],
    INPUT_LIMITS.heads,
  );
  let numKeyValueHeads = firstClampedInt(
    [config.num_key_value_heads, config.num_kv_heads],
    INPUT_LIMITS.heads,
  );
  if (!numKeyValueHeads && config.multi_query && numAttentionHeads) {
    numKeyValueHeads = 1;
  }
  if (!numKeyValueHeads && numAttentionHeads) {
    numKeyValueHeads = numAttentionHeads;
  }

  const maxContextLength = firstClampedInt(
    [config.max_position_embeddings, config.max_sequence_length, config.seq_length, config.n_positions],
    INPUT_LIMITS.contextLength,
  );

  const numExperts = firstClampedInt(
    [config.num_local_experts, config.num_experts, config.n_routed_experts],
    INPUT_LIMITS.experts,
  );
  const fields = {
    hiddenSize,
    numLayers,
    numAttentionHeads,
    numKeyValueHeads,
    headDim: clampPositiveInt(config.head_dim, INPUT_LIMITS.headDim) ?? (
      hiddenSize && numAttentionHeads ? hiddenSize / numAttentionHeads : undefined
    ),
    kvLoraRank: clampPositiveInt(config.kv_lora_rank, INPUT_LIMITS.kvRank),
    qkRopeHeadDim: clampPositiveInt(config.qk_rope_head_dim, INPUT_LIMITS.kvRank),
    maxContextLength,
    isMoE: Boolean(numExperts && numExperts > 1),
    numExperts,
    numExpertsPerTok: clampPositiveInt(config.num_experts_per_tok, INPUT_LIMITS.experts),
  };

  return {
    ...fields,
    attentionKind: inferAttentionKind(fields) as AttentionKind,
  };
}

export async function extractModelInfo(url: string, hfApiKey?: string): Promise<ModelData> {
  const { modelId, fileName } = parseModelRef(url);
  const warnings: string[] = [];

  const info = await fetchModelInfo(modelId, hfApiKey);
  let config = nestedConfig(await fetchConfigJson(modelId, hfApiKey));
  if (!config?.hidden_size && !config?.n_embd && !config?.d_model) {
    const baseModel = baseModelId(info);
    if (baseModel && baseModel !== modelId) {
      const baseConfig = nestedConfig(await fetchConfigJson(baseModel, hfApiKey));
      if (baseConfig) config = baseConfig;
    }
  }
  if (!config?.hidden_size && !config?.n_embd && !config?.d_model) {
    warnings.push(
      info.gated
        ? 'Could not load config.json for this gated model. KV-cache math is using conservative defaults until architecture fields are available.'
        : 'Could not load a full config.json. KV-cache math is using conservative defaults.',
    );
  }

  const parsedParams = parameterCountFrom(modelId, info);
  if (!parsedParams) {
    throw new ModelExtractError(
      'Could not determine model parameter size from Hugging Face. Please enter the size manually.',
    );
  }

  const selectedGguf = pickGgufFile(ggufFiles(info), fileName);
  const quantization = detectQuantization(modelId, info, config, selectedGguf);
  const architecture = attentionFields(config);
  const maxContextLength = architecture.maxContextLength
    ?? clampPositiveInt(info.gguf?.context_length, INPUT_LIMITS.contextLength);
  const contextLength = defaultContextLength(maxContextLength);

  let weightBytes = clampPositiveNumber(info.safetensors?.totalFileSize, INPUT_LIMITS.bytes);
  let storageBytes = clampPositiveNumber(info.safetensors?.totalFileSize, INPUT_LIMITS.bytes);
  const ggufSize = clampPositiveNumber(selectedGguf?.size, INPUT_LIMITS.bytes);
  if (ggufSize) {
    weightBytes = ggufSize;
    storageBytes = ggufSize;
  } else if (!weightBytes) {
    const ggufTotalSize = clampPositiveNumber(info.gguf?.totalFileSize, INPUT_LIMITS.bytes);
    if (ggufTotalSize) {
      weightBytes = ggufTotalSize;
      storageBytes = ggufTotalSize;
    }
  }

  if (architecture.isMoE) {
    warnings.push(
      'Mixture-of-Experts models keep total weights in memory for typical GPU inference. Active parameters affect compute, not VRAM.',
    );
  }

  const activeFromName = parseActiveParameterCount(modelId);
  if (activeFromName && activeFromName < parsedParams.parameters) {
    warnings.push(
      `Name suggests about ${formatParameterCount(activeFromName)} active parameters; VRAM is based on the ${formatParameterCount(parsedParams.parameters)} total weights.`,
    );
  }

  if (parsedParams.source === 'model name') {
    warnings.push('Parameter count was inferred from the model name because Hub metadata did not include a total.');
  }

  const nameParts = modelId.split('/');
  const modelName = sanitizeDisplayText(nameParts.length > 1 ? nameParts[1] : modelId, 96) || modelId;

  return {
    id: modelId,
    name: modelName,
    huggingFaceUrl: `https://huggingface.co/${encodeHfModelPath(modelId)}`,
    parameters: parsedParams.parameters,
    parametersFormatted: formatParameterCount(parsedParams.parameters),
    quantization,
    nativeQuantization: quantization,
    architecture: architectureFrom(info, config),
    contextLength,
    maxContextLength,
    hiddenSize: architecture.hiddenSize,
    numLayers: architecture.numLayers,
    batchSize: 1,
    numAttentionHeads: architecture.numAttentionHeads,
    numKeyValueHeads: architecture.numKeyValueHeads,
    headDim: architecture.headDim,
    kvLoraRank: architecture.kvLoraRank,
    qkRopeHeadDim: architecture.qkRopeHeadDim,
    attentionKind: architecture.attentionKind,
    kvCacheQuantization: 'FP16',
    weightBytes,
    storageBytes,
    isMoE: architecture.isMoE,
    numExperts: architecture.numExperts,
    numExpertsPerTok: architecture.numExpertsPerTok ?? clampPositiveInt(info.config?.num_experts_per_tok, INPUT_LIMITS.experts),
    license: licenseFrom(info),
    warnings,
  };
}
