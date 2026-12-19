import { GpuModel } from '../types/model';

export const GPU_MODELS: GpuModel[] = [
  { name: 'NVIDIA B200', vram: 192, tier: 'datacenter', maxGpus: 8 },
  { name: 'AMD Instinct MI300X', vram: 192, tier: 'datacenter', maxGpus: 8 },
  { name: 'NVIDIA H200', vram: 141, tier: 'datacenter', maxGpus: 8 },
  { name: 'NVIDIA H100', vram: 80, tier: 'datacenter', maxGpus: 8 },
  { name: 'NVIDIA A100 80GB', vram: 80, tier: 'datacenter', maxGpus: 8 },
  { name: 'NVIDIA A100 40GB', vram: 40, tier: 'datacenter', maxGpus: 8 },
  { name: 'NVIDIA A6000', vram: 48, tier: 'professional', maxGpus: 4 },
  { name: 'NVIDIA A40', vram: 48, tier: 'professional', maxGpus: 4 },
  { name: 'NVIDIA L40', vram: 48, tier: 'professional', maxGpus: 4 },
  { name: 'NVIDIA L40S', vram: 48, tier: 'professional', maxGpus: 4 },
  { name: 'NVIDIA RTX 6000 Ada', vram: 48, tier: 'professional', maxGpus: 4 },
  { name: 'NVIDIA RTX 5090', vram: 32, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 4090', vram: 24, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 3090 Ti', vram: 24, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 3090', vram: 24, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX A5000', vram: 24, tier: 'professional', maxGpus: 2 },
  { name: 'NVIDIA L4', vram: 24, tier: 'datacenter', maxGpus: 2 },
  { name: 'AMD Radeon RX 7900 XTX', vram: 24, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 4000 Ada', vram: 20, tier: 'professional', maxGpus: 2 },
  { name: 'NVIDIA RTX 5080', vram: 16, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 5070 Ti', vram: 16, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 4080', vram: 16, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 4070 Ti Super', vram: 16, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA A4000', vram: 16, tier: 'professional', maxGpus: 2 },
  { name: 'AMD Radeon RX 6900 XT', vram: 16, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 4070', vram: 12, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 3080 Ti', vram: 12, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 3080', vram: 10, tier: 'consumer', maxGpus: 2 },
  { name: 'NVIDIA RTX 4060', vram: 8, tier: 'consumer', maxGpus: 2 },
];

export function sortedGpus(gpus: GpuModel[] = GPU_MODELS): GpuModel[] {
  return [...gpus].sort((a, b) => b.vram - a.vram || a.name.localeCompare(b.name));
}

export function recommendGpus(vramRequired: number): { recommendedGpu: string; minimumGpu: string } {
  const gpus = sortedGpus();
  const fitting = gpus.filter((gpu) => gpu.vram >= vramRequired).sort((a, b) => a.vram - b.vram);
  if (fitting.length > 0) {
    const minimum = fitting[0];
    const recommended = fitting.find((gpu) => gpu.vram >= vramRequired * 1.15) ?? fitting[fitting.length - 1];
    return {
      minimumGpu: `${minimum.name} (${minimum.vram} GB)`,
      recommendedGpu: `${recommended.name} (${recommended.vram} GB)`,
    };
  }

  for (const gpu of gpus) {
    for (const count of [2, 4, 8]) {
      if (count > gpu.maxGpus) continue;
      if (gpu.vram * count >= vramRequired) {
        return {
          minimumGpu: `${count}x ${gpu.name} (${gpu.vram * count} GB total)`,
          recommendedGpu: `${count}x ${gpu.name} (${gpu.vram * count} GB total)`,
        };
      }
    }
  }

  return {
    minimumGpu: 'No listed GPU combination fits this estimate',
    recommendedGpu: 'Multi-node or specialized hardware required',
  };
}
