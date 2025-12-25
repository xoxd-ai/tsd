/**
 * Example E2E Test Using the Test Infrastructure
 * Demonstrates how to use all the test utilities together
 */

import { describe, test, beforeAll, afterAll, expect } from '@jest/globals';
import * as fc from 'fast-check';
import {
  ContainerManager,
  ContainerPresets,
  TransportTestHarness,
  PerformanceCollector,
  PerformanceReporter,
  requestGenerators,
  pbtHelpers,
  pbtAssertions,
  validatePerformance,
} from './index';

describe('E2E Test Infrastructure Example', () => {
  let containerManager: ContainerManager;
  let testHarness: TransportTestHarness;
  let performanceCollector: PerformanceCollector;
  let libretranslateContainer: any;

  beforeAll(async () => {
    // Initialize infrastructure
    containerManager = new ContainerManager();
    testHarness = new TransportTestHarness(containerManager);
    performanceCollector = new PerformanceCollector();

    // Create network for containers
    await containerManager.createNetwork();

    // Start LibreTranslate container
    libretranslateContainer = await containerManager.startContainer(
      ContainerPresets.libretranslate(0)
    );

    // Setup transport testers
    await testHarness.setupHttpTester(libretranslateContainer);
  }, 60000); // 60s timeout for container startup

  afterAll(async () => {
    // Cleanup
    await testHarness.cleanup();
    await containerManager.cleanupAll();
    performanceCollector.cleanup();
  });

  test('Basic HTTP Translation', async () => {
    const request = {
      text: 'Hello, world!',
      source: 'en',
      target: 'es',
    };

    const result = await testHarness.testers.get('http')!.translate(request);
    
    expect(result.success).toBe(true);
    expect(result.response?.translatedText).toBeDefined();
    expect(result.latency).toBeLessThan(5000);
    
    // Record metrics
    performanceCollector.recordLatency(result.latency);
  });

  test('Property-Based Translation Testing', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestGenerators.basicRequest,
        async (request) => {
          const tester = testHarness.testers.get('http')!;
          const result = await tester.translate(request);
          
          // Record performance
          performanceCollector.recordLatency(result.latency);
          performanceCollector.recordNetworkRequest(
            JSON.stringify(request).length,
            JSON.stringify(result.response).length,
            !result.success
          );
          
          // Assertions
          if (result.success) {
            pbtAssertions.assertValidResponse(result.response);
          }
          
          // Property: All valid requests should complete within 10 seconds
          expect(result.latency).toBeLessThan(10000);
        }
      ),
      { numRuns: 10 } // Run 10 random test cases
    );
  });

  test('Concurrent Load Testing', async () => {
    const requests = requestGenerators.requestBatch.generate(fc.random(42)).value;
    const tester = testHarness.testers.get('http')!;
    
    // Test with different concurrency levels
    for (const concurrency of [1, 5, 10]) {
      const startTime = performance.now();
      const results = await tester.testConcurrent(requests.slice(0, 20), concurrency);
      const duration = performance.now() - startTime;
      
      // Record custom metrics
      performanceCollector.recordCustomMetric(`concurrency_${concurrency}_duration`, duration);
      performanceCollector.recordCustomMetric(`concurrency_${concurrency}_success_rate`, 
        results.filter(r => r.success).length / results.length
      );
      
      // Verify results
      const successRate = results.filter(r => r.success).length / results.length;
      expect(successRate).toBeGreaterThan(0.9); // 90% success rate
    }
  });

  test('Performance Threshold Validation', async () => {
    // Run some requests to gather metrics
    const requests = requestGenerators.requestBatch.generate(fc.random(42)).value.slice(0, 50);
    const tester = testHarness.testers.get('http')!;
    
    for (const request of requests) {
      const result = await tester.translate(request);
      performanceCollector.recordLatency(result.latency);
      performanceCollector.recordNetworkRequest(
        JSON.stringify(request).length,
        JSON.stringify(result.response).length,
        !result.success
      );
    }
    
    // Create performance snapshot
    const snapshot = await performanceCollector.createSnapshot('./dist');
    
    // Define thresholds
    const thresholds = {
      maxMeanLatency: 2000, // 2 seconds
      maxP95Latency: 5000, // 5 seconds
      maxErrorRate: 0.05, // 5% error rate
      minThroughput: 1, // 1 request per second
    };
    
    // Validate performance
    const validation = validatePerformance(snapshot, thresholds);
    
    if (!validation.valid) {
      console.log('Performance violations:', validation.violations);
    }
    
    expect(validation.valid).toBe(true);
  });

  test('Container Health Monitoring', async () => {
    // Check container logs
    const logs = await containerManager.getContainerLogs(libretranslateContainer.name, 10);
    expect(logs).toBeDefined();
    
    // Execute command in container
    const result = await containerManager.execInContainer(
      libretranslateContainer.name,
      ['ls', '-la', '/app']
    );
    expect(result).toBeDefined();
    
    // Verify container is still healthy
    const container = containerManager.getContainer(libretranslateContainer.name);
    expect(container).toBeDefined();
    expect(container?.startTime).toBeDefined();
  });

  test('Edge Case Testing with PBT', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestGenerators.edgeCaseRequest,
        async (request) => {
          const tester = testHarness.testers.get('http')!;
          const result = await tester.translate(request);
          
          // Even edge cases should not crash the service
          expect(result).toBeDefined();
          expect(result.latency).toBeLessThan(30000); // 30s timeout
          
          // Empty text should return empty translation
          if (request.text === '') {
            if (result.success) {
              expect(result.response?.translatedText).toBe('');
            }
          }
        }
      ),
      { numRuns: 5 }
    );
  });

  test('Generate Performance Report', async () => {
    const snapshot = await performanceCollector.createSnapshot('./dist');
    const report = PerformanceReporter.generateReport([snapshot]);
    
    console.log('\n=== Performance Report ===\n');
    console.log(report);
    
    // Save report to file
    await PerformanceReporter.saveReport([snapshot], './test-results/performance-report.md');
    
    expect(report).toContain('Performance Report');
    expect(report).toContain('Bundle Size Analysis');
    expect(report).toContain('Performance Metrics');
  });
});

describe('Property-Based Testing Examples', () => {
  test('Language Code Generation', () => {
    fc.assert(
      fc.property(
        languageGenerators.languageCode,
        (lang) => {
          expect(lang).toMatch(/^[a-z]{2}(-[A-Z]{2})?$/);
          expect(LANGUAGE_CODES).toContain(lang);
        }
      )
    );
  });

  test('Valid Language Pairs', () => {
    fc.assert(
      fc.property(
        languageGenerators.languagePair,
        (pair) => {
          expect(pair.source).not.toBe(pair.target);
          expect(LANGUAGE_CODES).toContain(pair.source);
          expect(LANGUAGE_CODES).toContain(pair.target);
        }
      )
    );
  });

  test('Network Condition Simulation', () => {
    fc.assert(
      fc.property(
        networkGenerators.networkCondition,
        (condition) => {
          expect(condition.latency).toBeGreaterThanOrEqual(0);
          expect(condition.packetLoss).toBeGreaterThanOrEqual(0);
          expect(condition.packetLoss).toBeLessThanOrEqual(100);
          expect(condition.bandwidth).toBeGreaterThan(0);
          expect(condition.jitter).toBeGreaterThanOrEqual(0);
        }
      )
    );
  });

  test('Load Scenario Generation', () => {
    fc.assert(
      fc.property(
        loadGenerators.loadScenario,
        (scenario) => {
          expect(scenario.concurrentUsers).toBeGreaterThan(0);
          expect(scenario.requestRate).toBeGreaterThan(0);
          expect(scenario.duration).toBeGreaterThan(0);
          expect(['constant', 'ramp', 'spike', 'wave', 'random']).toContain(scenario.pattern);
          expect(scenario.requests.length).toBeGreaterThan(0);
        }
      )
    );
  });
});