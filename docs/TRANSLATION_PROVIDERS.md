# Translation Providers

## Recommended default

Auto Free tries Google Dictionary and falls back to MyMemory. Both accept requests without a key. The Translation tab lists the last check from this browser and supports manual checks.

## Provider comparison

| Provider | API Key | Cloud Project | Notes |
|---|---:|---:|---|
| Google Dictionary | No | No | Unofficial Google endpoint. The GTX endpoint was removed after repeated HTTP 429 responses. |
| MyMemory | No | No | Public API with a 5,000-character daily anonymous allowance. |
| Google Cloud Basic v2 | Yes | Yes | Standard text translation credits up to US$10 for the first 500,000 characters each month. Billing must be enabled. |
| Google Cloud v3 Proxy | Proxy auth | Yes | Best production design, requires backend |
| LibreTranslate | Managed instance requires a key | No | Self-hosted instances can allow key-free usage. |
| Lingva | No | No | Public instance stability varies |

[Google Cloud pricing](https://cloud.google.com/translate/pricing) · [MyMemory limits](https://mymemory.translated.net/doc/usagelimits.php) · [LibreTranslate API usage](https://docs.libretranslate.com/guides/api_usage/)
