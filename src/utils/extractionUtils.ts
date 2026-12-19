import { AttentionKind, ModelData } from '../types/model';
import { inferAttentionKind } from './calculationUtils';
import {
  formatParameterCount,
  normalizeQuantization,
} from './quantization';
import {
  parseActiveParameterCount,
  parseModelRef,
  parseParameterCount,
} from './parseUtils';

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
  if (hfApiKey?.trim()) {
    headers.Authorization = `Bearer ${hfApiKey.trim()}`;
  }
  return headers;
}

async function readErrorMessage(response: Response): Promise<string> {
  const headerMessage = response.headers.get('x-error-message');
  if (headerMessage) return headerMessage;
  try {
    const body = await response.json() as { error?: string };
    if (body?.error) return body.error;
  } catch {
    // Ignore non-JSON error bodies.
  }
  return response.statusText || `HTTP ${response.status}`;
}

async function fetchModelInfo(modelId: string, hfApiKey?: string): Promise<HfModelInfo> {
  const response = await fetch(`${HF_API}/${modelId}?blobs=true`, {
    headers: authHeaders(hfApiKey),
  });

  if (response.ok) {
    return await response.json() as HfModelInfo;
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
  const response = await fetch(`https://huggingface.co/${modelId}/resolve/main/config.json`, {
    headers: authHeaders(hfApiKey),
  });
  if (!response.ok) return null;
  try {
    return await response.json() as HfConfigJson;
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
  if (typeof raw === 'string' && raw.includes('/')) return raw;
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].includes('/')) return raw[0];
  return null;
}

function licenseFrom(info: HfModelInfo): string {
  const cardLicense = info.cardData?.license;
  if (typeof cardLicense === 'string' && cardLicense.trim()) return cardLicense;
  if (typeof info.license === 'string' && info.license.trim()) return info.license;
  return 'Unknown';
}

function architectureFrom(info: HfModelInfo, config: HfConfigJson | null): string {
  if (config?.architectures?.[0]) return config.architectures[0];
  if (info.config?.architectures?.[0]) return info.config.architectures[0];
  if (config?.model_type) return config.model_type;
  if (info.config?.model_type) return info.config.model_type;
  if (info.gguf?.architecture) return info.gguf.architecture;
  if (info.pipeline_tag) return info.pipeline_tag;
  return 'Unknown';
}

function ggufFiles(info: HfModelInfo): HfSibling[] {
  return (info.siblings ?? []).filter((file) => file.rfilename.toLowerCase().endsWith('.gguf'));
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
  if (!parameters) return null;
  let bestKey: string | null = null;
  let bestCount = -1;
  for (const [dtype, count] of Object.entries(parameters)) {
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
  if (quantConfig?.quant_method) {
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

  if (config?.torch_dtype) return normalizeQuantization(config.torch_dtype);
  return 'FP16';
}

function parameterCountFrom(
  modelId: string,
  info: HfModelInfo,
): { parameters: number; source: string } | null {
  if (info.safetensors?.total && info.safetensors.total > 0) {
    return { parameters: info.safetensors.total, source: 'safetensors' };
  }
  if (info.gguf?.total && info.gguf.total > 0) {
    return { parameters: info.gguf.total, source: 'gguf' };
  }

  const cardParams = info.cardData?.parameters;
  if (typeof cardParams === 'number' && cardParams > 0) {
    return { parameters: cardParams, source: 'model card' };
  }
  if (typeof cardParams === 'string') {
    const parsed = parseParameterCount(cardParams);
    if (parsed) return { parameters: parsed, source: 'model card' };
  }

  const fromId = parseParameterCount(modelId);
  if (fromId) return { parameters: fromId, source: 'model name' };
  return null;
}

function defaultContextLength(maxContext: number | undefined): number {
  if (!maxContext || maxContext <= 0) return DEFAULT_CONTEXT;
  return Math.min(maxContext, PREFERRED_CONTEXT_CAP);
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

  const hiddenSize = config.hidden_size ?? config.n_embd ?? config.d_model;
  const numLayers = config.num_hidden_layers ?? config.n_layer ?? config.num_layers ?? config.n_layers;
  const numAttentionHeads = config.num_attention_heads ?? config.n_head;
  let numKeyValueHeads = config.num_key_value_heads ?? config.num_kv_heads;
  if (!numKeyValueHeads && config.multi_query && numAttentionHeads) {
    numKeyValueHeads = 1;
  }
  if (!numKeyValueHeads && numAttentionHeads) {
    numKeyValueHeads = numAttentionHeads;
  }

  const maxContextLength = config.max_position_embeddings
    ?? config.max_sequence_length
    ?? config.seq_length
    ?? config.n_positions;

  const numExperts = config.num_local_experts ?? config.num_experts ?? config.n_routed_experts;
  const fields = {
    hiddenSize,
    numLayers,
    numAttentionHeads,
    numKeyValueHeads,
    headDim: config.head_dim ?? (
      hiddenSize && numAttentionHeads ? hiddenSize / numAttentionHeads : undefined
    ),
    kvLoraRank: config.kv_lora_rank,
    qkRopeHeadDim: config.qk_rope_head_dim,
    maxContextLength,
    isMoE: Boolean(numExperts && numExperts > 1),
    numExperts,
    numExpertsPerTok: config.num_experts_per_tok,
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
  const maxContextLength = architecture.maxContextLength ?? info.gguf?.context_length;
  const contextLength = defaultContextLength(maxContextLength);

  let weightBytes = info.safetensors?.totalFileSize;
  let storageBytes = info.safetensors?.totalFileSize;
  if (selectedGguf?.size) {
    weightBytes = selectedGguf.size;
    storageBytes = selectedGguf.size;
  } else if (!weightBytes && info.gguf?.totalFileSize) {
    weightBytes = info.gguf.totalFileSize;
    storageBytes = info.gguf.totalFileSize;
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
  const modelName = nameParts.length > 1 ? nameParts[1] : modelId;

  return {
    id: modelId,
    name: modelName,
    huggingFaceUrl: `https://huggingface.co/${modelId}`,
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
    numExpertsPerTok: architecture.numExpertsPerTok ?? info.config?.num_experts_per_tok,
    license: licenseFrom(info),
    warnings,
  };
}
