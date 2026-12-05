# Qwen browser runtime

The extension uses these unmodified upstream files.

| Local file | Upstream file | SHA-256 |
| --- | --- | --- |
| `web-llm.js` | `package/lib/index.js` in `@mlc-ai/web-llm@0.2.73` | `8fc9554ef23e04239af042cb49d4ae198fd16d214124115f1a928e08f8e1de81` |
| `qwen-webgpu.wasm` | `Qwen2-1.5B-Instruct-q4f16_1-ctx4k_cs1k-webgpu.wasm` in the WebLLM release's `v0_2_48` model-library directory | `14ef8ff95b20cc099df70d365babd18dc8023936eeacc2f459bac21e0a4f9dfa` |

The model library name includes Qwen2 because WebLLM 0.2.73 uses that compiled
Qwen2-family library for its Qwen2.5-1.5B-Instruct model record. The downloaded
weights are Qwen2.5-1.5B-Instruct from MLC AI's quantized repository, pinned at
revision `9bd564b064631febf14deadcac492efb761d60c3`.

`npm pack @mlc-ai/web-llm@0.2.73` retrieves the published bundle and license.
The package integrity is
`sha512-v9eS05aptZYNBhRZ7KEq5dr1kMESHvkdwru9tNY1oS1GDDEBjUt4Y/u06ejvP3qF4VatCakEezzJT3SkuMhDnQ==`.
WebLLM 0.2.73 is pinned because its published JavaScript fits the Firefox
validator's 5 MB per-file parse limit. WebLLM 0.2.89 exceeds that limit.

- [WebLLM source](https://github.com/mlc-ai/web-llm/tree/v0.2.73)
- [Official precompiled WebGPU library](https://github.com/mlc-ai/binary-mlc-llm-libs/blob/main/web-llm-models/v0_2_48/Qwen2-1.5B-Instruct-q4f16_1-ctx4k_cs1k-webgpu.wasm)
- [Pinned MLC model data](https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC/tree/9bd564b064631febf14deadcac492efb761d60c3)
- [Original Qwen model and Apache 2.0 license](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)
