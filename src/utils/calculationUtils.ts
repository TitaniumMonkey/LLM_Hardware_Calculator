import { recommendGpus } from '../data/gpus';
import { AttentionKind, ModelData, Requirements } from '../types/model';
import { bytesPerParameter, normalizeQuantization } from './quantization';

const BYTES_PER_GB = 1_000_000_000;
const DEFAULT_HIDDEN_SIZE = 4096;
const DEFAULT_LAYERS = 32;
const DEFAULT_CONTEXT = 4096;
const DEFAULT_BATCH = 1;
const CUDA_OVERHEAD_GB = 0.6;

export function bytesToGb(bytes: number): number {
  return bytes / BYTES_PER_GB;
}

export function inferAttentionKind(model: Pick<ModelData, 'kvLoraRank' | 'numAttentionHeads' | 'numKeyValueHeads'>): AttentionKind {
  if (model.kvLoraRank && model.kvLoraRank > 0) return 'mla';
  const heads = model.numAttentionHeads;
  const kvHeads = model.numKeyValueHeads;
  if (!heads || !kvHeads) return 'unknown';
  if (kvHeads === 1 && heads > 1) return 'mqa';
  if (kvHeads < heads) return 'gqa';
  return 'mha';
}

export function resolveHeadDim(model: Pick<ModelData, 'headDim' | 'hiddenSize' | 'numAttentionHeads'>): number | null {
  if (model.headDim && model.headDim > 0) return model.headDim;
  if (model.hiddenSize && model.numAttentionHeads && model.numAttentionHeads > 0) {
    return model.hiddenSize / model.numAttentionHeads;
  }
  return null;
}

export function kvCacheBytes(model: ModelData): number {
  const layers = model.numLayers || DEFAULT_LAYERS;
  const contextLength = model.contextLength || DEFAULT_CONTEXT;
  const batchSize = model.batchSize || DEFAULT_BATCH;
  const kvBytes = bytesPerParameter(model.kvCacheQuantization || 'FP16');

  if (model.kvLoraRank && model.kvLoraRank > 0) {
    const ropeDim = model.qkRopeHeadDim || 0;
    return batchSize * contextLength * layers * (model.kvLoraRank + ropeDim) * kvBytes;
  }

  const headDim = resolveHeadDim(model);
  const kvHeads = model.numKeyValueHeads
    ?? model.numAttentionHeads
    ?? null;

  if (headDim && kvHeads) {
    return 2 * batchSize * contextLength * layers * kvHeads * headDim * kvBytes;
  }

  const hiddenSize = model.hiddenSize || DEFAULT_HIDDEN_SIZE;
  // Fallback assumes multi-head attention: n_kv_heads * head_dim = hidden_size.
  return 2 * batchSize * contextLength * layers * hiddenSize * kvBytes;
}

export function weightBytesForModel(model: ModelData): number {
  const requested = normalizeQuantization(model.quantization);
  const native = model.nativeQuantization ? normalizeQuantization(model.nativeQuantization) : requested;
  if (model.weightBytes && model.weightBytes > 0 && requested === native) {
    return model.weightBytes;
  }
  return model.parameters * bytesPerParameter(requested);
}

export function activationBytes(model: ModelData): number {
  const hiddenSize = model.hiddenSize || DEFAULT_HIDDEN_SIZE;
  const contextLength = model.contextLength || DEFAULT_CONTEXT;
  const batchSize = model.batchSize || DEFAULT_BATCH;
  const actBytes = bytesPerParameter(model.kvCacheQuantization || 'FP16');
  // Inference keeps a handful of hidden-sized tensors live; layers run sequentially.
  return batchSize * contextLength * hiddenSize * actBytes * 8;
}

export function calculateRequirements(modelData: ModelData): Requirements {
  const weightsGb = bytesToGb(weightBytesForModel(modelData));
  const kvCacheGb = bytesToGb(kvCacheBytes(modelData));
  const activationsGb = bytesToGb(activationBytes(modelData));
  const overheadGb = CUDA_OVERHEAD_GB + weightsGb * 0.05;
  const vramRequired = weightsGb + kvCacheGb + activationsGb + overheadGb;
  const storageBytes = modelData.storageBytes && modelData.storageBytes > 0
    && normalizeQuantization(modelData.quantization) === normalizeQuantization(modelData.nativeQuantization || modelData.quantization)
    ? modelData.storageBytes
    : weightBytesForModel(modelData);
  const storageRequired = bytesToGb(storageBytes);
  const { recommendedGpu, minimumGpu } = recommendGpus(vramRequired);

  return {
    vramRequired,
    storageRequired,
    weightsGb,
    kvCacheGb,
    activationsGb,
    overheadGb,
    recommendedGpu,
    minimumGpu,
  };
}
