export interface TrafficTestResult {
  totalRequests: number;
  successfulRequests: number;
  throttledRequests: number;
  circuitBrokenRequests: number;
  circuitOpenRequests: number;
  upstreamTimeoutRequests: number;
  avgLatencyMs: number;
  durationMs: number;
  p95LatencyMs: number;
  timeline: { second: number; success: number; throttled: number; error: number }[];
}

export interface TrafficTestConfig {
  rateLimitRpm: number;
  timeoutMs: number;
  retryAttempts: number;
  burstSize: number;
  upstreamFailureRate: number;
  durationSeconds?: number;
}

export const TRAFFIC_RETRY_AFTER_SECONDS = 1;
export const CIRCUIT_TIMEOUT_THRESHOLD = 6;

// Deterministic samples make the same exercise reproducible without network traffic.
function sample(request: number, attempt: number): number {
  let value = Math.imul(request + 1, 0x9e3779b1) ^ Math.imul(attempt + 1, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

export function simulateTrafficBurst(config: TrafficTestConfig): TrafficTestResult {
  const { rateLimitRpm, timeoutMs, retryAttempts, burstSize, upstreamFailureRate } = config;
  const durationSeconds = config.durationSeconds ?? 1;
  if (!Number.isInteger(rateLimitRpm) || rateLimitRpm <= 0 ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0 ||
      !Number.isInteger(retryAttempts) || retryAttempts < 0 || retryAttempts > 2 ||
      !Number.isInteger(burstSize) || burstSize < 1 || burstSize > 100_000 ||
      !Number.isFinite(upstreamFailureRate) || upstreamFailureRate < 0 || upstreamFailureRate > 1 ||
      !Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 60) {
    throw new RangeError("Configuração inválida para o teste de tráfego.");
  }

  const timeline = Array.from({ length: durationSeconds }, (_, second) => ({ second: second + 1, success: 0, throttled: 0, error: 0 }));
  const capacity = Math.ceil(rateLimitRpm / 60);
  let tokens = capacity;
  let previousSecond = 0;
  let consecutiveTimeouts = 0;
  let circuitOpen = false;
  let successfulRequests = 0;
  let throttledRequests = 0;
  let circuitBrokenRequests = 0;
  let circuitOpenRequests = 0;
  let upstreamTimeoutRequests = 0;
  let durationMs = 0;
  const latencies: number[] = [];

  for (let request = 0; request < burstSize; request++) {
    const second = Math.floor(request * durationSeconds / burstSize);
    tokens = Math.min(capacity, tokens + (second - previousSecond) * rateLimitRpm / 60);
    previousSecond = second;
    const point = timeline[second];
    let latency = 1;

    if (tokens + 1e-9 < 1) {
      throttledRequests++;
      point.throttled++;
    } else {
      tokens -= 1;
      if (circuitOpen) {
        circuitBrokenRequests++;
        circuitOpenRequests++;
        point.error++;
      } else {
        latency = 0;
        let success = false;
        for (let attempt = 0; attempt <= retryAttempts; attempt++) {
          const upstreamLatency = 80 + Math.floor(sample(request, attempt + 10) * 121);
          if (sample(request, attempt) < upstreamFailureRate || upstreamLatency > timeoutMs) {
            latency += timeoutMs;
            consecutiveTimeouts++;
            if (consecutiveTimeouts >= CIRCUIT_TIMEOUT_THRESHOLD) {
              circuitOpen = true;
              break;
            }
          } else {
            latency += upstreamLatency;
            consecutiveTimeouts = 0;
            success = true;
            break;
          }
        }
        if (success) {
          successfulRequests++;
          point.success++;
        } else {
          circuitBrokenRequests++;
          upstreamTimeoutRequests++;
          point.error++;
        }
      }
    }
    latencies.push(latency);
    durationMs = Math.max(durationMs, second * 1000 + latency);
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    totalRequests: burstSize,
    successfulRequests,
    throttledRequests,
    circuitBrokenRequests,
    circuitOpenRequests,
    upstreamTimeoutRequests,
    avgLatencyMs: Math.round(latencies.reduce((sum, latency) => sum + latency, 0) / burstSize),
    durationMs,
    p95LatencyMs: sorted[Math.ceil(sorted.length * 0.95) - 1],
    timeline,
  };
}
