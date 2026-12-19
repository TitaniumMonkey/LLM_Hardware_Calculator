import { describe, expect, it } from 'vitest';
import { isValidHfModelId, parseActiveParameterCount, parseModelRef, parseParameterCount } from './parseUtils';

describe('parseModelRef', () => {
  it('accepts bare model IDs and common Hugging Face URLs', () => {
    expect(parseModelRef('Qwen/Qwen2.5-7B-Instruct').modelId).toBe('Qwen/Qwen2.5-7B-Instruct');
    expect(parseModelRef('https://huggingface.co/Qwen/Qwen2.5-7B-Instruct').modelId).toBe('Qwen/Qwen2.5-7B-Instruct');
    expect(parseModelRef('https://huggingface.co/Qwen/Qwen2.5-7B-Instruct/tree/main').modelId).toBe('Qwen/Qwen2.5-7B-Instruct');
    expect(parseModelRef('https://hf.co/models/mistralai/Mistral-7B-v0.1?foo=1').modelId).toBe('mistralai/Mistral-7B-v0.1');
    expect(parseModelRef('huggingface.co/microsoft/phi-2').modelId).toBe('microsoft/phi-2');
    expect(parseModelRef('gpt2').modelId).toBe('gpt2');
  });

  it('captures a GGUF filename from blob URLs', () => {
    const parsed = parseModelRef('https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/blob/main/Qwen2.5-7B-Instruct-Q5_K_M.gguf');
    expect(parsed.modelId).toBe('bartowski/Qwen2.5-7B-Instruct-GGUF');
    expect(parsed.fileName).toBe('Qwen2.5-7B-Instruct-Q5_K_M.gguf');
  });

  it('rejects non-Hugging Face hosts, dangerous schemes, and path traversal', () => {
    expect(() => parseModelRef('https://evil.example/Qwen/Qwen2.5-7B-Instruct')).toThrow(/huggingface\.co and hf\.co/);
    expect(() => parseModelRef('javascript:alert(1)')).toThrow(/http\(s\) URLs/);
    expect(() => parseModelRef('../etc/passwd')).toThrow(/Invalid Hugging Face model ID/);
    expect(() => parseModelRef('org/../../secret')).toThrow(/Invalid Hugging Face model ID/);
    expect(isValidHfModelId(parseModelRef('https://huggingface.co/foo/../bar/baz').modelId)).toBe(true);
    expect(() => parseModelRef('https://user:pass@huggingface.co/Qwen/Qwen2.5-7B-Instruct')).toThrow(/credentials/);
    expect(() => parseModelRef(`org/${'a'.repeat(600)}`)).toThrow(/too long/);
  });
});

describe('isValidHfModelId', () => {
  it('accepts Hub IDs and rejects traversal or extra path segments', () => {
    expect(isValidHfModelId('Qwen/Qwen2.5-7B-Instruct')).toBe(true);
    expect(isValidHfModelId('bert-base-uncased')).toBe(true);
    expect(isValidHfModelId('../etc/passwd')).toBe(false);
    expect(isValidHfModelId('org/model/extra')).toBe(false);
    expect(isValidHfModelId('org/..')).toBe(false);
  });
});

describe('parseParameterCount', () => {
  it('reads the size token rather than the version number', () => {
    expect(parseParameterCount('meta-llama/Llama-3.1-8B-Instruct')).toBe(8_000_000_000);
    expect(parseParameterCount('Qwen/Qwen2.5-7B-Instruct')).toBe(7_000_000_000);
    expect(parseParameterCount('752M params')).toBe(752_000_000);
    expect(parseParameterCount('8.54B params')).toBe(8_540_000_000);
    expect(parseParameterCount('Qwen/Qwen3-30B-A3B')).toBe(30_000_000_000);
  });

  it('does not treat Mixtral-style 8x7B names as a 7B dense model', () => {
    expect(parseParameterCount('mistralai/Mixtral-8x7B-v0.1')).toBeNull();
  });
});

describe('parseActiveParameterCount', () => {
  it('reads Qwen-style active parameter suffixes', () => {
    expect(parseActiveParameterCount('Qwen/Qwen3-30B-A3B')).toBe(3_000_000_000);
  });
});
