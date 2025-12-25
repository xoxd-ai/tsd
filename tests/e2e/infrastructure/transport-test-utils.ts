/**
 * Transport Test Utilities for E2E Testing
 * Provides unified testing interface for all transport modes (HTTP, gRPC, WebSocket, Envoy)
 */

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { WebSocket } from 'ws';
import * as path from 'path';
import * as fs from 'fs/promises';
import { RunningContainer, ContainerManager } from './container-manager';

export type TransportMode = 'http' | 'grpc' | 'websocket' | 'envoy' | 'grpc-web';

export interface TransportConfig {
  mode: TransportMode;
  host: string;
  port: number;
  timeout?: number;
  headers?: Record<string, string>;
  tls?: {
    cert?: string;
    key?: string;
    ca?: string;
  };
}

export interface TranslationRequest {
  text: string;
  source: string;
  target: string;
  alternatives?: number;
  metadata?: Record<string, any>;
}

export interface TranslationResponse {
  translatedText: string;
  detectedLanguage?: string;
  alternatives?: string[];
  confidence?: number;
  processingTime?: number;
  metadata?: Record<string, any>;
}

export interface TransportTestResult {
  success: boolean;
  response?: TranslationResponse;
  error?: Error;
  latency: number;
  transportMetrics?: {
    connectionTime?: number;
    requestSize?: number;
    responseSize?: number;
    protocolOverhead?: number;
  };
}

export abstract class TransportTester {
  protected config: TransportConfig;
  protected metrics: Map<string, number[]> = new Map();

  constructor(config: TransportConfig) {
    this.config = config;
  }

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract translate(request: TranslationRequest): Promise<TransportTestResult>;
  
  async testBatch(requests: TranslationRequest[]): Promise<TransportTestResult[]> {
    const results: TransportTestResult[] = [];
    
    for (const request of requests) {
      const result = await this.translate(request);
      results.push(result);
    }
    
    return results;
  }

  async testConcurrent(requests: TranslationRequest[], concurrency: number = 10): Promise<TransportTestResult[]> {
    const results: TransportTestResult[] = [];
    const queue = [...requests];
    const inProgress: Promise<void>[] = [];

    while (queue.length > 0 || inProgress.length > 0) {
      while (inProgress.length < concurrency && queue.length > 0) {
        const request = queue.shift()!;
        const promise = this.translate(request).then(result => {
          results.push(result);
        });
        inProgress.push(promise);
      }

      if (inProgress.length > 0) {
        await Promise.race(inProgress);
        inProgress.splice(inProgress.findIndex(p => p), 1);
      }
    }

    return results;
  }

  getMetrics(): Record<string, { avg: number; min: number; max: number; p95: number }> {
    const metrics: Record<string, { avg: number; min: number; max: number; p95: number }> = {};
    
    for (const [key, values] of this.metrics.entries()) {
      if (values.length === 0) continue;
      
      const sorted = [...values].sort((a, b) => a - b);
      const p95Index = Math.floor(sorted.length * 0.95);
      
      metrics[key] = {
        avg: values.reduce((a, b) => a + b, 0) / values.length,
        min: Math.min(...values),
        max: Math.max(...values),
        p95: sorted[p95Index] || sorted[sorted.length - 1],
      };
    }
    
    return metrics;
  }

  protected recordMetric(name: string, value: number): void {
    if (!this.metrics.has(name)) {
      this.metrics.set(name, []);
    }
    this.metrics.get(name)!.push(value);
  }
}

export class HttpTransportTester extends TransportTester {
  private baseUrl: string;
  private abortController?: AbortController;

  constructor(config: TransportConfig) {
    super(config);
    this.baseUrl = `http://${config.host}:${config.port}`;
  }

  async connect(): Promise<void> {
    this.abortController = new AbortController();
    
    // Test connection
    try {
      const response = await fetch(`${this.baseUrl}/languages`, {
        signal: this.abortController.signal,
        headers: this.config.headers,
      });
      
      if (!response.ok) {
        throw new Error(`HTTP connection failed: ${response.status}`);
      }
    } catch (error) {
      throw new Error(`Failed to connect to HTTP endpoint: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = undefined;
    }
  }

  async translate(request: TranslationRequest): Promise<TransportTestResult> {
    const startTime = performance.now();
    const connectionStart = performance.now();
    
    try {
      const response = await fetch(`${this.baseUrl}/translate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.config.headers,
        },
        body: JSON.stringify({
          q: request.text,
          source: request.source,
          target: request.target,
          alternatives: request.alternatives,
          ...request.metadata,
        }),
        signal: this.abortController?.signal,
      });

      const connectionTime = performance.now() - connectionStart;
      const responseData = await response.json();
      const latency = performance.now() - startTime;

      this.recordMetric('latency', latency);
      this.recordMetric('connectionTime', connectionTime);

      if (!response.ok) {
        throw new Error(`Translation failed: ${responseData.error || response.statusText}`);
      }

      return {
        success: true,
        response: {
          translatedText: responseData.translatedText,
          detectedLanguage: responseData.detectedLanguage?.language,
          alternatives: responseData.alternatives,
          confidence: responseData.detectedLanguage?.confidence,
          processingTime: latency,
          metadata: responseData.metadata,
        },
        latency,
        transportMetrics: {
          connectionTime,
          requestSize: new Blob([JSON.stringify(request)]).size,
          responseSize: new Blob([JSON.stringify(responseData)]).size,
        },
      };
    } catch (error) {
      const latency = performance.now() - startTime;
      return {
        success: false,
        error: error as Error,
        latency,
      };
    }
  }
}

export class GrpcTransportTester extends TransportTester {
  private client: any;
  private protoPath: string;

  constructor(config: TransportConfig, protoPath: string) {
    super(config);
    this.protoPath = protoPath;
  }

  async connect(): Promise<void> {
    const packageDefinition = protoLoader.loadSync(this.protoPath, {
      keepCase: true,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    });

    const proto = grpc.loadPackageDefinition(packageDefinition) as any;
    const TranslationService = proto.translation.TranslationService;

    const credentials = this.config.tls
      ? grpc.credentials.createSsl(
          this.config.tls.ca ? Buffer.from(this.config.tls.ca) : undefined,
          this.config.tls.key ? Buffer.from(this.config.tls.key) : undefined,
          this.config.tls.cert ? Buffer.from(this.config.tls.cert) : undefined
        )
      : grpc.credentials.createInsecure();

    this.client = new TranslationService(
      `${this.config.host}:${this.config.port}`,
      credentials
    );

    // Test connection
    await new Promise<void>((resolve, reject) => {
      this.client.waitForReady(Date.now() + 5000, (error: Error) => {
        if (error) {
          reject(new Error(`Failed to connect to gRPC server: ${error.message}`));
        } else {
          resolve();
        }
      });
    });
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      this.client.close();
      this.client = null;
    }
  }

  async translate(request: TranslationRequest): Promise<TransportTestResult> {
    const startTime = performance.now();

    return new Promise((resolve) => {
      const deadline = new Date();
      deadline.setSeconds(deadline.getSeconds() + (this.config.timeout || 30));

      const metadata = new grpc.Metadata();
      if (this.config.headers) {
        Object.entries(this.config.headers).forEach(([key, value]) => {
          metadata.add(key, value);
        });
      }

      this.client.Translate(
        {
          text: request.text,
          source_language: request.source,
          target_language: request.target,
          metadata: request.metadata,
        },
        metadata,
        { deadline },
        (error: grpc.ServiceError | null, response: any) => {
          const latency = performance.now() - startTime;
          this.recordMetric('latency', latency);

          if (error) {
            resolve({
              success: false,
              error: new Error(`gRPC error: ${error.message}`),
              latency,
            });
          } else {
            resolve({
              success: true,
              response: {
                translatedText: response.translated_text,
                detectedLanguage: response.detected_language,
                confidence: response.confidence,
                alternatives: response.alternatives,
                processingTime: latency,
                metadata: response.metadata,
              },
              latency,
              transportMetrics: {
                protocolOverhead: metadata.get('grpc-overhead')?.[0] as number,
              },
            });
          }
        }
      );
    });
  }
}

export class WebSocketTransportTester extends TransportTester {
  private ws?: WebSocket;
  private messageHandlers: Map<string, (data: any) => void> = new Map();
  private messageId = 0;

  async connect(): Promise<void> {
    const wsUrl = `ws://${this.config.host}:${this.config.port}/ws`;
    
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(wsUrl, {
        headers: this.config.headers,
      });

      this.ws.on('open', () => {
        resolve();
      });

      this.ws.on('error', (error) => {
        reject(new Error(`WebSocket connection failed: ${error.message}`));
      });

      this.ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          const handler = this.messageHandlers.get(message.id);
          if (handler) {
            handler(message);
            this.messageHandlers.delete(message.id);
          }
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      });
    });
  }

  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.close();
      this.ws = undefined;
    }
  }

  async translate(request: TranslationRequest): Promise<TransportTestResult> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return {
        success: false,
        error: new Error('WebSocket not connected'),
        latency: 0,
      };
    }

    const startTime = performance.now();
    const messageId = `msg-${++this.messageId}`;

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.messageHandlers.delete(messageId);
        resolve({
          success: false,
          error: new Error('WebSocket request timeout'),
          latency: performance.now() - startTime,
        });
      }, this.config.timeout || 30000);

      this.messageHandlers.set(messageId, (response) => {
        clearTimeout(timeout);
        const latency = performance.now() - startTime;
        this.recordMetric('latency', latency);

        if (response.error) {
          resolve({
            success: false,
            error: new Error(response.error),
            latency,
          });
        } else {
          resolve({
            success: true,
            response: {
              translatedText: response.translatedText,
              detectedLanguage: response.detectedLanguage,
              alternatives: response.alternatives,
              confidence: response.confidence,
              processingTime: latency,
              metadata: response.metadata,
            },
            latency,
          });
        }
      });

      this.ws!.send(JSON.stringify({
        id: messageId,
        type: 'translate',
        payload: {
          text: request.text,
          source: request.source,
          target: request.target,
          alternatives: request.alternatives,
          ...request.metadata,
        },
      }));
    });
  }
}

export class TransportTestHarness {
  private testers: Map<TransportMode, TransportTester> = new Map();
  private containerManager?: ContainerManager;

  constructor(containerManager?: ContainerManager) {
    this.containerManager = containerManager;
  }

  registerTester(mode: TransportMode, tester: TransportTester): void {
    this.testers.set(mode, tester);
  }

  async setupHttpTester(container?: RunningContainer): Promise<HttpTransportTester> {
    const port = container?.ports['5000'] || 5000;
    const tester = new HttpTransportTester({
      mode: 'http',
      host: 'localhost',
      port,
    });
    
    await tester.connect();
    this.registerTester('http', tester);
    return tester;
  }

  async setupGrpcTester(port: number, protoPath: string): Promise<GrpcTransportTester> {
    const tester = new GrpcTransportTester(
      {
        mode: 'grpc',
        host: 'localhost',
        port,
      },
      protoPath
    );
    
    await tester.connect();
    this.registerTester('grpc', tester);
    return tester;
  }

  async setupWebSocketTester(port: number): Promise<WebSocketTransportTester> {
    const tester = new WebSocketTransportTester({
      mode: 'websocket',
      host: 'localhost',
      port,
    });
    
    await tester.connect();
    this.registerTester('websocket', tester);
    return tester;
  }

  async testAllTransports(request: TranslationRequest): Promise<Map<TransportMode, TransportTestResult>> {
    const results = new Map<TransportMode, TransportTestResult>();
    
    for (const [mode, tester] of this.testers.entries()) {
      try {
        const result = await tester.translate(request);
        results.set(mode, result);
      } catch (error) {
        results.set(mode, {
          success: false,
          error: error as Error,
          latency: 0,
        });
      }
    }
    
    return results;
  }

  async compareTransports(requests: TranslationRequest[]): Promise<{
    results: Map<TransportMode, TransportTestResult[]>;
    comparison: {
      fastest: TransportMode;
      mostReliable: TransportMode;
      metrics: Map<TransportMode, Record<string, any>>;
    };
  }> {
    const allResults = new Map<TransportMode, TransportTestResult[]>();
    
    for (const [mode, tester] of this.testers.entries()) {
      const results = await tester.testBatch(requests);
      allResults.set(mode, results);
    }
    
    // Calculate comparison metrics
    const metrics = new Map<TransportMode, Record<string, any>>();
    let fastestMode: TransportMode = 'http';
    let lowestAvgLatency = Infinity;
    let mostReliableMode: TransportMode = 'http';
    let highestSuccessRate = 0;
    
    for (const [mode, results] of allResults.entries()) {
      const successCount = results.filter(r => r.success).length;
      const successRate = successCount / results.length;
      const avgLatency = results.reduce((sum, r) => sum + r.latency, 0) / results.length;
      
      metrics.set(mode, {
        successRate,
        avgLatency,
        successCount,
        totalRequests: results.length,
      });
      
      if (avgLatency < lowestAvgLatency) {
        lowestAvgLatency = avgLatency;
        fastestMode = mode;
      }
      
      if (successRate > highestSuccessRate) {
        highestSuccessRate = successRate;
        mostReliableMode = mode;
      }
    }
    
    return {
      results: allResults,
      comparison: {
        fastest: fastestMode,
        mostReliable: mostReliableMode,
        metrics,
      },
    };
  }

  async cleanup(): Promise<void> {
    for (const tester of this.testers.values()) {
      await tester.disconnect();
    }
    this.testers.clear();
  }
}

// Test data generators
export function generateTestRequests(count: number): TranslationRequest[] {
  const languages = ['en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'zh'];
  const texts = [
    'Hello, world!',
    'The quick brown fox jumps over the lazy dog.',
    'Translation is the communication of the meaning of a source-language text by means of an equivalent target-language text.',
    'Machine translation is the task of automatically converting source text in one language to text in another language.',
    'Neural machine translation is an approach to machine translation that uses an artificial neural network.',
  ];
  
  const requests: TranslationRequest[] = [];
  
  for (let i = 0; i < count; i++) {
    const source = languages[Math.floor(Math.random() * languages.length)];
    let target = languages[Math.floor(Math.random() * languages.length)];
    while (target === source) {
      target = languages[Math.floor(Math.random() * languages.length)];
    }
    
    requests.push({
      text: texts[Math.floor(Math.random() * texts.length)],
      source,
      target,
      alternatives: Math.random() > 0.5 ? 3 : undefined,
      metadata: {
        requestId: `test-${i}`,
        timestamp: Date.now(),
      },
    });
  }
  
  return requests;
}