import { describe, expect, it } from 'vitest';
import { ModelData } from '../types/model';
import {
  calculateRequirements,
  kvCacheBytes,
  weightBytesForModel,
} from './calculationUtils';

function baseModel(overrides: Partial<ModelData> = {}): ModelData {
  return {
    id: 'test/model',
    name: 'model',
    huggingFaceUrl: '',
    parameters: 7_000_000_000,
    parametersFormatted: '7.00B',
    quantization: 'FP16',
    nativeQuantization: 'FP16',
    architecture: 'LlamaForCausalLM',
    contextLength: 4096,
    hiddenSize: 4096,
    numLayers: 32,
    batchSize: 1,
    numAttentionHeads: 32,
    numKeyValueHeads: 32,
    headDim: 128,
    kvCacheQuantization: 'FP16',
    license: 'test',
    ...overrides,
  };
}

describe('kvCacheBytes', () => {
  it('matches the MHA formula 2 * batch * seq * layers * kv_heads * head_dim * bytes', () => {
    const bytes = kvCacheBytes(baseModel());
    expect(bytes).toBe(2 * 1 * 4096 * 32 * 32 * 128 * 2);
  });

  it('uses KV heads for GQA instead of full hidden size', () => {
    const mha = kvCacheBytes(baseModel({ numKeyValueHeads: 32 }));
    const gqa = kvCacheBytes(baseModel({
      hiddenSize: 3584,
      numLayers: 28,
      numAttentionHeads: 28,
      numKeyValueHeads: 4,
      headDim: 128,
      contextLength: 32768,
    }));
    expect(gqa).toBe(2 * 1 * 32768 * 28 * 4 * 128 * 2);
    expect(gqa).toBeLessThan(mha);
    // Old calculator assumed MHA with hidden_size, which overestimates Qwen2.5-7B GQA by 7x.
    const oldMhaStyle = 2 * 3584 * 28 * 32768 * 2;
    expect(oldMhaStyle / gqa).toBe(7);
  });

  it('uses compressed MLA cache size for DeepSeek-style configs', () => {
    const bytes = kvCacheBytes(baseModel({
      hiddenSize: 7168,
      numLayers: 61,
      numAttentionHeads: 128,
      numKeyValueHeads: 128,
      kvLoraRank: 512,
      qkRopeHeadDim: 64,
      contextLength: 4096,
    }));
    expect(bytes).toBe(1 * 4096 * 61 * (512 + 64) * 2);
  });

  it('keeps KV cache in FP16 even when weights are INT4 unless KV quantization is set', () => {
    const int4Weights = kvCacheBytes(baseModel({ quantization: 'INT4', kvCacheQuantization: 'FP16' }));
    const int4Kv = kvCacheBytes(baseModel({ quantization: 'INT4', kvCacheQuantization: 'INT4' }));
    expect(int4Weights).toBe(2 * 1 * 4096 * 32 * 32 * 128 * 2);
    expect(int4Kv).toBe(int4Weights / 4);
  });
});

describe('weightBytesForModel', () => {
  it('prefers the Hub tensor file size for the native quantization', () => {
    const bytes = weightBytesForModel(baseModel({
      parameters: 7_243_108_352,
      quantization: 'GPTQ',
      nativeQuantization: 'GPTQ',
      weightBytes: 4_158_662_280,
    }));
    expect(bytes).toBe(4_158_662_280);
  });

  it('recomputes from parameter count when the user overrides quantization', () => {
    const bytes = weightBytesForModel(baseModel({
      parameters: 8_030_261_248,
      quantization: 'INT4',
      nativeQuantization: 'BF16',
      weightBytes: 16_060_580_326,
    }));
    expect(bytes).toBe(8_030_261_248 * 0.5);
  });
});

describe('calculateRequirements', () => {
  it('does not add training optimizer states to inference VRAM', () => {
    const req = calculateRequirements(baseModel({
      parameters: 8_030_261_248,
      quantization: 'BF16',
      nativeQuantization: 'BF16',
      weightBytes: 16_060_580_326,
      storageBytes: 16_060_580_326,
      hiddenSize: 4096,
      numLayers: 32,
      numAttentionHeads: 32,
      numKeyValueHeads: 8,
      headDim: 128,
      contextLength: 8192,
    }));

    expect(req.weightsGb).toBeCloseTo(16.061, 2);
    expect(req.kvCacheGb).toBeCloseTo(2 * 8192 * 32 * 8 * 128 * 2 / 1e9, 5);
    expect(req.vramRequired).toBeLessThan(25);
    expect(req.vramRequired).toBeGreaterThan(req.weightsGb + req.kvCacheGb);
    expect(req.storageRequired).toBeCloseTo(16.061, 2);
  });

  it('sizes DeepSeek-V3 from total FP8 weights rather than the first safetensors dtype bucket', () => {
    const req = calculateRequirements(baseModel({
      parameters: 684_489_845_504,
      quantization: 'FP8',
      nativeQuantization: 'FP8',
      weightBytes: 688_595_626_077,
      storageBytes: 688_595_626_077,
      hiddenSize: 7168,
      numLayers: 61,
      kvLoraRank: 512,
      qkRopeHeadDim: 64,
      contextLength: 8192,
    }));

    expect(req.weightsGb).toBeGreaterThan(680);
    expect(req.storageRequired).toBeGreaterThan(680);
    expect(req.kvCacheGb).toBeLessThan(1);
  });
});
