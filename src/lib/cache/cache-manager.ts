/**
 * Unified Cache Manager
 * Provides intelligent cache backend selection and management
 */

import type { 
  CacheBackend, 
  CacheOptions, 
  CacheStats, 
  CacheEntry,
  CacheWarmer,
  CacheSynchronizer
} from './cache-interface.js';
import { RedisCache, type RedisCacheConfig } from './redis-cache.js';
import { MemoryCache, type MemoryCacheConfig } from './memory-cache.js';
import { FileCache, type FileCacheConfig } from './file-cache.js';

export type CacheStrategy = 'redis' | 'memory' | 'file' | 'hybrid' | 'auto';

export interface CacheManagerConfig {
  /**
   * Cache strategy
   */
  strategy?: CacheStrategy;

  /**
   * Redis configuration
   */
  redis?: RedisCacheConfig;

  /**
   * Memory cache configuration
   */
  memory?: MemoryCacheConfig;

  /**
   * File cache configuration
   */
  file?: FileCacheConfig;

  /**
   * Enable multi-tier caching (L1: memory, L2: redis/file)
   */
  multiTier?: boolean;

  /**
   * Write-through to all tiers
   */
  writeThrough?: boolean;

  /**
   * Cache warmers
   */
  warmers?: CacheWarmer[];

  /**
   * Cache synchronizer for multi-instance
   */
  synchronizer?: CacheSynchronizer;

  /**
   * Enable metrics collection
   */
  enableMetrics?: boolean;

  /**
   * Fallback strategy when primary fails
   */
  fallbackStrategy?: 'memory' | 'file' | 'none';
}

export class CacheManager implements CacheBackend {
  private config: CacheManagerConfig;
  private backends: Map<string, CacheBackend> = new Map();
  private primaryBackend!: CacheBackend;
  private l1Cache?: CacheBackend;
  private l2Cache?: CacheBackend;
  private warmers: CacheWarmer[] = [];
  private synchronizer?: CacheSynchronizer;
  private metricsCollector?: MetricsCollector;

  constructor(config: CacheManagerConfig = {}) {
    this.config = {
      strategy: config.strategy || 'auto',
      multiTier: config.multiTier ?? true,
      writeThrough: config.writeThrough ?? true,
      enableMetrics: config.enableMetrics ?? true,
      fallbackStrategy: config.fallbackStrategy || 'memory',
      ...config
    };

    this.initializeBackends();
    this.setupSynchronization();
    this.setupWarmers();

    if (this.config.enableMetrics) {
      this.metricsCollector = new MetricsCollector();
    }
  }

  private initializeBackends(): void {
    // Initialize available backends
    if (this.config.memory || this.shouldUseMemory()) {
      this.backends.set('memory', new MemoryCache(this.config.memory));
    }

    if (this.config.redis || this.shouldUseRedis()) {
      try {
        this.backends.set('redis', new RedisCache(this.config.redis));
      } catch (error) {
        console.warn('[CacheManager] Redis initialization failed:', error);
      }
    }

    if (this.config.file || this.shouldUseFile()) {
      const fileConfig = this.config.file || {
        cacheDir: './.tsd-cache'
      };
      this.backends.set('file', new FileCache(fileConfig));
    }

    // Setup cache tiers based on strategy
    this.setupCacheTiers();
  }

  private shouldUseMemory(): boolean {
    return ['memory', 'hybrid', 'auto'].includes(this.config.strategy!);
  }

  private shouldUseRedis(): boolean {
    return ['redis', 'hybrid', 'auto'].includes(this.config.strategy!);
  }

  private shouldUseFile(): boolean {
    return ['file', 'auto'].includes(this.config.strategy!);
  }

  private setupCacheTiers(): void {
    switch (this.config.strategy) {
      case 'redis':
        this.primaryBackend = this.backends.get('redis') || this.createFallback();
        if (this.config.multiTier && this.backends.has('memory')) {
          this.l1Cache = this.backends.get('memory');
          this.l2Cache = this.primaryBackend;
        }
        break;

      case 'memory':
        this.primaryBackend = this.backends.get('memory')!;
        break;

      case 'file':
        this.primaryBackend = this.backends.get('file')!;
        if (this.config.multiTier && this.backends.has('memory')) {
          this.l1Cache = this.backends.get('memory');
          this.l2Cache = this.primaryBackend;
        }
        break;

      case 'hybrid':
        // Use memory as L1, Redis as L2
        this.l1Cache = this.backends.get('memory');
        this.l2Cache = this.backends.get('redis') || this.backends.get('file');
        this.primaryBackend = this.l2Cache || this.l1Cache!;
        break;

      case 'auto':
      default:
        // Auto-detect best strategy
        if (this.backends.has('redis')) {
          this.primaryBackend = this.backends.get('redis')!;
          if (this.backends.has('memory')) {
            this.l1Cache = this.backends.get('memory');
            this.l2Cache = this.primaryBackend;
          }
        } else if (this.backends.has('memory')) {
          this.primaryBackend = this.backends.get('memory')!;
          if (this.backends.has('file')) {
            this.l2Cache = this.backends.get('file');
          }
        } else {
          this.primaryBackend = this.backends.get('file')!;
        }
        break;
    }
  }

  private createFallback(): CacheBackend {
    console.warn('[CacheManager] Primary backend failed, using fallback strategy');
    
    switch (this.config.fallbackStrategy) {
      case 'memory':
        return new MemoryCache(this.config.memory);
      case 'file':
        return new FileCache(this.config.file || { cacheDir: './.tsd-cache' });
      default:
        throw new Error('No cache backend available');
    }
  }

  private setupSynchronization(): void {
    if (this.config.synchronizer) {
      this.synchronizer = this.config.synchronizer;
      
      // Subscribe to cache updates from other instances
      this.synchronizer.subscribe(async (operation, key, value) => {
        switch (operation) {
          case 'set':
            if (key && value !== undefined) {
              // Update local caches without broadcasting again
              if (this.l1Cache) await this.l1Cache.set(key, value);
              if (this.l2Cache) await this.l2Cache.set(key, value);
            }
            break;
          case 'delete':
            if (key) {
              if (this.l1Cache) await this.l1Cache.delete(key);
              if (this.l2Cache) await this.l2Cache.delete(key);
            }
            break;
          case 'clear':
            if (this.l1Cache) await this.l1Cache.clear();
            if (this.l2Cache) await this.l2Cache.clear();
            break;
        }
      });
    }
  }

  private setupWarmers(): void {
    if (this.config.warmers) {
      this.warmers = this.config.warmers;
      
      // Schedule warmers
      for (const warmer of this.warmers) {
        if (warmer.schedule) {
          // Simple interval-based scheduling
          const interval = this.parseSchedule(warmer.schedule);
          if (interval > 0) {
            setInterval(() => this.warmCache(warmer), interval);
          }
        }
      }
    }
  }

  private parseSchedule(schedule: string): number {
    // Simple parsing: "5m" = 5 minutes, "1h" = 1 hour, etc.
    const match = schedule.match(/^(\d+)([smh])$/);
    if (!match) return 0;

    const value = parseInt(match[1]);
    const unit = match[2];

    switch (unit) {
      case 's': return value * 1000;
      case 'm': return value * 60 * 1000;
      case 'h': return value * 60 * 60 * 1000;
      default: return 0;
    }
  }

  private async warmCache(warmer: CacheWarmer): Promise<void> {
    try {
      await warmer.warm(this);
      console.log('[CacheManager] Cache warming completed');
    } catch (error) {
      console.error('[CacheManager] Cache warming failed:', error);
    }
  }

  async get<T>(key: string, options?: CacheOptions): Promise<T | undefined> {
    const startTime = Date.now();

    try {
      // Check L1 cache first
      if (this.l1Cache) {
        const value = await this.l1Cache.get<T>(key, options);
        if (value !== undefined) {
          this.recordMetric('get', 'hit', Date.now() - startTime, 'l1');
          return value;
        }
      }

      // Check L2 cache or primary backend
      const backend = this.l2Cache || this.primaryBackend;
      const value = await backend.get<T>(key, options);

      if (value !== undefined) {
        // Populate L1 cache
        if (this.l1Cache && this.config.multiTier) {
          await this.l1Cache.set(key, value, options);
        }
        this.recordMetric('get', 'hit', Date.now() - startTime, 'l2');
        return value;
      }

      this.recordMetric('get', 'miss', Date.now() - startTime);
      return undefined;
    } catch (error) {
      this.recordMetric('get', 'error', Date.now() - startTime);
      console.error('[CacheManager] Get error:', error);
      return undefined;
    }
  }

  async set<T>(key: string, value: T, options?: CacheOptions): Promise<void> {
    const startTime = Date.now();

    try {
      if (this.config.writeThrough) {
        // Write to all tiers
        const promises: Promise<void>[] = [];
        
        if (this.l1Cache) {
          promises.push(this.l1Cache.set(key, value, options));
        }
        
        promises.push(this.primaryBackend.set(key, value, options));
        
        await Promise.all(promises);
      } else {
        // Write only to primary
        await this.primaryBackend.set(key, value, options);
      }

      // Broadcast to other instances
      if (this.synchronizer) {
        await this.synchronizer.broadcast('set', key, value);
      }

      this.recordMetric('set', 'success', Date.now() - startTime);
    } catch (error) {
      this.recordMetric('set', 'error', Date.now() - startTime);
      console.error('[CacheManager] Set error:', error);
      throw error;
    }
  }

  async delete(key: string, options?: CacheOptions): Promise<boolean> {
    const startTime = Date.now();

    try {
      const promises: Promise<boolean>[] = [];
      
      if (this.l1Cache) {
        promises.push(this.l1Cache.delete(key, options));
      }
      
      promises.push(this.primaryBackend.delete(key, options));
      
      const results = await Promise.all(promises);
      const success = results.some(r => r);

      // Broadcast to other instances
      if (this.synchronizer && success) {
        await this.synchronizer.broadcast('delete', key);
      }

      this.recordMetric('delete', success ? 'success' : 'miss', Date.now() - startTime);
      return success;
    } catch (error) {
      this.recordMetric('delete', 'error', Date.now() - startTime);
      console.error('[CacheManager] Delete error:', error);
      return false;
    }
  }

  async has(key: string, options?: CacheOptions): Promise<boolean> {
    if (this.l1Cache) {
      const exists = await this.l1Cache.has(key, options);
      if (exists) return true;
    }
    
    return this.primaryBackend.has(key, options);
  }

  async clear(options?: { namespace?: string; tags?: string[] }): Promise<void> {
    const promises: Promise<void>[] = [];
    
    for (const backend of this.backends.values()) {
      promises.push(backend.clear(options));
    }
    
    await Promise.all(promises);

    // Broadcast to other instances
    if (this.synchronizer) {
      await this.synchronizer.broadcast('clear');
    }
  }

  async stats(): Promise<CacheStats> {
    const allStats: CacheStats[] = [];
    
    for (const backend of this.backends.values()) {
      allStats.push(await backend.stats());
    }
    
    // Aggregate stats
    return allStats.reduce((acc, stats) => ({
      hits: acc.hits + stats.hits,
      misses: acc.misses + stats.misses,
      evictions: acc.evictions + stats.evictions,
      writes: acc.writes + stats.writes,
      deletes: acc.deletes + stats.deletes,
      size: acc.size + stats.size,
      entries: acc.entries + stats.entries,
      hitRate: allStats.length > 0 
        ? allStats.reduce((sum, s) => sum + s.hitRate, 0) / allStats.length 
        : 0
    }), {
      hits: 0,
      misses: 0,
      evictions: 0,
      writes: 0,
      deletes: 0,
      size: 0,
      entries: 0,
      hitRate: 0
    });
  }

  async mget<T>(keys: string[], options?: CacheOptions): Promise<Map<string, T>> {
    // Try L1 cache first
    if (this.l1Cache) {
      const l1Results = await this.l1Cache.mget<T>(keys, options);
      const missingKeys = keys.filter(k => !l1Results.has(k));
      
      if (missingKeys.length === 0) {
        return l1Results;
      }
      
      // Get missing keys from L2/primary
      const l2Results = await this.primaryBackend.mget<T>(missingKeys, options);
      
      // Populate L1 cache with L2 results
      if (this.config.multiTier) {
        for (const [key, value] of l2Results) {
          await this.l1Cache.set(key, value, options);
        }
      }
      
      // Merge results
      return new Map([...l1Results, ...l2Results]);
    }
    
    return this.primaryBackend.mget(keys, options);
  }

  async mset<T>(entries: Map<string, T>, options?: CacheOptions): Promise<void> {
    if (this.config.writeThrough) {
      const promises: Promise<void>[] = [];
      
      if (this.l1Cache) {
        promises.push(this.l1Cache.mset(entries, options));
      }
      
      promises.push(this.primaryBackend.mset(entries, options));
      
      await Promise.all(promises);
    } else {
      await this.primaryBackend.mset(entries, options);
    }
  }

  async mdel(keys: string[], options?: CacheOptions): Promise<number> {
    const promises: Promise<number>[] = [];
    
    if (this.l1Cache) {
      promises.push(this.l1Cache.mdel(keys, options));
    }
    
    promises.push(this.primaryBackend.mdel(keys, options));
    
    const results = await Promise.all(promises);
    return Math.max(...results);
  }

  async keys(pattern?: string, options?: CacheOptions): Promise<string[]> {
    // Get keys from primary backend
    return this.primaryBackend.keys(pattern, options);
  }

  async touch(key: string, options?: CacheOptions): Promise<boolean> {
    const promises: Promise<boolean>[] = [];
    
    if (this.l1Cache) {
      promises.push(this.l1Cache.touch(key, options));
    }
    
    promises.push(this.primaryBackend.touch(key, options));
    
    const results = await Promise.all(promises);
    return results.some(r => r);
  }

  async getEntry<T>(key: string, options?: CacheOptions): Promise<CacheEntry<T> | undefined> {
    // Try L1 first
    if (this.l1Cache) {
      const entry = await this.l1Cache.getEntry<T>(key, options);
      if (entry) return entry;
    }
    
    return this.primaryBackend.getEntry(key, options);
  }

  async invalidateByTags(tags: string[], options?: CacheOptions): Promise<number> {
    const promises: Promise<number>[] = [];
    
    for (const backend of this.backends.values()) {
      promises.push(backend.invalidateByTags(tags, options));
    }
    
    const results = await Promise.all(promises);
    return Math.max(...results);
  }

  async connect(): Promise<void> {
    const promises: Promise<void>[] = [];
    
    for (const backend of this.backends.values()) {
      if (backend.connect) {
        promises.push(backend.connect());
      }
    }
    
    await Promise.all(promises);
  }

  async disconnect(): Promise<void> {
    if (this.synchronizer) {
      this.synchronizer.unsubscribe();
    }

    const promises: Promise<void>[] = [];
    
    for (const backend of this.backends.values()) {
      if (backend.disconnect) {
        promises.push(backend.disconnect());
      }
    }
    
    await Promise.all(promises);
  }

  async ping(): Promise<boolean> {
    try {
      const results = await Promise.all(
        Array.from(this.backends.values()).map(b => 
          b.ping ? b.ping() : Promise.resolve(true)
        )
      );
      return results.every(r => r);
    } catch {
      return false;
    }
  }

  /**
   * Get metrics for monitoring
   */
  getMetrics(): any {
    return this.metricsCollector?.getMetrics() || {};
  }

  /**
   * Warm all caches with configured warmers
   */
  async warmAll(): Promise<void> {
    for (const warmer of this.warmers) {
      await this.warmCache(warmer);
    }
  }

  private recordMetric(
    operation: string, 
    result: string, 
    duration: number, 
    tier?: string
  ): void {
    if (this.metricsCollector) {
      this.metricsCollector.record(operation, result, duration, tier);
    }
  }
}

/**
 * Simple metrics collector
 */
class MetricsCollector {
  private metrics: Map<string, any> = new Map();

  record(operation: string, result: string, duration: number, tier?: string): void {
    const key = `${operation}_${result}${tier ? `_${tier}` : ''}`;
    const current = this.metrics.get(key) || { count: 0, totalDuration: 0 };
    
    this.metrics.set(key, {
      count: current.count + 1,
      totalDuration: current.totalDuration + duration,
      avgDuration: (current.totalDuration + duration) / (current.count + 1)
    });
  }

  getMetrics(): any {
    return Object.fromEntries(this.metrics);
  }
}