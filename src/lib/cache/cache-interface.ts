/**
 * Distributed Cache Interface
 * Provides abstraction layer for multiple cache backends
 */

export interface CacheOptions {
  /**
   * Time-to-live in seconds
   * 0 means no expiration
   */
  ttl?: number;

  /**
   * Cache tags for group invalidation
   */
  tags?: string[];

  /**
   * Priority for eviction (higher = keep longer)
   */
  priority?: number;

  /**
   * Namespace for logical cache separation
   */
  namespace?: string;
}

export interface CacheEntry<T> {
  value: T;
  metadata: {
    key: string;
    createdAt: number;
    updatedAt: number;
    expiresAt?: number;
    accessCount: number;
    lastAccessed: number;
    size: number;
    tags?: string[];
    priority: number;
  };
}

export interface CacheStats {
  hits: number;
  misses: number;
  evictions: number;
  writes: number;
  deletes: number;
  size: number;
  entries: number;
  hitRate: number;
}

export interface CacheBackend {
  /**
   * Get value from cache
   */
  get<T>(key: string, options?: CacheOptions): Promise<T | undefined>;

  /**
   * Set value in cache
   */
  set<T>(key: string, value: T, options?: CacheOptions): Promise<void>;

  /**
   * Delete value from cache
   */
  delete(key: string, options?: CacheOptions): Promise<boolean>;

  /**
   * Check if key exists
   */
  has(key: string, options?: CacheOptions): Promise<boolean>;

  /**
   * Clear entire cache or by namespace/tags
   */
  clear(options?: { namespace?: string; tags?: string[] }): Promise<void>;

  /**
   * Get cache statistics
   */
  stats(): Promise<CacheStats>;

  /**
   * Get multiple values
   */
  mget<T>(keys: string[], options?: CacheOptions): Promise<Map<string, T>>;

  /**
   * Set multiple values
   */
  mset<T>(entries: Map<string, T>, options?: CacheOptions): Promise<void>;

  /**
   * Delete multiple values
   */
  mdel(keys: string[], options?: CacheOptions): Promise<number>;

  /**
   * Get all keys matching pattern
   */
  keys(pattern?: string, options?: CacheOptions): Promise<string[]>;

  /**
   * Touch key to update last accessed time
   */
  touch(key: string, options?: CacheOptions): Promise<boolean>;

  /**
   * Get entry with metadata
   */
  getEntry<T>(key: string, options?: CacheOptions): Promise<CacheEntry<T> | undefined>;

  /**
   * Invalidate cache by tags
   */
  invalidateByTags(tags: string[], options?: CacheOptions): Promise<number>;

  /**
   * Connect to backend (if needed)
   */
  connect?(): Promise<void>;

  /**
   * Disconnect from backend (if needed)
   */
  disconnect?(): Promise<void>;

  /**
   * Health check
   */
  ping?(): Promise<boolean>;
}

export interface CacheSerializer<T> {
  serialize(value: T): string | Buffer;
  deserialize(data: string | Buffer): T;
}

export interface CacheEvictionPolicy {
  /**
   * Should evict entry based on metadata
   */
  shouldEvict(entry: CacheEntry<any>, cacheSize: number, maxSize: number): boolean;

  /**
   * Compare entries for eviction priority (return < 0 if a should be evicted first)
   */
  compare(a: CacheEntry<any>, b: CacheEntry<any>): number;
}

/**
 * Common eviction policies
 */
export const EvictionPolicies = {
  /**
   * Least Recently Used
   */
  LRU: {
    shouldEvict: (entry: CacheEntry<any>, cacheSize: number, maxSize: number) => {
      return cacheSize > maxSize;
    },
    compare: (a: CacheEntry<any>, b: CacheEntry<any>) => {
      return a.metadata.lastAccessed - b.metadata.lastAccessed;
    }
  },

  /**
   * Least Frequently Used
   */
  LFU: {
    shouldEvict: (entry: CacheEntry<any>, cacheSize: number, maxSize: number) => {
      return cacheSize > maxSize;
    },
    compare: (a: CacheEntry<any>, b: CacheEntry<any>) => {
      const aFreq = a.metadata.accessCount / (Date.now() - a.metadata.createdAt);
      const bFreq = b.metadata.accessCount / (Date.now() - b.metadata.createdAt);
      return aFreq - bFreq;
    }
  },

  /**
   * Time-based expiration
   */
  TTL: {
    shouldEvict: (entry: CacheEntry<any>) => {
      return entry.metadata.expiresAt ? Date.now() > entry.metadata.expiresAt : false;
    },
    compare: (a: CacheEntry<any>, b: CacheEntry<any>) => {
      const aExpiry = a.metadata.expiresAt || Infinity;
      const bExpiry = b.metadata.expiresAt || Infinity;
      return aExpiry - bExpiry;
    }
  },

  /**
   * Priority-based
   */
  Priority: {
    shouldEvict: (entry: CacheEntry<any>, cacheSize: number, maxSize: number) => {
      return cacheSize > maxSize && entry.metadata.priority < 5;
    },
    compare: (a: CacheEntry<any>, b: CacheEntry<any>) => {
      return a.metadata.priority - b.metadata.priority;
    }
  }
} as const;

/**
 * Cache warming strategy
 */
export interface CacheWarmer {
  /**
   * Warm cache with initial data
   */
  warm(cache: CacheBackend): Promise<void>;

  /**
   * Get keys that should be warmed
   */
  getWarmKeys(): Promise<string[]>;

  /**
   * Schedule for warming (cron expression or interval)
   */
  schedule?: string;
}

/**
 * Cache synchronization for multi-instance deployments
 */
export interface CacheSynchronizer {
  /**
   * Broadcast cache update to other instances
   */
  broadcast(operation: 'set' | 'delete' | 'clear', key?: string, value?: any): Promise<void>;

  /**
   * Subscribe to cache updates from other instances
   */
  subscribe(
    callback: (operation: 'set' | 'delete' | 'clear', key?: string, value?: any) => void
  ): void;

  /**
   * Unsubscribe from updates
   */
  unsubscribe(): void;
}