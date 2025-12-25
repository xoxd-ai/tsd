/**
 * Redis Cache Implementation
 * Provides distributed caching with Redis backend
 */

import { Redis } from 'ioredis';
import type { 
  CacheBackend, 
  CacheOptions, 
  CacheStats, 
  CacheEntry,
  CacheSerializer 
} from './cache-interface.js';

export interface RedisCacheConfig {
  /**
   * Redis connection options
   */
  redis?: {
    host?: string;
    port?: number;
    password?: string;
    db?: number;
    keyPrefix?: string;
    enableOfflineQueue?: boolean;
    retryStrategy?: (times: number) => number | void;
  };

  /**
   * Max memory in bytes (0 = unlimited)
   */
  maxMemory?: number;

  /**
   * Default TTL in seconds
   */
  defaultTTL?: number;

  /**
   * Enable compression for large values
   */
  enableCompression?: boolean;

  /**
   * Compression threshold in bytes
   */
  compressionThreshold?: number;

  /**
   * Custom serializer
   */
  serializer?: CacheSerializer<any>;
}

export class RedisCache implements CacheBackend {
  private client: Redis;
  private config: Required<RedisCacheConfig>;
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    evictions: 0,
    writes: 0,
    deletes: 0,
    size: 0,
    entries: 0,
    hitRate: 0
  };

  constructor(config: RedisCacheConfig = {}) {
    this.config = {
      redis: {
        host: 'localhost',
        port: 6379,
        keyPrefix: 'tsd:cache:',
        enableOfflineQueue: false,
        retryStrategy: (times) => Math.min(times * 50, 2000),
        ...config.redis
      },
      maxMemory: config.maxMemory || 0,
      defaultTTL: config.defaultTTL || 3600,
      enableCompression: config.enableCompression ?? true,
      compressionThreshold: config.compressionThreshold || 1024,
      serializer: config.serializer || this.createDefaultSerializer()
    };

    this.client = new Redis(this.config.redis);
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.client.on('error', (err) => {
      console.error('[RedisCache] Error:', err);
    });

    this.client.on('connect', () => {
      console.log('[RedisCache] Connected to Redis');
    });
  }

  private createDefaultSerializer(): CacheSerializer<any> {
    const { gzip, gunzip } = require('node:zlib');
    const { promisify } = require('node:util');
    const compress = promisify(gzip);
    const decompress = promisify(gunzip);

    return {
      serialize: async (value: any) => {
        const json = JSON.stringify(value);
        if (this.config.enableCompression && json.length > this.config.compressionThreshold) {
          const compressed = await compress(json);
          return compressed.toString('base64');
        }
        return json;
      },
      deserialize: async (data: string | Buffer) => {
        const str = data.toString();
        try {
          // Check if it's compressed (base64 encoded)
          if (this.config.enableCompression && /^[A-Za-z0-9+/]+=*$/.test(str)) {
            const buffer = Buffer.from(str, 'base64');
            const decompressed = await decompress(buffer);
            return JSON.parse(decompressed.toString());
          }
          return JSON.parse(str);
        } catch {
          return data;
        }
      }
    };
  }

  private getKey(key: string, options?: CacheOptions): string {
    const namespace = options?.namespace || 'default';
    return `${namespace}:${key}`;
  }

  async connect(): Promise<void> {
    if (this.client.status === 'ready') return;
    await this.client.connect();
  }

  async disconnect(): Promise<void> {
    await this.client.quit();
  }

  async ping(): Promise<boolean> {
    try {
      const result = await this.client.ping();
      return result === 'PONG';
    } catch {
      return false;
    }
  }

  async get<T>(key: string, options?: CacheOptions): Promise<T | undefined> {
    try {
      const fullKey = this.getKey(key, options);
      const data = await this.client.get(fullKey);
      
      if (!data) {
        this.stats.misses++;
        this.updateHitRate();
        return undefined;
      }

      this.stats.hits++;
      this.updateHitRate();

      // Update access metadata
      await this.updateAccessMetadata(fullKey);

      const parsed = await this.config.serializer.deserialize(data);
      return parsed.value !== undefined ? parsed.value : parsed;
    } catch (error) {
      console.error('[RedisCache] Get error:', error);
      this.stats.misses++;
      return undefined;
    }
  }

  async set<T>(key: string, value: T, options?: CacheOptions): Promise<void> {
    try {
      const fullKey = this.getKey(key, options);
      const ttl = options?.ttl ?? this.config.defaultTTL;
      
      const entry: CacheEntry<T> = {
        value,
        metadata: {
          key: fullKey,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          expiresAt: ttl > 0 ? Date.now() + (ttl * 1000) : undefined,
          accessCount: 0,
          lastAccessed: Date.now(),
          size: JSON.stringify(value).length,
          tags: options?.tags,
          priority: options?.priority || 5
        }
      };

      const serialized = await this.config.serializer.serialize(entry);
      
      if (ttl > 0) {
        await this.client.setex(fullKey, ttl, serialized);
      } else {
        await this.client.set(fullKey, serialized);
      }

      // Store tags in separate sets for efficient tag-based invalidation
      if (options?.tags) {
        for (const tag of options.tags) {
          await this.client.sadd(`tag:${tag}`, fullKey);
        }
      }

      this.stats.writes++;
    } catch (error) {
      console.error('[RedisCache] Set error:', error);
      throw error;
    }
  }

  async delete(key: string, options?: CacheOptions): Promise<boolean> {
    try {
      const fullKey = this.getKey(key, options);
      const result = await this.client.del(fullKey);
      
      if (result > 0) {
        this.stats.deletes++;
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('[RedisCache] Delete error:', error);
      return false;
    }
  }

  async has(key: string, options?: CacheOptions): Promise<boolean> {
    const fullKey = this.getKey(key, options);
    const exists = await this.client.exists(fullKey);
    return exists === 1;
  }

  async clear(options?: { namespace?: string; tags?: string[] }): Promise<void> {
    try {
      if (options?.tags) {
        // Clear by tags
        let deletedCount = 0;
        for (const tag of options.tags) {
          const keys = await this.client.smembers(`tag:${tag}`);
          if (keys.length > 0) {
            deletedCount += await this.client.del(...keys);
            await this.client.del(`tag:${tag}`);
          }
        }
        this.stats.evictions += deletedCount;
      } else if (options?.namespace) {
        // Clear by namespace
        const pattern = `${options.namespace}:*`;
        const keys = await this.keys(pattern);
        if (keys.length > 0) {
          const deletedCount = await this.client.del(...keys);
          this.stats.evictions += deletedCount;
        }
      } else {
        // Clear all (be careful!)
        await this.client.flushdb();
        this.stats.evictions = this.stats.entries;
        this.stats.entries = 0;
        this.stats.size = 0;
      }
    } catch (error) {
      console.error('[RedisCache] Clear error:', error);
      throw error;
    }
  }

  async stats(): Promise<CacheStats> {
    try {
      const info = await this.client.info('memory');
      const usedMemory = parseInt(info.match(/used_memory:(\d+)/)?.[1] || '0');
      
      this.stats.size = usedMemory;
      this.stats.entries = await this.client.dbsize();
      
      return { ...this.stats };
    } catch (error) {
      console.error('[RedisCache] Stats error:', error);
      return this.stats;
    }
  }

  async mget<T>(keys: string[], options?: CacheOptions): Promise<Map<string, T>> {
    try {
      const fullKeys = keys.map(k => this.getKey(k, options));
      const values = await this.client.mget(...fullKeys);
      
      const result = new Map<string, T>();
      for (let i = 0; i < keys.length; i++) {
        if (values[i]) {
          const parsed = await this.config.serializer.deserialize(values[i]!);
          const value = parsed.value !== undefined ? parsed.value : parsed;
          result.set(keys[i], value);
          this.stats.hits++;
        } else {
          this.stats.misses++;
        }
      }
      
      this.updateHitRate();
      return result;
    } catch (error) {
      console.error('[RedisCache] Mget error:', error);
      return new Map();
    }
  }

  async mset<T>(entries: Map<string, T>, options?: CacheOptions): Promise<void> {
    const pipeline = this.client.pipeline();
    const ttl = options?.ttl ?? this.config.defaultTTL;

    for (const [key, value] of entries) {
      const fullKey = this.getKey(key, options);
      const entry: CacheEntry<T> = {
        value,
        metadata: {
          key: fullKey,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          expiresAt: ttl > 0 ? Date.now() + (ttl * 1000) : undefined,
          accessCount: 0,
          lastAccessed: Date.now(),
          size: JSON.stringify(value).length,
          tags: options?.tags,
          priority: options?.priority || 5
        }
      };

      const serialized = await this.config.serializer.serialize(entry);
      
      if (ttl > 0) {
        pipeline.setex(fullKey, ttl, serialized);
      } else {
        pipeline.set(fullKey, serialized);
      }

      // Add to tags
      if (options?.tags) {
        for (const tag of options.tags) {
          pipeline.sadd(`tag:${tag}`, fullKey);
        }
      }
    }

    await pipeline.exec();
    this.stats.writes += entries.size;
  }

  async mdel(keys: string[], options?: CacheOptions): Promise<number> {
    const fullKeys = keys.map(k => this.getKey(k, options));
    const result = await this.client.del(...fullKeys);
    this.stats.deletes += result;
    return result;
  }

  async keys(pattern?: string, options?: CacheOptions): Promise<string[]> {
    const namespace = options?.namespace || 'default';
    const searchPattern = pattern || '*';
    const fullPattern = `${namespace}:${searchPattern}`;
    
    // Use SCAN for production to avoid blocking
    const keys: string[] = [];
    const stream = this.client.scanStream({
      match: fullPattern,
      count: 100
    });

    return new Promise((resolve, reject) => {
      stream.on('data', (resultKeys) => {
        keys.push(...resultKeys);
      });
      stream.on('end', () => {
        // Remove namespace prefix from keys
        const cleanKeys = keys.map(k => k.replace(`${namespace}:`, ''));
        resolve(cleanKeys);
      });
      stream.on('error', reject);
    });
  }

  async touch(key: string, options?: CacheOptions): Promise<boolean> {
    const fullKey = this.getKey(key, options);
    const exists = await this.client.exists(fullKey);
    
    if (exists) {
      await this.updateAccessMetadata(fullKey);
      return true;
    }
    
    return false;
  }

  async getEntry<T>(key: string, options?: CacheOptions): Promise<CacheEntry<T> | undefined> {
    try {
      const fullKey = this.getKey(key, options);
      const data = await this.client.get(fullKey);
      
      if (!data) {
        return undefined;
      }

      const parsed = await this.config.serializer.deserialize(data);
      return parsed as CacheEntry<T>;
    } catch (error) {
      console.error('[RedisCache] GetEntry error:', error);
      return undefined;
    }
  }

  async invalidateByTags(tags: string[], options?: CacheOptions): Promise<number> {
    let invalidatedCount = 0;
    
    for (const tag of tags) {
      const keys = await this.client.smembers(`tag:${tag}`);
      if (keys.length > 0) {
        invalidatedCount += await this.client.del(...keys);
        await this.client.del(`tag:${tag}`);
      }
    }
    
    this.stats.evictions += invalidatedCount;
    return invalidatedCount;
  }

  private async updateAccessMetadata(key: string): Promise<void> {
    const data = await this.client.get(key);
    if (!data) return;

    try {
      const entry = await this.config.serializer.deserialize(data);
      if (entry.metadata) {
        entry.metadata.lastAccessed = Date.now();
        entry.metadata.accessCount++;
        
        const serialized = await this.config.serializer.serialize(entry);
        const ttl = await this.client.ttl(key);
        
        if (ttl > 0) {
          await this.client.setex(key, ttl, serialized);
        } else {
          await this.client.set(key, serialized);
        }
      }
    } catch {
      // Ignore metadata update errors
    }
  }

  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }
}