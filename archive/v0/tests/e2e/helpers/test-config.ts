import { test as base, expect } from '@playwright/test';
import { ContainerManager } from '../infrastructure/container-manager';
import { PerformanceMetrics } from '../infrastructure/performance-metrics';
import * as fc from 'fast-check';

// Extend basic test with our custom fixtures
export const test = base.extend<{
  containerManager: ContainerManager;
  performanceMetrics: PerformanceMetrics;
  testMode: 'dev' | 'preview' | 'prod';
}>({
  // Container manager fixture
  containerManager: async ({}, use) => {
    const manager = new ContainerManager();
    await use(manager);
    // Cleanup after each test
    await manager.cleanup();
  },

  // Performance metrics fixture
  performanceMetrics: async ({}, use) => {
    const metrics = new PerformanceMetrics();
    await use(metrics);
  },

  // Test mode fixture
  testMode: async ({}, use) => {
    const mode = (process.env.TEST_MODE || 'dev') as 'dev' | 'preview' | 'prod';
    await use(mode);
  },
});

// Re-export expect and fast-check for convenience
export { expect, fc };

// Test configuration constants
export const TEST_CONFIG = {
  // Container configurations
  containers: {
    libretranslate: {
      waitTimeout: 300000, // 5 minutes for initial model download
      healthCheckInterval: 5000,
      healthCheckRetries: 60,
    },
    redis: {
      waitTimeout: 30000,
      healthCheckInterval: 1000,
      healthCheckRetries: 30,
    },
    envoy: {
      waitTimeout: 30000,
      healthCheckInterval: 1000,
      healthCheckRetries: 30,
    },
  },

  // Performance thresholds
  performance: {
    translation: {
      p95: 200, // ms
      p99: 500, // ms
      median: 100, // ms
    },
    bundle: {
      maxSize: 500 * 1024, // 500KB
      maxGzipSize: 150 * 1024, // 150KB
    },
    memory: {
      maxHeap: 200 * 1024 * 1024, // 200MB
      maxGrowth: 50 * 1024 * 1024, // 50MB
    },
  },

  // Transport configurations
  transports: {
    http: {
      timeout: 5000,
      retries: 3,
    },
    grpc: {
      timeout: 5000,
      keepAlive: true,
    },
    websocket: {
      timeout: 5000,
      reconnectAttempts: 3,
    },
  },

  // Test timeouts
  timeouts: {
    short: 5000,
    medium: 30000,
    long: 60000,
    extraLong: 300000,
  },
};

// Utility function to skip tests in certain modes
export function skipInMode(mode: 'dev' | 'preview' | 'prod', testMode: string) {
  return testMode === mode;
}

// Utility function for conditional test execution
export function runInModes(modes: Array<'dev' | 'preview' | 'prod'>) {
  const currentMode = process.env.TEST_MODE || 'dev';
  return modes.includes(currentMode as any);
}