# VHE BMS performance tests

This directory contains a dependency-free HTTP load runner. It is intended for an isolated staging deployment or a local server with synthetic data. It does not create, update, email, WhatsApp, or delete business records.

## Run a local smoke test

```powershell
$env:BASE_URL='http://127.0.0.1:5050'
$env:PATH_UNDER_TEST='/api/v1/health'
$env:STAGES='1,5,10,20,50'
$env:STAGE_DURATION_MS='10000'
node performance-tests/load-test.mjs
```

For an authenticated read endpoint, set `AUTH_TOKEN` to a staging-only token. Never put credentials in this directory or commit them.

The runner refuses Render/production URLs by default. `ALLOW_PRODUCTION_LOAD=true` is intentionally required and should only be used after explicit approval and a controlled window.

## Measures

Each stage prints concurrent workers, requests/sec, completed/failed requests, error rate, p50/p95/p99 latency and HTTP status counts. It does not report remote Render CPU/RAM or Atlas metrics; those must be collected from the hosting/provider dashboards during a staging run.
