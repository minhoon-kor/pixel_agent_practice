# Pixel Agents OpenRouter Driver

Runs multiple lightweight virtual agents that choose actions with OpenRouter and
emit Pixel Agents hook events. The main app/server stays separate.

```powershell
$env:OPENROUTER_API_KEY = "..."
npm run driver:dev
```

Useful options:

- `PIXEL_AGENTS_DRIVER_PROVIDER_ID=openrouter`
- `PIXEL_AGENTS_DRIVER_INTERVAL_MS=1800`
- `PIXEL_AGENTS_DRIVER_JSONL=1`
- `OPENROUTER_SITE_URL=http://localhost:3100`
- `OPENROUTER_SITE_NAME=Pixel Agents Driver`

If `OPENROUTER_API_KEY` is not set, the driver uses deterministic fallback
actions so the office animation can still be tested.
