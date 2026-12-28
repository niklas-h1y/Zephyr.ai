# Zephyr free-model proxy setup

This Worker keeps the Pollinations secret out of the public GitHub Pages app.

## GitHub repository secrets

In **Settings → Secrets and variables → Actions**, add:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with permission to edit/deploy Workers for this account.
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID.
- `POLLINATIONS_SK_KEY`: already present in this repository; the workflow uploads it as a Worker secret.

Do not put any of these values in source files or share them in chat.

## Deploy

Open **Actions → Deploy Zephyr API proxy → Run workflow**. The workflow deploys the Worker named `zephyr-api-proxy` and syncs `POLLINATIONS_SK_KEY` as a Cloudflare Worker secret. The deployment log/summary shows the Worker URL, normally:

`https://zephyr-api-proxy.<your-workers-subdomain>.workers.dev`

## Worker endpoints

- `GET /models`: lists text models currently marked free by Pollinations.
- `POST /chat/completions`: accepts chat messages only when the selected model is in the live free-text catalog.

The Worker checks the live catalog before every generation, so a model that changes from free to paid is blocked from the shared key. It also applies a conservative approximate per-IP rate limit of 12 requests per minute. Cloudflare's built-in rate limiter is approximate and per edge location, not a strict global quota.

## Important Pollinations account condition

Pollinations documents that its free-model filter requires an eligible positive Quest or paid balance on the API account. A zero generation price does not necessarily mean an account with no eligible balance can call the model.

## Next step

After deployment, set the resulting Worker URL in the Zephyr frontend as its default free-model proxy endpoint. The frontend is deliberately not pointed at a guessed Worker URL.
