#!/usr/bin/env node
/**
 * Small, dependency-free HTTP load runner for isolated staging/local tests.
 * It refuses production URLs unless ALLOW_PRODUCTION_LOAD=true is explicit.
 */
import { performance } from 'node:perf_hooks';

const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:5050').replace(/\/$/, '');
// Node's test discovery also considers .mjs files; never execute a load run as a test child.
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const path = process.env.PATH_UNDER_TEST || '/api/v1/health';
const stages = (process.env.STAGES || '1,5,10,20,30,50,75,100,150,200,300,500,1000')
  .split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
const durationMs = Math.max(1000, Number(process.env.STAGE_DURATION_MS || 10000));
const thinkMs = Math.max(0, Number(process.env.THINK_MS || 100));

if (/vhebroker\.onrender\.com|render\.com/i.test(baseUrl) && process.env.ALLOW_PRODUCTION_LOAD !== 'true') {
  throw new Error('Refusing load against Render/production URL. Use an isolated staging URL or explicitly set ALLOW_PRODUCTION_LOAD=true.');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};

async function runStage(users) {
  const started = performance.now();
  const latencies = [];
  const statusCounts = {};
  let completed = 0;
  let failed = 0;
  let stop = false;

  async function worker() {
    while (!stop) {
      const requestStart = performance.now();
      try {
        const response = await fetch(`${baseUrl}${path}`, {
          headers: process.env.AUTH_TOKEN ? { authorization: `Bearer ${process.env.AUTH_TOKEN}` } : undefined,
        });
        const elapsed = performance.now() - requestStart;
        latencies.push(elapsed);
        statusCounts[response.status] = (statusCounts[response.status] || 0) + 1;
        completed += 1;
        if (!response.ok) failed += 1;
        await response.arrayBuffer();
      } catch {
        failed += 1;
        statusCounts.network_error = (statusCounts.network_error || 0) + 1;
      }
      if (thinkMs) await sleep(thinkMs);
    }
  }

  const workers = Array.from({ length: users }, () => worker());
  await sleep(durationMs);
  stop = true;
  await Promise.all(workers);
  const elapsedSec = Math.max((performance.now() - started) / 1000, 0.001);
  const errorRate = (failed / Math.max(completed + failed, 1)) * 100;
  return {
    users,
    requestsPerSecond: (completed + failed) / elapsedSec,
    completed,
    failed,
    errorRate,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    statusCounts,
  };
}

console.log(JSON.stringify({ baseUrl, path, durationMs, thinkMs, stages }, null, 2));
for (const users of stages) {
  const result = await runStage(users);
  console.log(JSON.stringify(result));
}
