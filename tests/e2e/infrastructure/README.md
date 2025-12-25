# E2E Test Infrastructure

This directory contains a comprehensive End-to-End testing infrastructure for the TSd translation system. It provides utilities for container orchestration, transport protocol testing, performance measurement, and property-based testing.

## Components

### 1. Container Manager (`container-manager.ts`)

Manages Docker/Podman containers for test environments with automatic lifecycle management.

**Features:**
- Automatic runtime detection (Docker or Podman)
- Health check support
- Network management
- Resource cleanup on test completion
- Container presets for common services

**Usage:**
```typescript
import { ContainerManager, ContainerPresets } from './infrastructure';

const manager = new ContainerManager();
await manager.createNetwork();

// Start LibreTranslate container
const container = await manager.startContainer(
  ContainerPresets.libretranslate(5000)
);

// Cleanup when done
await manager.cleanupAll();
```

### 2. Transport Test Utilities (`transport-test-utils.ts`)

Provides unified testing interface for all transport modes (HTTP, gRPC, WebSocket, Envoy).

**Features:**
- Multiple transport protocol support
- Concurrent request testing
- Performance metrics collection
- Transport comparison utilities

**Usage:**
```typescript
import { TransportTestHarness } from './infrastructure';

const harness = new TransportTestHarness();

// Setup transport testers
await harness.setupHttpTester(container);
await harness.setupGrpcTester(50051, './proto/translation.proto');

// Test all transports
const results = await harness.testAllTransports({
  text: 'Hello, world!',
  source: 'en',
  target: 'es',
});

// Compare transport performance
const comparison = await harness.compareTransports(requests);
console.log(`Fastest: ${comparison.comparison.fastest}`);
```

### 3. Performance Metrics (`performance-metrics.ts`)

Comprehensive performance measurement and reporting system.

**Features:**
- Bundle size analysis (with gzip/brotli)
- Runtime memory metrics
- Latency percentiles (p50, p75, p90, p95, p99)
- Network throughput measurement
- Custom metric tracking
- Performance threshold validation

**Usage:**
```typescript
import { PerformanceCollector, PerformanceReporter } from './infrastructure';

const collector = new PerformanceCollector();

// Record metrics during tests
collector.recordLatency(responseTime);
collector.recordNetworkRequest(requestSize, responseSize);
collector.recordCustomMetric('cache_hits', 1);

// Create performance snapshot
const snapshot = await collector.createSnapshot('./dist');

// Generate report
const report = PerformanceReporter.generateReport([snapshot]);
await PerformanceReporter.saveReport([snapshot], './results/performance.md');

// Validate against thresholds
const validation = validatePerformance(snapshot, {
  maxMeanLatency: 2000,
  maxP95Latency: 5000,
  maxErrorRate: 0.05,
});
```

### 4. Property-Based Testing Generators (`pbt-generators.ts`)

Fast-check generators for comprehensive test data generation.

**Features:**
- Text content generators (simple, unicode, edge cases, malicious)
- Language code generators with validation
- Request generators with various configurations
- Network condition simulators
- Load testing scenarios
- Container configuration generators

**Usage:**
```typescript
import * as fc from 'fast-check';
import { requestGenerators, pbtAssertions } from './infrastructure';

// Property-based testing
await fc.assert(
  fc.asyncProperty(
    requestGenerators.fullRequest,
    async (request) => {
      const result = await translate(request);
      
      // Assertions
      pbtAssertions.assertValidResponse(result);
      expect(result.latency).toBeLessThan(10000);
    }
  ),
  { numRuns: 100 }
);

// Edge case testing
await fc.assert(
  fc.asyncProperty(
    requestGenerators.edgeCaseRequest,
    async (request) => {
      // Service should handle edge cases gracefully
      const result = await translate(request);
      expect(result).toBeDefined();
    }
  )
);
```

## Running Tests

### Prerequisites

1. Install dependencies:
```bash
cd tsd
npm install
```

2. Ensure Docker or Podman is installed and running

3. Build the project:
```bash
npm run build
```

### Run All E2E Tests

```bash
npm run test:e2e
```

### Run Specific Test Suite

```bash
npm test -- tests/e2e/infrastructure/example-usage.spec.ts
```

### Run with Coverage

```bash
npm run test:coverage -- --testPathPattern=e2e
```

## Test Patterns

### 1. Basic Container Test
```typescript
test('LibreTranslate Container', async () => {
  const container = await manager.startContainer(
    ContainerPresets.libretranslate()
  );
  
  // Test translation
  const result = await fetch(`http://localhost:${container.ports['5000']}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      q: 'Hello',
      source: 'en',
      target: 'es',
    }),
  });
  
  expect(result.ok).toBe(true);
});
```

### 2. Performance Regression Test
```typescript
test('Performance Regression', async () => {
  const collector = new PerformanceCollector();
  
  // Run performance tests
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    await translate(request);
    collector.recordLatency(performance.now() - start);
  }
  
  // Check against baseline
  const metrics = collector.getLatencyMetrics();
  expect(metrics.p95).toBeLessThan(BASELINE_P95_LATENCY * 1.1); // 10% tolerance
});
```

### 3. Chaos Testing
```typescript
test('Service Recovery', async () => {
  // Start service
  const container = await manager.startContainer(preset);
  
  // Kill container mid-test
  setTimeout(() => manager.stopContainer(container.name), 5000);
  
  // Service should recover or fail gracefully
  const results = await Promise.allSettled(requests.map(translate));
  const recoveryTime = measureRecoveryTime(results);
  
  expect(recoveryTime).toBeLessThan(30000); // 30s max recovery
});
```

### 4. Load Testing
```typescript
test('Load Test', async () => {
  const scenario = loadGenerators.loadScenario.generate().value;
  
  // Simulate concurrent users
  const results = await simulateLoad(scenario);
  
  // Validate SLAs
  expect(results.successRate).toBeGreaterThan(0.99); // 99% success
  expect(results.p99Latency).toBeLessThan(5000); // 5s p99
});
```

## Best Practices

1. **Always cleanup containers**: Use try/finally or afterAll hooks
2. **Set appropriate timeouts**: Container startup can take 30-60 seconds
3. **Use property-based testing**: Generate edge cases automatically
4. **Monitor resource usage**: Track memory and CPU during tests
5. **Validate against thresholds**: Set performance budgets
6. **Generate reports**: Document performance trends
7. **Test failure scenarios**: Ensure graceful degradation

## Troubleshooting

### Container fails to start
- Check if ports are already in use
- Verify Docker/Podman is running
- Check container logs: `containerManager.getContainerLogs(name)`

### Tests timeout
- Increase Jest timeout: `jest.setTimeout(120000)`
- Check network connectivity
- Verify health check endpoints

### Performance variations
- Run tests multiple times and average results
- Use isolated test environment
- Control for system load

## Contributing

When adding new test infrastructure:
1. Follow the existing patterns
2. Add comprehensive TypeScript types
3. Include usage examples
4. Document configuration options
5. Add to the main export in `index.ts`