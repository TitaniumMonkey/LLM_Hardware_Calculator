import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractModelInfo } from './extractionUtils';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('extractModelInfo', () => {
  it('uses safetensors.total and the majority dtype for mixed DeepSeek checkpoints', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/models/deepseek-ai/DeepSeek-V3')) {
        return jsonResponse({
          id: 'deepseek-ai/DeepSeek-V3',
          modelId: 'deepseek-ai/DeepSeek-V3',
          pipeline_tag: 'text-generation',
          gated: false,
          cardData: { license: 'mit' },
          config: {
            architectures: ['DeepseekV3ForCausalLM'],
            model_type: 'deepseek_v3',
            quantization_config: { quant_method: 'fp8' },
            num_experts_per_tok: 8,
          },
          safetensors: {
            parameters: { BF16: 3918786560, F8_E4M3: 680571043840, F32: 15104 },
            total: 684489845504,
            totalFileSize: 688595626077,
          },
          siblings: [],
        });
      }
      if (url.includes('/deepseek-ai/DeepSeek-V3/resolve/main/config.json')) {
        return jsonResponse({
          architectures: ['DeepseekV3ForCausalLM'],
          hidden_size: 7168,
          num_hidden_layers: 61,
          num_attention_heads: 128,
          num_key_value_heads: 128,
          kv_lora_rank: 512,
          qk_rope_head_dim: 64,
          max_position_embeddings: 163840,
          n_routed_experts: 256,
          num_experts_per_tok: 8,
          quantization_config: { quant_method: 'fp8', bits: 8 },
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    }));

    const model = await extractModelInfo('https://huggingface.co/deepseek-ai/DeepSeek-V3');
    expect(model.parameters).toBe(684489845504);
    expect(model.quantization).toBe('FP8');
    expect(model.weightBytes).toBe(688595626077);
    expect(model.attentionKind).toBe('mla');
    expect(model.kvLoraRank).toBe(512);
    expect(model.isMoE).toBe(true);
    expect(model.license).toBe('mit');
  });

  it('treats GPTQ I32 buckets as packed 4-bit weights and keeps the true parameter total', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/models/TheBloke/Mistral-7B-Instruct-v0.2-GPTQ')) {
        return jsonResponse({
          id: 'TheBloke/Mistral-7B-Instruct-v0.2-GPTQ',
          config: {
            architectures: ['MistralForCausalLM'],
            quantization_config: { bits: 4, quant_method: 'gptq' },
          },
          cardData: { license: 'apache-2.0' },
          safetensors: {
            parameters: { I32: 6979321856, BF16: 262410240, F16: 1376256 },
            total: 7243108352,
            totalFileSize: 4158662280,
          },
          siblings: [],
        });
      }
      if (url.includes('config.json')) {
        return jsonResponse({
          hidden_size: 4096,
          num_hidden_layers: 32,
          num_attention_heads: 32,
          num_key_value_heads: 8,
          max_position_embeddings: 32768,
          quantization_config: { bits: 4, quant_method: 'gptq' },
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    }));

    const model = await extractModelInfo('TheBloke/Mistral-7B-Instruct-v0.2-GPTQ');
    expect(model.parameters).toBe(7243108352);
    expect(model.quantization).toBe('GPTQ');
    expect(model.weightBytes).toBe(4158662280);
    expect(model.numKeyValueHeads).toBe(8);
    expect(model.attentionKind).toBe('gqa');
  });

  it('selects a Q4_K_M GGUF file instead of failing when safetensors metadata is absent', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/models/TheBloke/Llama-2-7B-GGUF')) {
        return jsonResponse({
          id: 'TheBloke/Llama-2-7B-GGUF',
          gguf: { total: 6738415616, architecture: 'llama', context_length: 4096, totalFileSize: 2825940672 },
          cardData: { license: 'llama2' },
          siblings: [
            { rfilename: 'llama-2-7b.Q2_K.gguf', size: 2825940672 },
            { rfilename: 'llama-2-7b.Q4_K_M.gguf', size: 4081004224 },
            { rfilename: 'llama-2-7b.Q8_0.gguf', size: 7161089728 },
          ],
        });
      }
      if (url.includes('config.json')) {
        return jsonResponse({ model_type: 'llama' });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    }));

    const model = await extractModelInfo('TheBloke/Llama-2-7B-GGUF');
    expect(model.parameters).toBe(6738415616);
    expect(model.quantization).toBe('Q4_K_M');
    expect(model.weightBytes).toBe(4081004224);
    expect(model.maxContextLength).toBe(4096);
  });

  it('loads architecture from the base model when a GGUF repo has no config.json', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/models/bartowski/Qwen2.5-7B-Instruct-GGUF')) {
        return jsonResponse({
          id: 'bartowski/Qwen2.5-7B-Instruct-GGUF',
          gguf: { total: 7615616512, architecture: 'qwen2', context_length: 32768 },
          cardData: { base_model: 'Qwen/Qwen2.5-7B-Instruct', license: 'apache-2.0' },
          siblings: [
            { rfilename: 'Qwen2.5-7B-Instruct-Q4_K_M.gguf', size: 4683074240 },
          ],
        });
      }
      if (url.includes('/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/config.json')) {
        return new Response('Entry not found', { status: 404 });
      }
      if (url.includes('/Qwen/Qwen2.5-7B-Instruct/resolve/main/config.json')) {
        return jsonResponse({
          hidden_size: 3584,
          num_hidden_layers: 28,
          num_attention_heads: 28,
          num_key_value_heads: 4,
          max_position_embeddings: 32768,
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    }));

    const model = await extractModelInfo('bartowski/Qwen2.5-7B-Instruct-GGUF');
    expect(model.quantization).toBe('Q4_K_M');
    expect(model.numKeyValueHeads).toBe(4);
    expect(model.attentionKind).toBe('gqa');
    expect(model.hiddenSize).toBe(3584);
    expect(model.headDim).toBe(128);
  });

  it('maps missing Hub models to a clear error instead of a generic failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'Invalid username or password.' }, 401)));
    await expect(extractModelInfo('does-not-exist/fake-model-xyz')).rejects.toThrow(/Could not find model/);
  });

  it('does not follow untrusted base_model values from model cards', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/models/safe-org/safe-model')) {
        return jsonResponse({
          id: 'safe-org/safe-model',
          cardData: { base_model: 'https://evil.example/steal', license: 'mit' },
          safetensors: { total: 1_000_000, totalFileSize: 2_000_000 },
          siblings: [],
        });
      }
      if (url.includes('/safe-org/safe-model/resolve/main/config.json')) {
        return new Response('missing', { status: 404 });
      }
      return jsonResponse({ error: `unexpected ${url}` }, 500);
    });
    vi.stubGlobal('fetch', fetchMock);

    const model = await extractModelInfo('safe-org/safe-model');
    expect(model.parameters).toBe(1_000_000);
    expect(fetchMock.mock.calls.every(([input]) => String(input).startsWith('https://huggingface.co/'))).toBe(true);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('evil.example'))).toBe(false);
  });

  it('rejects oversized Hub metadata instead of parsing unbounded JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"id":"org/model"}', {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(9 * 1024 * 1024) },
    })));
    await expect(extractModelInfo('org/model')).rejects.toThrow(/too large/);
  });

  it('clamps extreme architecture numbers from config.json', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/models/org/huge-config')) {
        return jsonResponse({
          id: 'org/huge-config',
          safetensors: { total: 1_000_000, totalFileSize: 2_000_000 },
          siblings: [],
        });
      }
      if (url.includes('config.json')) {
        return jsonResponse({
          hidden_size: 1e20,
          num_hidden_layers: 1e12,
          num_attention_heads: 1e9,
          max_position_embeddings: 1e15,
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    }));

    const model = await extractModelInfo('org/huge-config');
    expect(model.hiddenSize).toBe(1_048_576);
    expect(model.numLayers).toBe(4096);
    expect(model.numAttentionHeads).toBe(4096);
    expect(model.maxContextLength).toBe(16_777_216);
  });
});
