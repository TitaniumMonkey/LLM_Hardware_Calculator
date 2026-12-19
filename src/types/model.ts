export type AttentionKind = 'mha' | 'gqa' | 'mqa' | 'mla' | 'unknown';

export interface ModelData {
  id: string;
  name: string;
  huggingFaceUrl: string;
  parameters: number;
  parametersFormatted: string;
  quantization: string;
  architecture: string;
  contextLength: number;
  maxContextLength?: number;
  hiddenSize?: number;
  numLayers?: number;
  batchSize?: number;
  numAttentionHeads?: number;
  numKeyValueHeads?: number;
  headDim?: number;
  kvLoraRank?: number;
  qkRopeHeadDim?: number;
  attentionKind?: AttentionKind;
  kvCacheQuantization?: string;
  weightBytes?: number;
  storageBytes?: number;
  isMoE?: boolean;
  numExperts?: number;
  numExpertsPerTok?: number;
  license: string;
  warnings?: string[];
  nativeQuantization?: string;
}

export interface Requirements {
  vramRequired: number;
  storageRequired: number;
  weightsGb: number;
  kvCacheGb: number;
  activationsGb: number;
  overheadGb: number;
  recommendedGpu: string;
  minimumGpu: string;
}

export interface GpuModel {
  name: string;
  vram: number;
  tier: 'consumer' | 'professional' | 'datacenter';
  maxGpus: number;
}

export interface ManualSubmitParams {
  size: number;
  sizeUnit: 'M' | 'B';
  quantType: string;
  contextLength?: number;
  hiddenSize?: number;
  numLayers?: number;
  batchSize?: number;
  numAttentionHeads?: number;
  numKeyValueHeads?: number;
  headDim?: number;
  kvCacheQuantization?: string;
}
