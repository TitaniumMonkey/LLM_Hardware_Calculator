import { CheckCircle, XCircle } from 'lucide-react';
import { GPU_MODELS, sortedGpus } from '../data/gpus';

interface GpuCompatibilityListProps {
  vramRequired: number;
}

const GpuCompatibilityList = ({ vramRequired }: GpuCompatibilityListProps) => {
  const gpus = sortedGpus(GPU_MODELS);
  const compatibleSingleGpus = gpus.filter((gpu) => gpu.vram >= vramRequired);

  const compatibleMultiGpuCombos = gpus.flatMap((gpu) => {
    if (gpu.vram >= vramRequired) return [];
    for (const numGpus of [2, 4, 8]) {
      if (numGpus > gpu.maxGpus) continue;
      if (gpu.vram * numGpus >= vramRequired) {
        return [{
          combo: `${numGpus}x ${gpu.name} - Tensor Parallel`,
          totalVram: gpu.vram * numGpus,
          baseName: gpu.name,
          numGpus,
        }];
      }
    }
    return [];
  });

  const usedGpuNames = new Set<string>([
    ...compatibleSingleGpus.map((gpu) => gpu.name),
    ...compatibleMultiGpuCombos.map((combo) => combo.baseName),
  ]);

  const incompatibleGpus = gpus.filter(
    (gpu) => gpu.vram < vramRequired && !usedGpuNames.has(gpu.name),
  );

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-lg hover:shadow-blue-900/10 transition-all">
        <h2 className="text-xl font-semibold mb-4 text-slate-200">GPU Compatibility</h2>

        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-medium text-slate-300 mb-3">Single GPU Solutions</h3>
            {compatibleSingleGpus.length === 0 ? (
              <p className="text-slate-400 text-sm">No single listed GPU has enough VRAM for this estimate.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {compatibleSingleGpus.map((gpu) => (
                  <div
                    key={gpu.name}
                    className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg border border-slate-700 hover:bg-slate-800/70 transition-colors"
                  >
                    <div className="flex items-center">
                      <CheckCircle className="h-5 w-5 text-green-500 mr-2" />
                      <span className="text-slate-200 font-medium">{gpu.name}</span>
                    </div>
                    <span className="text-slate-400 text-sm">{gpu.vram}GB VRAM</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {compatibleMultiGpuCombos.length > 0 && (
            <div>
              <h3 className="text-lg font-medium text-slate-300 mb-3">Multi-GPU Solutions</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {compatibleMultiGpuCombos.map(({ combo, totalVram }) => (
                  <div
                    key={combo}
                    className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg border border-slate-700 hover:bg-slate-800/70 transition-colors"
                  >
                    <div className="flex items-center">
                      <CheckCircle className="h-5 w-5 text-green-500 mr-2" />
                      <span className="text-slate-200 font-medium">{combo}</span>
                    </div>
                    <span className="text-slate-400 text-sm">{totalVram}GB Total VRAM</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-slate-900/50 border border-slate-800/50 rounded-xl p-4 shadow-lg">
        <h3 className="text-lg font-medium text-slate-400 mb-3">Incompatible GPUs</h3>
        {incompatibleGpus.length === 0 ? (
          <p className="text-slate-500 text-sm">Every listed GPU can run this estimate in at least one configuration.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {incompatibleGpus.map((gpu) => (
              <div
                key={gpu.name}
                className="flex items-center justify-between p-2 bg-slate-800/30 rounded-lg border border-slate-700/50"
              >
                <div className="flex items-center">
                  <XCircle className="h-4 w-4 text-red-500/70 mr-2" />
                  <span className="text-slate-400 text-sm">{gpu.name}</span>
                </div>
                <span className="text-slate-500 text-xs">{gpu.vram}GB VRAM</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default GpuCompatibilityList;
