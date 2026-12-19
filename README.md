# LLM Hardware Calculator

**Try it now at:** [https://llm-vram-calc.titaniummonkeylabs.com/](https://llm-vram-calc.titaniummonkeylabs.com/)

<p align="center">
  <img src="https://i.imgur.com/XRpvvDW.png">
  <img src="https://i.imgur.com/Qslciss.png">
</p>

A modern web application that helps users calculate hardware requirements for running Large Language Models (LLMs) from Hugging Face or manual input. This tool estimates inference VRAM and storage from model parameters, quantization, architecture, and context length.

## Features

- **Hugging Face Model Fetch**: Enter a Hugging Face model link or identifier to fetch parameter count, quantization, architecture, and context length. Private or gated models need an API key.
- **Hugging Face API Key Support**: Enter a Hugging Face API key for gated, private, or rate-limited models.
- **Manual Parameter Entry**: Enter model size, quantization, and architecture fields if the model cannot be fetched.
- **Advanced Model Settings**: Context length, hidden size, layers, attention/KV heads, head dimension, batch size, and KV-cache quantization.
- **VRAM & Storage Calculator**: Estimates inference memory from weights, KV cache (MHA/GQA/MQA/MLA), activations, and runtime overhead.
- **GPU Compatibility**: Suggests compatible single and multi-GPU solutions and lists GPUs that cannot run the model.
- **Visual Feedback**: Clear, modern UI with a memory breakdown and compatibility lists.
- **Real-time Updates**: Recalculate as you change inference settings.

## Getting Started

### Prerequisites

- Node.js 18.0 or higher
- npm

### Installation

1. Clone the repository:
    ```bash
    git clone https://github.com/TitaniumMonkey/LLM_Hardware_Calculator.git
    ```

2. Change directories:
    ```bash
    cd LLM_Hardware_Calculator
    ```

3. Install dependencies:
    ```bash
    npm ci
    ```

4. Start the development server:
    ```bash
    npm run dev
    ```

5. Optional checks:
    ```bash
    npm run typecheck
    npm test
    npm run build
    ```

## Usage

1. Visit the application in your browser.
2. **To fetch from Hugging Face:**
   - Enter your Hugging Face API key (optional, but required for gated or private models).
   - Enter a Hugging Face model link (e.g., `https://huggingface.co/Qwen/Qwen2.5-7B-Instruct`).
   - The calculator fetches parameter count, quantization, architecture, and context length automatically.
3. **To enter manually:**
   - Use the "Manual Parameters" section to specify model size, quantization type, and advanced settings.
4. View the calculated hardware requirements:
   - VRAM breakdown (weights, KV cache, activations, overhead)
   - Storage requirements
   - Compatible single and multi-GPU solutions
   - Incompatible GPUs

## Technical Details

### Built With

- React 18
- TypeScript
- Tailwind CSS
- Vite
- Lucide React Icons
- Vitest

Cloudflare static-asset responses also send browser security headers from `public/_headers`, including a Content-Security-Policy that still allows Hugging Face API requests.

### Key Components

- **Model Input**: Handles Hugging Face URL/API key input and model info fetching.
- **Manual Input**: Allows manual entry of model, quantization, and architecture parameters.
- **Requirements Display**: Shows calculated hardware requirements.
- **GPU Compatibility**: Lists compatible and incompatible GPUs, including multi-GPU solutions.
- **Calculation Engine**: Processes model information and determines inference requirements.

### Calculations

The calculator considers:

- Total parameter count from `safetensors.total`, GGUF metadata, model cards, or the model name
- Weight memory from Hub tensor file size when available, otherwise parameter count × quantization width
- Quantization formats including FP32, FP16/BF16, FP8, INT8, INT4, GPTQ, AWQ, and common GGUF types
- KV cache using GQA/MQA head counts, or MLA latent ranks for DeepSeek-style models
- KV cache quantization independently of weight quantization (FP16 by default)
- Activation workspace and a small runtime overhead for inference
- Mixture-of-Experts models using **total** weights for VRAM, because experts typically remain resident

These figures are planning estimates. Actual usage varies with the inference runtime, kernel workspace, and fragmentation.

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## License

This project is licensed under the Apache License 2.0. See the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Hugging Face for providing model information and API
- The open-source community for inspiration and resources
- Contributors and users who help improve the calculator

## Support

For support, please open an issue in the GitHub repository or contact the maintainers.
