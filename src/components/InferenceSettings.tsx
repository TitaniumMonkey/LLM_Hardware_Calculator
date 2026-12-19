import { SlidersHorizontal } from 'lucide-react';
import { ModelData } from '../types/model';
import { KV_QUANT_OPTIONS, WEIGHT_QUANT_OPTIONS } from '../utils/quantization';
import { clampPositiveInt, INPUT_LIMITS } from '../utils/securityUtils';

interface InferenceSettingsProps {
  modelData: ModelData;
  onChange: (next: ModelData) => void;
}

const InferenceSettings = ({ modelData, onChange }: InferenceSettingsProps) => {
  const fieldMax: Partial<Record<keyof ModelData, number>> = {
    contextLength: INPUT_LIMITS.contextLength,
    batchSize: INPUT_LIMITS.batchSize,
    numKeyValueHeads: INPUT_LIMITS.heads,
    headDim: INPUT_LIMITS.headDim,
  };

  const updateNumber = (field: keyof ModelData, value: string) => {
    const parsed = clampPositiveInt(Number.parseInt(value, 10), fieldMax[field] ?? INPUT_LIMITS.contextLength);
    onChange({
      ...modelData,
      [field]: parsed ?? modelData[field],
    });
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-lg">
      <h2 className="text-xl font-semibold mb-4 text-slate-200 flex items-center">
        <SlidersHorizontal className="mr-2 h-5 w-5 text-blue-500" />
        Inference Settings
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <label className="block">
          <span className="block text-sm font-medium text-slate-400 mb-2">Weight quantization</span>
          <select
            className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
            value={modelData.quantization}
            onChange={(e) => onChange({ ...modelData, quantization: e.target.value })}
          >
            {[modelData.quantization, ...WEIGHT_QUANT_OPTIONS]
              .filter((value, index, all) => all.indexOf(value) === index)
              .map((quant) => (
                <option key={quant} value={quant}>{quant}</option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-slate-400 mb-2">KV cache quantization</span>
          <select
            className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
            value={modelData.kvCacheQuantization || 'FP16'}
            onChange={(e) => onChange({ ...modelData, kvCacheQuantization: e.target.value })}
          >
            {KV_QUANT_OPTIONS.map((quant) => (
              <option key={quant} value={quant}>{quant}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-slate-400 mb-2">
            Context length{modelData.maxContextLength ? ` (max ${modelData.maxContextLength.toLocaleString()})` : ''}
          </span>
          <input
            type="number"
            min="1"
            className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
            value={modelData.contextLength}
            onChange={(e) => updateNumber('contextLength', e.target.value)}
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-slate-400 mb-2">Batch size</span>
          <input
            type="number"
            min="1"
            className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
            value={modelData.batchSize || 1}
            onChange={(e) => updateNumber('batchSize', e.target.value)}
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-slate-400 mb-2">KV heads</span>
          <input
            type="number"
            min="1"
            className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
            value={modelData.numKeyValueHeads ?? ''}
            placeholder="Auto / MHA fallback"
            onChange={(e) => updateNumber('numKeyValueHeads', e.target.value)}
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-slate-400 mb-2">Head dimension</span>
          <input
            type="number"
            min="1"
            className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
            value={modelData.headDim ?? ''}
            placeholder="hidden / heads"
            onChange={(e) => updateNumber('headDim', e.target.value)}
          />
        </label>
      </div>
    </div>
  );
};

export default InferenceSettings;
