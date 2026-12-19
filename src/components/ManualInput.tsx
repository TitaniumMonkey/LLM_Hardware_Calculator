import { FormEvent, useState } from 'react';
import { Calculator, ChevronDown, ChevronUp } from 'lucide-react';
import { ManualSubmitParams } from '../types/model';
import { KV_QUANT_OPTIONS, WEIGHT_QUANT_OPTIONS } from '../utils/quantization';
import { INPUT_LIMITS, parseClampedFloat, parseClampedInt } from '../utils/securityUtils';

interface ManualInputProps {
  onSubmit: (params: ManualSubmitParams) => void;
}

const ManualInput = ({ onSubmit }: ManualInputProps) => {
  const [size, setSize] = useState<string>('');
  const [sizeUnit, setSizeUnit] = useState<'M' | 'B'>('B');
  const [quantType, setQuantType] = useState<string>('FP16');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [contextLength, setContextLength] = useState<string>('4096');
  const [hiddenSize, setHiddenSize] = useState<string>('4096');
  const [numLayers, setNumLayers] = useState<string>('32');
  const [batchSize, setBatchSize] = useState<string>('1');
  const [numAttentionHeads, setNumAttentionHeads] = useState<string>('32');
  const [numKeyValueHeads, setNumKeyValueHeads] = useState<string>('32');
  const [headDim, setHeadDim] = useState<string>('128');
  const [kvCacheQuantization, setKvCacheQuantization] = useState<string>('FP16');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const numericSize = parseClampedFloat(size, sizeUnit === 'M' ? INPUT_LIMITS.parameters / 1_000_000 : INPUT_LIMITS.parameters / 1_000_000_000);
    if (!numericSize) return;

    onSubmit({
      size: numericSize,
      sizeUnit,
      quantType,
      contextLength: parseClampedInt(contextLength, INPUT_LIMITS.contextLength),
      hiddenSize: parseClampedInt(hiddenSize, INPUT_LIMITS.hiddenSize),
      numLayers: parseClampedInt(numLayers, INPUT_LIMITS.numLayers),
      batchSize: parseClampedInt(batchSize, INPUT_LIMITS.batchSize),
      numAttentionHeads: parseClampedInt(numAttentionHeads, INPUT_LIMITS.heads),
      numKeyValueHeads: parseClampedInt(numKeyValueHeads, INPUT_LIMITS.heads),
      headDim: parseClampedInt(headDim, INPUT_LIMITS.headDim),
      kvCacheQuantization,
    });
  };

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-lg transition-all hover:shadow-blue-900/10 mb-6">
      <h2 className="text-xl font-semibold mb-4 text-slate-200 flex items-center">
        <Calculator className="mr-2 h-5 w-5 text-blue-500" />
        Manual Parameters
      </h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-400 mb-2">
              Model Size
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.1"
                min="0"
                className="flex-1 block w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-transparent text-slate-300"
                placeholder="Enter size"
                value={size}
                onChange={(e) => setSize(e.target.value)}
              />
              <select
                className="px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-transparent text-slate-300"
                value={sizeUnit}
                onChange={(e) => setSizeUnit(e.target.value as 'M' | 'B')}
              >
                <option value="M">Million</option>
                <option value="B">Billion</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-400 mb-2">
              Quantization Type
            </label>
            <select
              className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-transparent text-slate-300"
              value={quantType}
              onChange={(e) => setQuantType(e.target.value)}
            >
              {WEIGHT_QUANT_OPTIONS.map((quant) => (
                <option key={quant} value={quant}>{quant}</option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="w-full py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
        >
          {showAdvanced ? (
            <>
              <ChevronUp className="h-4 w-4" />
              Hide Advanced Parameters
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" />
              Show Advanced Parameters
            </>
          )}
        </button>

        {showAdvanced && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-800/50 rounded-lg border border-slate-700">
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Context Length</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={contextLength} onChange={(e) => setContextLength(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Hidden Size</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={hiddenSize} onChange={(e) => setHiddenSize(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Number of Layers</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={numLayers} onChange={(e) => setNumLayers(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Batch Size</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={batchSize} onChange={(e) => setBatchSize(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Attention Heads</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={numAttentionHeads} onChange={(e) => setNumAttentionHeads(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">KV Heads (GQA/MQA)</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={numKeyValueHeads} onChange={(e) => setNumKeyValueHeads(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Head Dimension</label>
              <input type="number" className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={headDim} onChange={(e) => setHeadDim(e.target.value)} min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">KV Cache Quantization</label>
              <select className="w-full px-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300" value={kvCacheQuantization} onChange={(e) => setKvCacheQuantization(e.target.value)}>
                {KV_QUANT_OPTIONS.map((quant) => (
                  <option key={quant} value={quant}>{quant}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        <button
          type="submit"
          className="w-full py-2 px-4 bg-gradient-to-r from-blue-700 to-indigo-800 hover:from-blue-600 hover:to-indigo-700 text-white font-medium rounded-lg transition-colors"
          disabled={!size || !parseClampedFloat(size, Number.POSITIVE_INFINITY)}
        >
          Calculate Requirements
        </button>
      </form>
    </div>
  );
};

export default ManualInput;
