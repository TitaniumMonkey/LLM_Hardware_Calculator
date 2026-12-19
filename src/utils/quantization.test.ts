import { describe, expect, it } from 'vitest';
import { bytesPerParameter, normalizeQuantization } from './quantization';

describe('normalizeQuantization', () => {
  it('maps safetensors dtypes onto calculator labels', () => {
    expect(normalizeQuantization('F32')).toBe('FP32');
    expect(normalizeQuantization('F16')).toBe('FP16');
    expect(normalizeQuantization('BF16')).toBe('BF16');
    expect(normalizeQuantization('F8_E4M3')).toBe('FP8');
    expect(normalizeQuantization('I8')).toBe('INT8');
  });
});

describe('bytesPerParameter', () => {
  it('uses the correct width for common training and quantized formats', () => {
    expect(bytesPerParameter('FP32')).toBe(4);
    expect(bytesPerParameter('F32')).toBe(4);
    expect(bytesPerParameter('FP16')).toBe(2);
    expect(bytesPerParameter('BF16')).toBe(2);
    expect(bytesPerParameter('FP8')).toBe(1);
    expect(bytesPerParameter('INT8')).toBe(1);
    expect(bytesPerParameter('INT4')).toBe(0.5);
    expect(bytesPerParameter('GPTQ')).toBe(0.5);
    expect(bytesPerParameter('AWQ')).toBe(0.5);
    expect(bytesPerParameter('Q4_K_M')).toBeCloseTo(0.606);
    expect(bytesPerParameter('Q8_0')).toBeCloseTo(1.0625);
  });
});
