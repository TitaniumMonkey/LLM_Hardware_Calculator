import { useState, useRef, useEffect } from 'react';
import ModelInput from './ModelInput';
import ManualInput from './ManualInput';
import ModelInfo from './ModelInfo';
import RequirementsDisplay from './RequirementsDisplay';
import InferenceSettings from './InferenceSettings';
import { calculateRequirements } from '../utils/calculationUtils';
import { ManualSubmitParams, ModelData } from '../types/model';
import { extractModelInfo } from '../utils/extractionUtils';
import { formatParameterCount } from '../utils/quantization';
import { clampPositiveInt, clampPositiveNumber, INPUT_LIMITS } from '../utils/securityUtils';

const Calculator = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [modelData, setModelData] = useState<ModelData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hfApiKey, setHfApiKey] = useState('');
  const modelInfoRef = useRef<HTMLDivElement>(null);

  const loadedModelId = modelData?.id;
  useEffect(() => {
    if (loadedModelId && modelInfoRef.current) {
      modelInfoRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [loadedModelId]);

  const handleModelSubmit = async (link: string) => {
    setIsLoading(true);
    setError(null);
    setModelData(null);

    try {
      const modelInfo = await extractModelInfo(link, hfApiKey);
      setModelData(modelInfo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model information');
      setModelData(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualSubmit = (params: ManualSubmitParams) => {
    setError(null);
    const rawParameters = params.sizeUnit === 'M' ? params.size * 1_000_000 : params.size * 1_000_000_000;
    const parameters = clampPositiveNumber(rawParameters, INPUT_LIMITS.parameters);
    if (!parameters) {
      setError('Enter a finite model size greater than zero.');
      setModelData(null);
      return;
    }
    const hiddenSize = clampPositiveInt(params.hiddenSize, INPUT_LIMITS.hiddenSize) || 4096;
    const numAttentionHeads = clampPositiveInt(params.numAttentionHeads, INPUT_LIMITS.heads) || 32;
    const numKeyValueHeads = clampPositiveInt(params.numKeyValueHeads, INPUT_LIMITS.heads) || numAttentionHeads;
    const manualModelData: ModelData = {
      id: 'manual-input',
      name: 'Manual Input',
      huggingFaceUrl: '',
      parameters,
      parametersFormatted: formatParameterCount(parameters),
      quantization: params.quantType,
      nativeQuantization: params.quantType,
      architecture: 'Custom',
      contextLength: clampPositiveInt(params.contextLength, INPUT_LIMITS.contextLength) || 4096,
      hiddenSize,
      numLayers: clampPositiveInt(params.numLayers, INPUT_LIMITS.numLayers) || 32,
      batchSize: clampPositiveInt(params.batchSize, INPUT_LIMITS.batchSize) || 1,
      numAttentionHeads,
      numKeyValueHeads,
      headDim: clampPositiveInt(params.headDim, INPUT_LIMITS.headDim) || hiddenSize / numAttentionHeads,
      kvCacheQuantization: params.kvCacheQuantization || 'FP16',
      attentionKind: numKeyValueHeads === 1 && numAttentionHeads > 1
        ? 'mqa'
        : numKeyValueHeads < numAttentionHeads
          ? 'gqa'
          : 'mha',
      license: 'Custom',
    };
    setModelData(manualModelData);
  };

  const requirementsData = modelData ? calculateRequirements(modelData) : null;

  return (
    <div className="w-full space-y-6 animate-fadeIn">
      <ModelInput
        onSubmit={handleModelSubmit}
        isLoading={isLoading}
        apiKey={hfApiKey}
        setApiKey={setHfApiKey}
      />
      <ManualInput onSubmit={handleManualSubmit} />

      {error && (
        <div className="p-4 bg-red-900/30 border border-red-800 rounded-lg text-red-200">
          <p>{error}</p>
        </div>
      )}

      {modelData && (
        <div className="space-y-6">
          <div ref={modelInfoRef}>
            <ModelInfo modelData={modelData} />
          </div>
          {modelData.warnings && modelData.warnings.length > 0 && (
            <div className="p-4 bg-amber-900/20 border border-amber-800/60 rounded-lg text-amber-100 text-sm space-y-1">
              {modelData.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}
          <InferenceSettings modelData={modelData} onChange={setModelData} />
          <RequirementsDisplay requirementsData={requirementsData} />
        </div>
      )}
    </div>
  );
};

export default Calculator;
