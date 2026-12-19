import { describe, expect, it } from 'vitest';
import {
  clampPositiveInt,
  clampPositiveNumber,
  encodeHfModelPath,
  isSafeRepoFilePath,
  parseClampedFloat,
  readJsonLimited,
  sanitizeApiKey,
  sanitizeDisplayText,
  sanitizeErrorDetail,
} from './securityUtils';

describe('numeric clamps', () => {
  it('rejects non-finite values and caps oversized inputs', () => {
    expect(clampPositiveNumber(Number.POSITIVE_INFINITY, 100)).toBeUndefined();
    expect(clampPositiveNumber(Number.NaN, 100)).toBeUndefined();
    expect(clampPositiveNumber(-4, 100)).toBeUndefined();
    expect(clampPositiveNumber(250, 100)).toBe(100);
    expect(clampPositiveInt(12.9, 100)).toBe(12);
    expect(parseClampedFloat('1e309', 1e14)).toBeUndefined();
  });
});

describe('text and credential sanitizers', () => {
  it('strips control characters and truncates untrusted display text', () => {
    expect(sanitizeDisplayText('mit\n<script>alert(1)</script>')).toBe('mit <script>alert(1)</script>');
    expect(sanitizeErrorDetail(`boom${'x'.repeat(400)}`).length).toBe(240);
  });

  it('rejects API keys with header injection characters', () => {
    expect(sanitizeApiKey('  hf_abc  ')).toBe('hf_abc');
    expect(() => sanitizeApiKey('hf_abc\nX-Injected: 1')).toThrow(/invalid/);
  });
});

describe('Hugging Face path helpers', () => {
  it('encodes model ID segments without allowing raw separators', () => {
    expect(encodeHfModelPath('Qwen/Qwen2.5-7B-Instruct')).toBe('Qwen/Qwen2.5-7B-Instruct');
    expect(encodeHfModelPath('org/model name')).toBe('org/model%20name');
  });

  it('rejects unsafe repository file paths', () => {
    expect(isSafeRepoFilePath('weights/Q4_K_M.gguf')).toBe(true);
    expect(isSafeRepoFilePath('../secret.gguf')).toBe(false);
    expect(isSafeRepoFilePath('/tmp/model.gguf')).toBe(false);
  });
});

describe('readJsonLimited', () => {
  it('parses small JSON bodies and rejects oversized payloads', async () => {
    const small = new Response(JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json' },
    });
    await expect(readJsonLimited<{ ok: boolean }>(small, 1024)).resolves.toEqual({ ok: true });

    const oversized = new Response('{"pad":"' + 'a'.repeat(64) + '"}', {
      headers: { 'Content-Length': '2048' },
    });
    await expect(readJsonLimited(oversized, 32)).rejects.toThrow(/too large/);
  });
});
