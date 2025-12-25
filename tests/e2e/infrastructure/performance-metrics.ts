/**
 * Performance Metrics Collection and Analysis for E2E Tests
 * Measures bundle size, memory usage, latency, and other performance indicators
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import { execSync } from 'child_process';
import { performance, PerformanceObserver } from 'perf_hooks';
import * as v8 from 'v8';

export interface BundleMetrics {
  totalSize: number;
  gzipSize: number;
  brotliSize: number;
  files: Array<{
    path: string;
    size: number;
    gzipSize: number;
    brotliSize: number;
  }>;
  dependencies: Array<{
    name: string;
    size: number;
    version: string;
  }>;
}

export interface RuntimeMetrics {
  heapUsed: number;
  heapTotal: number;
  external: number;
  arrayBuffers: number;
  gcTime: number;
  gcCount: number;
}

export interface LatencyMetrics {
  min: number;
  max: number;
  mean: number;
  median: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
  stdDev: number;
  samples: number;
}

export interface NetworkMetrics {
  requestCount: number;
  totalBytes: number;
  avgRequestSize: number;
  avgResponseSize: number;
  avgLatency: number;
  errorRate: number;
  throughput: number;
}

export interface PerformanceSnapshot {
  timestamp: Date;
  bundle: BundleMetrics;
  runtime: RuntimeMetrics;
  latency: LatencyMetrics;
  network: NetworkMetrics;
  custom: Record<string, any>;
}

export class PerformanceCollector {
  private latencyMeasurements: number[] = [];
  private gcMetrics = { time: 0, count: 0 };
  private networkMetrics = {
    requests: 0,
    bytes: 0,
    errors: 0,
    requestSizes: [] as number[],
    responseSizes: [] as number[],
  };
  private customMetrics: Record<string, any[]> = {};
  private performanceObserver?: PerformanceObserver;
  private startTime: number;

  constructor() {
    this.startTime = performance.now();
    this.setupGCTracking();
  }

  private setupGCTracking(): void {
    if (global.gc) {
      this.performanceObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        for (const entry of entries) {
          if (entry.entryType === 'gc') {
            this.gcMetrics.time += entry.duration;
            this.gcMetrics.count++;
          }
        }
      });
      this.performanceObserver.observe({ entryTypes: ['gc'] });
    }
  }

  recordLatency(latency: number): void {
    this.latencyMeasurements.push(latency);
  }

  recordNetworkRequest(requestSize: number, responseSize: number, error: boolean = false): void {
    this.networkMetrics.requests++;
    this.networkMetrics.bytes += requestSize + responseSize;
    this.networkMetrics.requestSizes.push(requestSize);
    this.networkMetrics.responseSizes.push(responseSize);
    if (error) {
      this.networkMetrics.errors++;
    }
  }

  recordCustomMetric(name: string, value: any): void {
    if (!this.customMetrics[name]) {
      this.customMetrics[name] = [];
    }
    this.customMetrics[name].push(value);
  }

  async measureBundleSize(distPath: string): Promise<BundleMetrics> {
    const files: BundleMetrics['files'] = [];
    let totalSize = 0;
    let totalGzipSize = 0;
    let totalBrotliSize = 0;

    // Get all JS and CSS files
    const jsFiles = await this.findFiles(distPath, /\.(js|mjs|css)$/);
    
    for (const file of jsFiles) {
      const content = await fs.readFile(file);
      const size = content.length;
      
      // Calculate compressed sizes
      const gzipSize = await this.getGzipSize(file);
      const brotliSize = await this.getBrotliSize(file);
      
      files.push({
        path: path.relative(distPath, file),
        size,
        gzipSize,
        brotliSize,
      });
      
      totalSize += size;
      totalGzipSize += gzipSize;
      totalBrotliSize += brotliSize;
    }

    // Analyze dependencies
    const dependencies = await this.analyzeDependencies(distPath);

    return {
      totalSize,
      gzipSize: totalGzipSize,
      brotliSize: totalBrotliSize,
      files: files.sort((a, b) => b.size - a.size),
      dependencies,
    };
  }

  private async findFiles(dir: string, pattern: RegExp): Promise<string[]> {
    const files: string[] = [];
    
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
          files.push(...await this.findFiles(fullPath, pattern));
        } else if (pattern.test(entry.name)) {
          files.push(fullPath);
        }
      }
    } catch (error) {
      console.warn(`Failed to read directory ${dir}:`, error);
    }
    
    return files;
  }

  private async getGzipSize(filePath: string): Promise<number> {
    try {
      const result = execSync(`gzip -c "${filePath}" | wc -c`, { encoding: 'utf8' });
      return parseInt(result.trim(), 10);
    } catch {
      return 0;
    }
  }

  private async getBrotliSize(filePath: string): Promise<number> {
    try {
      const result = execSync(`brotli -c "${filePath}" | wc -c`, { encoding: 'utf8' });
      return parseInt(result.trim(), 10);
    } catch {
      return 0;
    }
  }

  private async analyzeDependencies(distPath: string): Promise<BundleMetrics['dependencies']> {
    // This is a simplified dependency analysis
    // In a real implementation, you might use webpack-bundle-analyzer or similar
    const packageJsonPath = path.join(path.dirname(distPath), 'package.json');
    
    try {
      const packageJson = JSON.parse(await fs.readFile(packageJsonPath, 'utf8'));
      const dependencies: BundleMetrics['dependencies'] = [];
      
      // Estimate sizes based on node_modules (simplified)
      for (const [name, version] of Object.entries(packageJson.dependencies || {})) {
        dependencies.push({
          name,
          version: version as string,
          size: 0, // Would need actual analysis
        });
      }
      
      return dependencies;
    } catch {
      return [];
    }
  }

  getRuntimeMetrics(): RuntimeMetrics {
    const memUsage = process.memoryUsage();
    
    return {
      heapUsed: memUsage.heapUsed,
      heapTotal: memUsage.heapTotal,
      external: memUsage.external,
      arrayBuffers: memUsage.arrayBuffers || 0,
      gcTime: this.gcMetrics.time,
      gcCount: this.gcMetrics.count,
    };
  }

  getLatencyMetrics(): LatencyMetrics {
    if (this.latencyMeasurements.length === 0) {
      return {
        min: 0,
        max: 0,
        mean: 0,
        median: 0,
        p50: 0,
        p75: 0,
        p90: 0,
        p95: 0,
        p99: 0,
        stdDev: 0,
        samples: 0,
      };
    }

    const sorted = [...this.latencyMeasurements].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mean = sum / sorted.length;
    
    // Calculate standard deviation
    const squaredDiffs = sorted.map(x => Math.pow(x - mean, 2));
    const avgSquaredDiff = squaredDiffs.reduce((a, b) => a + b, 0) / sorted.length;
    const stdDev = Math.sqrt(avgSquaredDiff);
    
    // Calculate percentiles
    const percentile = (p: number) => {
      const index = Math.ceil((p / 100) * sorted.length) - 1;
      return sorted[Math.max(0, index)];
    };

    return {
      min: sorted[0],
      max: sorted[sorted.length - 1],
      mean,
      median: percentile(50),
      p50: percentile(50),
      p75: percentile(75),
      p90: percentile(90),
      p95: percentile(95),
      p99: percentile(99),
      stdDev,
      samples: sorted.length,
    };
  }

  getNetworkMetrics(): NetworkMetrics {
    const elapsedSeconds = (performance.now() - this.startTime) / 1000;
    
    return {
      requestCount: this.networkMetrics.requests,
      totalBytes: this.networkMetrics.bytes,
      avgRequestSize: this.networkMetrics.requestSizes.length > 0
        ? this.networkMetrics.requestSizes.reduce((a, b) => a + b, 0) / this.networkMetrics.requestSizes.length
        : 0,
      avgResponseSize: this.networkMetrics.responseSizes.length > 0
        ? this.networkMetrics.responseSizes.reduce((a, b) => a + b, 0) / this.networkMetrics.responseSizes.length
        : 0,
      avgLatency: this.latencyMeasurements.length > 0
        ? this.latencyMeasurements.reduce((a, b) => a + b, 0) / this.latencyMeasurements.length
        : 0,
      errorRate: this.networkMetrics.requests > 0
        ? this.networkMetrics.errors / this.networkMetrics.requests
        : 0,
      throughput: this.networkMetrics.requests / elapsedSeconds,
    };
  }

  async createSnapshot(distPath: string): Promise<PerformanceSnapshot> {
    const bundle = await this.measureBundleSize(distPath);
    
    return {
      timestamp: new Date(),
      bundle,
      runtime: this.getRuntimeMetrics(),
      latency: this.getLatencyMetrics(),
      network: this.getNetworkMetrics(),
      custom: this.getCustomMetricsSummary(),
    };
  }

  private getCustomMetricsSummary(): Record<string, any> {
    const summary: Record<string, any> = {};
    
    for (const [name, values] of Object.entries(this.customMetrics)) {
      if (values.length === 0) continue;
      
      if (typeof values[0] === 'number') {
        const numbers = values as number[];
        summary[name] = {
          min: Math.min(...numbers),
          max: Math.max(...numbers),
          avg: numbers.reduce((a, b) => a + b, 0) / numbers.length,
          count: numbers.length,
        };
      } else {
        summary[name] = {
          values: values.slice(-10), // Last 10 values
          count: values.length,
        };
      }
    }
    
    return summary;
  }

  reset(): void {
    this.latencyMeasurements = [];
    this.gcMetrics = { time: 0, count: 0 };
    this.networkMetrics = {
      requests: 0,
      bytes: 0,
      errors: 0,
      requestSizes: [],
      responseSizes: [],
    };
    this.customMetrics = {};
    this.startTime = performance.now();
  }

  cleanup(): void {
    if (this.performanceObserver) {
      this.performanceObserver.disconnect();
    }
  }
}

export class PerformanceReporter {
  static generateReport(snapshots: PerformanceSnapshot[]): string {
    if (snapshots.length === 0) {
      return 'No performance data available';
    }

    const latest = snapshots[snapshots.length - 1];
    const oldest = snapshots[0];

    let report = '# Performance Report\n\n';
    report += `Generated: ${new Date().toISOString()}\n\n`;

    // Bundle Size Analysis
    report += '## Bundle Size Analysis\n\n';
    report += `- Total Size: ${this.formatBytes(latest.bundle.totalSize)}\n`;
    report += `- Gzip Size: ${this.formatBytes(latest.bundle.gzipSize)}\n`;
    report += `- Brotli Size: ${this.formatBytes(latest.bundle.brotliSize)}\n\n`;

    report += '### Largest Files\n\n';
    for (const file of latest.bundle.files.slice(0, 5)) {
      report += `- ${file.path}: ${this.formatBytes(file.size)} (gzip: ${this.formatBytes(file.gzipSize)})\n`;
    }
    report += '\n';

    // Performance Metrics
    report += '## Performance Metrics\n\n';
    report += '### Latency\n\n';
    report += `- Mean: ${latest.latency.mean.toFixed(2)}ms\n`;
    report += `- Median: ${latest.latency.median.toFixed(2)}ms\n`;
    report += `- P95: ${latest.latency.p95.toFixed(2)}ms\n`;
    report += `- P99: ${latest.latency.p99.toFixed(2)}ms\n\n`;

    report += '### Network\n\n';
    report += `- Total Requests: ${latest.network.requestCount}\n`;
    report += `- Error Rate: ${(latest.network.errorRate * 100).toFixed(2)}%\n`;
    report += `- Throughput: ${latest.network.throughput.toFixed(2)} req/s\n`;
    report += `- Avg Response Size: ${this.formatBytes(latest.network.avgResponseSize)}\n\n`;

    report += '### Memory\n\n';
    report += `- Heap Used: ${this.formatBytes(latest.runtime.heapUsed)}\n`;
    report += `- External: ${this.formatBytes(latest.runtime.external)}\n`;
    report += `- GC Count: ${latest.runtime.gcCount}\n`;
    report += `- GC Time: ${latest.runtime.gcTime.toFixed(2)}ms\n\n`;

    // Trends (if multiple snapshots)
    if (snapshots.length > 1) {
      report += '## Trends\n\n';
      
      const bundleSizeChange = ((latest.bundle.totalSize - oldest.bundle.totalSize) / oldest.bundle.totalSize) * 100;
      const latencyChange = ((latest.latency.mean - oldest.latency.mean) / oldest.latency.mean) * 100;
      
      report += `- Bundle Size: ${bundleSizeChange > 0 ? '+' : ''}${bundleSizeChange.toFixed(1)}%\n`;
      report += `- Mean Latency: ${latencyChange > 0 ? '+' : ''}${latencyChange.toFixed(1)}%\n`;
    }

    return report;
  }

  static generateJSON(snapshots: PerformanceSnapshot[]): object {
    return {
      report: {
        generated: new Date().toISOString(),
        snapshots: snapshots.length,
        summary: snapshots.length > 0 ? {
          bundle: {
            totalSize: snapshots[snapshots.length - 1].bundle.totalSize,
            gzipSize: snapshots[snapshots.length - 1].bundle.gzipSize,
            brotliSize: snapshots[snapshots.length - 1].bundle.brotliSize,
          },
          performance: {
            meanLatency: snapshots[snapshots.length - 1].latency.mean,
            p95Latency: snapshots[snapshots.length - 1].latency.p95,
            errorRate: snapshots[snapshots.length - 1].network.errorRate,
            throughput: snapshots[snapshots.length - 1].network.throughput,
          },
        } : null,
        snapshots,
      },
    };
  }

  private static formatBytes(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;
    
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    
    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }

  static async saveReport(snapshots: PerformanceSnapshot[], outputPath: string): Promise<void> {
    const report = this.generateReport(snapshots);
    const jsonReport = this.generateJSON(snapshots);
    
    await fs.writeFile(outputPath, report);
    await fs.writeFile(outputPath.replace(/\.[^.]+$/, '.json'), JSON.stringify(jsonReport, null, 2));
  }
}

// Performance threshold validation
export interface PerformanceThresholds {
  maxBundleSize?: number;
  maxGzipSize?: number;
  maxMeanLatency?: number;
  maxP95Latency?: number;
  maxMemoryUsage?: number;
  maxErrorRate?: number;
  minThroughput?: number;
}

export function validatePerformance(
  snapshot: PerformanceSnapshot,
  thresholds: PerformanceThresholds
): { valid: boolean; violations: string[] } {
  const violations: string[] = [];

  if (thresholds.maxBundleSize && snapshot.bundle.totalSize > thresholds.maxBundleSize) {
    violations.push(`Bundle size (${snapshot.bundle.totalSize}) exceeds threshold (${thresholds.maxBundleSize})`);
  }

  if (thresholds.maxGzipSize && snapshot.bundle.gzipSize > thresholds.maxGzipSize) {
    violations.push(`Gzip size (${snapshot.bundle.gzipSize}) exceeds threshold (${thresholds.maxGzipSize})`);
  }

  if (thresholds.maxMeanLatency && snapshot.latency.mean > thresholds.maxMeanLatency) {
    violations.push(`Mean latency (${snapshot.latency.mean}ms) exceeds threshold (${thresholds.maxMeanLatency}ms)`);
  }

  if (thresholds.maxP95Latency && snapshot.latency.p95 > thresholds.maxP95Latency) {
    violations.push(`P95 latency (${snapshot.latency.p95}ms) exceeds threshold (${thresholds.maxP95Latency}ms)`);
  }

  if (thresholds.maxMemoryUsage && snapshot.runtime.heapUsed > thresholds.maxMemoryUsage) {
    violations.push(`Memory usage (${snapshot.runtime.heapUsed}) exceeds threshold (${thresholds.maxMemoryUsage})`);
  }

  if (thresholds.maxErrorRate && snapshot.network.errorRate > thresholds.maxErrorRate) {
    violations.push(`Error rate (${snapshot.network.errorRate}) exceeds threshold (${thresholds.maxErrorRate})`);
  }

  if (thresholds.minThroughput && snapshot.network.throughput < thresholds.minThroughput) {
    violations.push(`Throughput (${snapshot.network.throughput}) below threshold (${thresholds.minThroughput})`);
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}