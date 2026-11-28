import { test, expect, fc } from './helpers/test-config';
import { ContainerManager } from './infrastructure/container-manager';
import { TransportTester, HTTPTransportTester, GRPCTransportTester, WebSocketTransportTester, EnvoyTransportTester } from './infrastructure/transport-test-utils';
import { PerformanceMetrics } from './infrastructure/performance-metrics';
import { textGenerators, localeGenerators, requestGenerators, networkConditionGenerators } from './infrastructure/pbt-generators';

test.describe('TSd Full Lifecycle E2E Tests', () => {
  let containerManager: ContainerManager;
  let performanceMetrics: PerformanceMetrics;
  let libretranslateContainer: any;
  let redisContainer: any;
  let envoyContainer: any;

  test.beforeAll(async () => {
    containerManager = new ContainerManager();
    performanceMetrics = new PerformanceMetrics();

    // Start all required containers
    console.log('Starting LibreTranslate container...');
    libretranslateContainer = await containerManager.startContainer('libretranslate', {
      environment: {
        LT_LOAD_ONLY: 'en,es,fr,de',
        LT_REQ_LIMIT: '0',
        LT_CHAR_LIMIT: '5000',
      },
    });

    console.log('Starting Redis container...');
    redisContainer = await containerManager.startContainer('redis');

    console.log('Starting Envoy container...');
    envoyContainer = await containerManager.startContainer('envoy', {
      volumes: {
        './envoy.yaml': '/etc/envoy/envoy.yaml',
      },
      dependsOn: ['libretranslate'],
    });

    // Wait for all containers to be healthy
    await containerManager.waitForHealthy('libretranslate', 300000); // 5 min for model download
    await containerManager.waitForHealthy('redis', 30000);
    await containerManager.waitForHealthy('envoy', 30000);
  });

  test.afterAll(async () => {
    // Generate performance report
    const report = await performanceMetrics.generateReport();
    console.log('Performance Report:', report);

    // Cleanup containers
    await containerManager.cleanup();
  });

  test('Complete translation lifecycle with all transport modes', async ({ page }) => {
    // Test data using property-based testing
    await fc.assert(
      fc.asyncProperty(
        textGenerators.simpleText(),
        localeGenerators.localePair(),
        async (text, { source, target }) => {
          // Skip if same locale
          if (source === target) return;

          // Test with each transport mode
          const transports = [
            new HTTPTransportTester({ baseUrl: 'http://localhost:5173' }),
            new GRPCTransportTester({ host: 'localhost', port: 50051 }),
            new WebSocketTransportTester({ url: 'ws://localhost:5173' }),
            new EnvoyTransportTester({ proxyUrl: 'http://localhost:8080' }),
          ];

          for (const transport of transports) {
            const startTime = Date.now();
            
            // Perform translation
            const result = await transport.translate(text, source, target);
            
            // Collect metrics
            const latency = Date.now() - startTime;
            performanceMetrics.recordLatencyMetric('translation', latency);

            // Verify translation
            expect(result).toBeTruthy();
            expect(result).not.toBe(text); // Should be different for different locales
            
            // Verify it's cached
            const cachedStart = Date.now();
            const cachedResult = await transport.translate(text, source, target);
            const cachedLatency = Date.now() - cachedStart;
            
            expect(cachedResult).toBe(result);
            expect(cachedLatency).toBeLessThan(latency * 0.5); // Cache should be faster
          }
        }
      ),
      { numRuns: 10, verbose: true }
    );
  });

  test('Container lifecycle management and recovery', async () => {
    // Test container restart scenario
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 3 }),
        async (containerIndex) => {
          const containers = ['libretranslate', 'redis', 'envoy'];
          const containerName = containers[containerIndex - 1];

          // Stop container
          await containerManager.stopContainer(containerName);
          
          // Verify it's stopped
          const stopped = await containerManager.isHealthy(containerName);
          expect(stopped).toBe(false);

          // Restart container
          await containerManager.restartContainer(containerName);
          
          // Wait for healthy
          await containerManager.waitForHealthy(containerName, 60000);
          
          // Verify it's running again
          const running = await containerManager.isHealthy(containerName);
          expect(running).toBe(true);
        }
      ),
      { numRuns: 3 }
    );
  });

  test('Performance under various network conditions', async () => {
    await fc.assert(
      fc.asyncProperty(
        networkConditionGenerators.networkCondition(),
        textGenerators.variableLengthText(),
        async (networkCondition, text) => {
          // Simulate network conditions
          const transport = new HTTPTransportTester({
            baseUrl: 'http://localhost:5173',
            networkCondition,
          });

          const startTime = Date.now();
          
          try {
            const result = await transport.translate(text, 'en', 'es');
            const latency = Date.now() - startTime;
            
            // Record metrics
            performanceMetrics.recordLatencyMetric('network_degraded', latency);
            
            // Verify translation succeeded despite network conditions
            expect(result).toBeTruthy();
            
            // Check latency is within acceptable bounds considering network
            const expectedLatency = 100 + networkCondition.latency + (networkCondition.jitter || 0);
            expect(latency).toBeLessThan(expectedLatency * 3); // Allow 3x for retries
          } catch (error) {
            // High packet loss might cause failures
            if (networkCondition.packetLoss && networkCondition.packetLoss > 0.5) {
              // Expected failure
              expect(error).toBeTruthy();
            } else {
              throw error;
            }
          }
        }
      ),
      { numRuns: 20 }
    );
  });

  test('Bundle size validation', async () => {
    const bundleMetrics = await performanceMetrics.analyzeBundleSize('./dist');
    
    // Validate bundle sizes
    expect(bundleMetrics.totalSize).toBeLessThan(750 * 1024); // 750KB total
    expect(bundleMetrics.jsSize).toBeLessThan(500 * 1024); // 500KB JS
    expect(bundleMetrics.cssSize).toBeLessThan(100 * 1024); // 100KB CSS
    
    // Validate compression
    expect(bundleMetrics.gzipSize).toBeLessThan(200 * 1024); // 200KB gzipped
    expect(bundleMetrics.brotliSize).toBeLessThan(180 * 1024); // 180KB brotli
  });

  test('Memory usage patterns', async ({ page }) => {
    // Perform memory profiling during translation operations
    await fc.assert(
      fc.asyncProperty(
        fc.array(textGenerators.unicodeText(), { minLength: 10, maxLength: 50 }),
        async (texts) => {
          const initialMemory = await performanceMetrics.captureRuntimeMetrics();
          
          // Perform multiple translations
          for (const text of texts) {
            await page.evaluate(async (text) => {
              // Simulate translation in browser
              const response = await fetch('/api/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, source: 'en', target: 'es' }),
              });
              return response.json();
            }, text);
          }
          
          const finalMemory = await performanceMetrics.captureRuntimeMetrics();
          
          // Check memory growth
          const memoryGrowth = finalMemory.heapUsed - initialMemory.heapUsed;
          expect(memoryGrowth).toBeLessThan(50 * 1024 * 1024); // Less than 50MB growth
          
          // Check for memory leaks
          const leakRate = memoryGrowth / texts.length;
          expect(leakRate).toBeLessThan(100 * 1024); // Less than 100KB per translation
        }
      ),
      { numRuns: 5 }
    );
  });

  test('Cache effectiveness with property-based testing', async () => {
    const cacheMetrics = {
      hits: 0,
      misses: 0,
      evictions: 0,
    };

    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.tuple(
            textGenerators.simpleText(),
            localeGenerators.locale(),
            localeGenerators.locale()
          ),
          { minLength: 50, maxLength: 100 }
        ),
        async (requests) => {
          const transport = new HTTPTransportTester({ baseUrl: 'http://localhost:5173' });
          const cache = new Map<string, string>();

          for (const [text, source, target] of requests) {
            const cacheKey = `${text}-${source}-${target}`;
            
            if (cache.has(cacheKey)) {
              cacheMetrics.hits++;
            } else {
              cacheMetrics.misses++;
              const result = await transport.translate(text, source, target);
              cache.set(cacheKey, result);
              
              // Simulate cache eviction if too large
              if (cache.size > 50) {
                const firstKey = cache.keys().next().value;
                cache.delete(firstKey);
                cacheMetrics.evictions++;
              }
            }
          }

          // Validate cache metrics
          const hitRatio = cacheMetrics.hits / (cacheMetrics.hits + cacheMetrics.misses);
          performanceMetrics.recordCustomMetric('cache_hit_ratio', hitRatio);
          
          // Cache should be effective for repeated requests
          expect(hitRatio).toBeGreaterThan(0.3); // At least 30% hit ratio
        }
      ),
      { numRuns: 10 }
    );
  });

  test('Concurrent translation stress test', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestGenerators.concurrentRequestScenario(),
        async (scenario) => {
          const transport = new HTTPTransportTester({ baseUrl: 'http://localhost:5173' });
          
          // Execute concurrent requests
          const startTime = Date.now();
          const promises = scenario.requests.map(req =>
            transport.translate(req.text, req.sourceLocale, req.targetLocale)
          );
          
          const results = await Promise.allSettled(promises);
          const duration = Date.now() - startTime;
          
          // Analyze results
          const successful = results.filter(r => r.status === 'fulfilled').length;
          const failed = results.filter(r => r.status === 'rejected').length;
          
          // Record metrics
          performanceMetrics.recordCustomMetric('concurrent_success_rate', successful / results.length);
          performanceMetrics.recordLatencyMetric('concurrent_batch', duration);
          
          // Validate success rate
          expect(successful / results.length).toBeGreaterThan(0.95); // 95% success rate
          
          // Validate throughput
          const throughput = results.length / (duration / 1000); // requests per second
          expect(throughput).toBeGreaterThan(10); // At least 10 req/s
        }
      ),
      { numRuns: 5 }
    );
  });

  test('Public API fallback testing', async () => {
    // Stop local LibreTranslate to test public API fallback
    await containerManager.stopContainer('libretranslate');

    try {
      // Test should fallback to public API
      const transport = new HTTPTransportTester({ 
        baseUrl: 'http://localhost:5173',
        usePublicAPI: true,
      });

      const result = await transport.translate('Hello', 'en', 'es');
      expect(result).toBeTruthy();
      expect(result).not.toBe('Hello');
    } finally {
      // Restart LibreTranslate
      await containerManager.startContainer('libretranslate');
      await containerManager.waitForHealthy('libretranslate', 300000);
    }
  });

  test('End-to-end user journey with SvelteKit', async ({ page, browserName }) => {
    // Navigate to demo app
    await page.goto('/');
    
    // Wait for app to load
    await page.waitForLoadState('networkidle');
    
    // Property-based test for UI interactions
    await fc.assert(
      fc.asyncProperty(
        textGenerators.simpleText({ minLength: 5, maxLength: 50 }),
        localeGenerators.locale(),
        async (text, locale) => {
          // Change locale
          await page.click(`[data-locale="${locale}"]`);
          await page.waitForTimeout(500); // Wait for locale change
          
          // Find Tsd component and verify translation
          const tsdElement = page.locator('.tsd-translation').first();
          await expect(tsdElement).toBeVisible();
          
          // Input text for translation
          await page.fill('[data-testid="translation-input"]', text);
          
          // Wait for translation
          await page.waitForTimeout(1000);
          
          // Verify translation occurred
          const translatedText = await tsdElement.textContent();
          expect(translatedText).toBeTruthy();
          
          // Record UI metrics
          const metrics = await page.evaluate(() => {
            return {
              memory: (performance as any).memory?.usedJSHeapSize || 0,
              domNodes: document.querySelectorAll('*').length,
            };
          });
          
          performanceMetrics.recordCustomMetric(`ui_memory_${browserName}`, metrics.memory);
          performanceMetrics.recordCustomMetric(`dom_nodes_${browserName}`, metrics.domNodes);
        }
      ),
      { numRuns: 5 }
    );
  });
});