/**
 * In-Memory Cache Implementation
 * Provides fast local caching with configurable eviction policies
 */

import type { 
  CacheBackend, 
  CacheOptions, 
  CacheStats, 
  CacheEntry,
  CacheEvictionPolicy,
  EvictionPolicies
} from './cache-interface.js';

export interface MemoryCacheConfig {
  /**
   * Max entries (0 = unlimited)
   */
  maxEntries?: number;

  /**
   * Max memory size in bytes (0 = unlimited)
   */
  maxSize?: number;

  /**
   * Default TTL in seconds
   */
  defaultTTL?: number;

  /**
   * Eviction policy
   */
  evictionPolicy?: keyof typeof EvictionPolicies | CacheEvictionPolicy;

  /**
   * Check interval for TTL cleanup (ms)
   */
  cleanupInterval?: number;

  /**
   * Enable automatic cleanup
   */
  autoCleanup?: boolean;
}

export class MemoryCache implements CacheBackend {
  private cache = new Map<string, CacheEntry<any>>();
  private config: Required<MemoryCacheConfig>;
  private cleanupTimer?: NodeJS.Timer;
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
  private evictionPolicy: CacheEvictionPolicy;

  constructor(config: MemoryCacheConfig = {}) {
    this.config = {
      maxEntries: config.maxEntries || 10000,
      maxSize: config.maxSize || 100 * 1024 * 1024, // 100MB default
      defaultTTL: config.defaultTTL || 3600,
      evictionPolicy: config.evictionPolicy || 'LRU',
      cleanupInterval: config.cleanupInterval || 60000, // 1 minute
      autoCleanup: config.autoCleanup ?? true
    };

    // Set eviction policy
    if (typeof this.config.evictionPolicy === 'string') {
      this.evictionPolicy = EvictionPolicies[this.config.evictionPolicy];
    } else {
      this.evictionPolicy = this.config.evictionPolicy;
    }

    if (this.config.autoCleanup) {
      this.startCleanup();
    }
  }

  private startCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, this.config.cleanupInterval);
  }

  private stopCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }

  private cleanup(): void {
    const now = Date.now();
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.cache) {
      if (entry.metadata.expiresAt && now > entry.metadata.expiresAt) {
        keysToDelete.push(key);
      }
    }

    for (const key of keysToDelete) {
      this.cache.delete(key);
      this.stats.evictions++;
    }

    this.updateStats();
  }

  private evictEntries(): void {
    if (this.config.maxEntries <= 0 && this.config.maxSize <= 0) return;

    const entries = Array.from(this.cache.values());
    const currentSize = this.calculateSize();

    // Check if eviction is needed
    const needsEviction = 
      (this.config.maxEntries > 0 && this.cache.size > this.config.maxEntries) ||
      (this.config.maxSize > 0 && currentSize > this.config.maxSize);

    if (!needsEviction) return;

    // Sort entries by eviction policy
    entries.sort((a, b) => this.evictionPolicy.compare(a, b));

    // Evict entries until we're under limits
    for (const entry of entries) {
      if (this.evictionPolicy.shouldEvict(entry, currentSize, this.config.maxSize)) {
        this.cache.delete(entry.metadata.key);
        this.stats.evictions++;

        const newSize = this.calculateSize();
        if (
          (this.config.maxEntries <= 0 || this.cache.size <= this.config.maxEntries) &&
          (this.config.maxSize <= 0 || newSize <= this.config.maxSize)
        ) {
          break;
        }
      }
    }
  }

  private calculateSize(): number {
    let totalSize = 0;
    for (const entry of this.cache.values()) {
      totalSize += entry.metadata.size;
    }
    return totalSize;
  }

  private getKey(key: string, options?: CacheOptions): string {
    const namespace = options?.namespace || 'default';
    return `${namespace}:${key}`;
  }

  private updateStats(): void {
    this.stats.entries = this.cache.size;
    this.stats.size = this.calculateSize();
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }

  async get<T>(key: string, options?: CacheOptions): Promise<T | undefined> {
    const fullKey = this.getKey(key, options);
    const entry = this.cache.get(fullKey);

    if (!entry) {
      this.stats.misses++;
      this.updateStats();
      return undefined;
    }

    // Check TTL
    if (entry.metadata.expiresAt && Date.now() > entry.metadata.expiresAt) {
      this.cache.delete(fullKey);
      this.stats.misses++;
      this.stats.evictions++;
      this.updateStats();
      return undefined;
    }

    // Update access metadata
    entry.metadata.lastAccessed = Date.now();
    entry.metadata.accessCount++;

    this.stats.hits++;
    this.updateStats();

    return entry.value as T;
  }

  async set<T>(key: string, value: T, options?: CacheOptions): Promise<void> {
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
        size: this.estimateSize(value),
        tags: options?.tags,
        priority: options?.priority || 5
      }
    };

    this.cache.set(fullKey, entry);
    this.stats.writes++;

    // Check if eviction is needed
    this.evictEntries();
    this.updateStats();
  }

  async delete(key: string, options?: CacheOptions): Promise<boolean> {
    const fullKey = this.getKey(key, options);
    const deleted = this.cache.delete(fullKey);
    
    if (deleted) {
      this.stats.deletes++;
      this.updateStats();
    }
    
    return deleted;
  }

  async has(key: string, options?: CacheOptions): Promise<boolean> {
    const fullKey = this.getKey(key, options);
    const entry = this.cache.get(fullKey);
    
    if (!entry) return false;
    
    // Check TTL
    if (entry.metadata.expiresAt && Date.now() > entry.metadata.expiresAt) {
      this.cache.delete(fullKey);
      return false;
    }
    
    return true;
  }

  async clear(options?: { namespace?: string; tags?: string[] }): Promise<void> {
    if (options?.tags) {
      // Clear by tags
      const keysToDelete: string[] = [];
      for (const [key, entry] of this.cache) {
        if (entry.metadata.tags?.some(tag => options.tags!.includes(tag))) {
          keysToDelete.push(key);
        }
      }
      for (const key of keysToDelete) {
        this.cache.delete(key);
        this.stats.evictions++;
      }
    } else if (options?.namespace) {
      // Clear by namespace
      const prefix = `${options.namespace}:`;
      const keysToDelete: string[] = [];
      for (const key of this.cache.keys()) {
        if (key.startsWith(prefix)) {
          keysToDelete.push(key);
        }
      }
      for (const key of keysToDelete) {
        this.cache.delete(key);
        this.stats.evictions++;
      }
    } else {
      // Clear all
      this.stats.evictions += this.cache.size;
      this.cache.clear();
    }
    
    this.updateStats();
  }

  async stats(): Promise<CacheStats> {
    this.updateStats();
    return { ...this.stats };
  }

  async mget<T>(keys: string[], options?: CacheOptions): Promise<Map<string, T>> {
    const result = new Map<string, T>();
    
    for (const key of keys) {
      const value = await this.get<T>(key, options);
      if (value !== undefined) {
        result.set(key, value);
      }
    }
    
    return result;
  }

  async mset<T>(entries: Map<string, T>, options?: CacheOptions): Promise<void> {
    for (const [key, value] of entries) {
      await this.set(key, value, options);
    }
  }

  async mdel(keys: string[], options?: CacheOptions): Promise<number> {
    let deletedCount = 0;
    
    for (const key of keys) {
      if (await this.delete(key, options)) {
        deletedCount++;
      }
    }
    
    return deletedCount;
  }

  async keys(pattern?: string, options?: CacheOptions): Promise<string[]> {
    const namespace = options?.namespace || 'default';
    const prefix = `${namespace}:`;
    const keys: string[] = [];
    
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        const cleanKey = key.substring(prefix.length);
        if (!pattern || this.matchPattern(cleanKey, pattern)) {
          keys.push(cleanKey);
        }
      }
    }
    
    return keys;
  }

  async touch(key: string, options?: CacheOptions): Promise<boolean> {
    const fullKey = this.getKey(key, options);
    const entry = this.cache.get(fullKey);
    
    if (entry) {
      entry.metadata.lastAccessed = Date.now();
      entry.metadata.accessCount++;
      return true;
    }
    
    return false;
  }

  async getEntry<T>(key: string, options?: CacheOptions): Promise<CacheEntry<T> | undefined> {
    const fullKey = this.getKey(key, options);
    const entry = this.cache.get(fullKey);
    
    if (!entry) return undefined;
    
    // Check TTL
    if (entry.metadata.expiresAt && Date.now() > entry.metadata.expiresAt) {
      this.cache.delete(fullKey);
      return undefined;
    }
    
    return entry as CacheEntry<T>;
  }

  async invalidateByTags(tags: string[], options?: CacheOptions): Promise<number> {
    let invalidatedCount = 0;
    const keysToDelete: string[] = [];
    
    for (const [key, entry] of this.cache) {
      if (entry.metadata.tags?.some(tag => tags.includes(tag))) {
        keysToDelete.push(key);
        invalidatedCount++;
      }
    }
    
    for (const key of keysToDelete) {
      this.cache.delete(key);
    }
    
    this.stats.evictions += invalidatedCount;
    this.updateStats();
    
    return invalidatedCount;
  }

  async disconnect(): Promise<void> {
    this.stopCleanup();
    this.cache.clear();
  }

  async ping(): Promise<boolean> {
    return true;
  }

  private estimateSize(value: any): number {
    try {
      return JSON.stringify(value).length;
    } catch {
      return 0;
    }
  }

  private matchPattern(str: string, pattern: string): boolean {
    // Simple glob pattern matching (* and ?)
    const regexPattern = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    
    return new RegExp(`^${regexPattern}$`).test(str);
  }
}