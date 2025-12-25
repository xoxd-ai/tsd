/**
 * File-based Cache Implementation
 * Provides persistent caching using filesystem
 */

import { readFile, writeFile, unlink, mkdir, readdir, stat, rmdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import * as crypto from 'node:crypto';
import type { 
  CacheBackend, 
  CacheOptions, 
  CacheStats, 
  CacheEntry 
} from './cache-interface.js';

export interface FileCacheConfig {
  /**
   * Base directory for cache files
   */
  cacheDir: string;

  /**
   * Default TTL in seconds
   */
  defaultTTL?: number;

  /**
   * Max cache size in bytes (0 = unlimited)
   */
  maxSize?: number;

  /**
   * File extension for cache files
   */
  fileExtension?: string;

  /**
   * Enable file compression
   */
  enableCompression?: boolean;

  /**
   * Cleanup interval in ms
   */
  cleanupInterval?: number;

  /**
   * Enable automatic cleanup
   */
  autoCleanup?: boolean;
}

export class FileCache implements CacheBackend {
  private config: Required<FileCacheConfig>;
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

  constructor(config: FileCacheConfig) {
    this.config = {
      cacheDir: config.cacheDir,
      defaultTTL: config.defaultTTL || 3600,
      maxSize: config.maxSize || 0,
      fileExtension: config.fileExtension || '.cache',
      enableCompression: config.enableCompression ?? false,
      cleanupInterval: config.cleanupInterval || 300000, // 5 minutes
      autoCleanup: config.autoCleanup ?? true
    };

    if (this.config.autoCleanup) {
      this.startCleanup();
    }
  }

  private async ensureDir(dir: string): Promise<void> {
    try {
      await mkdir(dir, { recursive: true });
    } catch (error) {
      if ((error as any).code !== 'EEXIST') {
        throw error;
      }
    }
  }

  private startCleanup(): void {
    this.cleanupTimer = setInterval(async () => {
      await this.cleanup();
    }, this.config.cleanupInterval);
  }

  private stopCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }

  private async cleanup(): Promise<void> {
    try {
      const files = await this.getAllCacheFiles();
      const now = Date.now();
      let evicted = 0;

      for (const file of files) {
        try {
          const content = await readFile(file, 'utf-8');
          const entry: CacheEntry<any> = JSON.parse(content);
          
          if (entry.metadata.expiresAt && now > entry.metadata.expiresAt) {
            await unlink(file);
            evicted++;
          }
        } catch {
          // Remove corrupted files
          await unlink(file);
          evicted++;
        }
      }

      this.stats.evictions += evicted;
      await this.updateStats();
    } catch (error) {
      console.error('[FileCache] Cleanup error:', error);
    }
  }

  private getFilePath(key: string, options?: CacheOptions): string {
    const namespace = options?.namespace || 'default';
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    const subdir = hash.substring(0, 2);
    const filename = hash.substring(2) + this.config.fileExtension;
    return join(this.config.cacheDir, namespace, subdir, filename);
  }

  private async getAllCacheFiles(namespace?: string): Promise<string[]> {
    const files: string[] = [];
    const baseDir = namespace 
      ? join(this.config.cacheDir, namespace)
      : this.config.cacheDir;

    try {
      const namespaces = namespace ? [namespace] : await readdir(baseDir);
      
      for (const ns of namespaces) {
        const nsDir = join(this.config.cacheDir, ns);
        try {
          const subdirs = await readdir(nsDir);
          
          for (const subdir of subdirs) {
            const subdirPath = join(nsDir, subdir);
            const dirFiles = await readdir(subdirPath);
            
            for (const file of dirFiles) {
              if (file.endsWith(this.config.fileExtension)) {
                files.push(join(subdirPath, file));
              }
            }
          }
        } catch {
          // Ignore missing directories
        }
      }
    } catch {
      // Cache directory doesn't exist yet
    }

    return files;
  }

  private async updateStats(): Promise<void> {
    const files = await this.getAllCacheFiles();
    let totalSize = 0;

    for (const file of files) {
      try {
        const stats = await stat(file);
        totalSize += stats.size;
      } catch {
        // File might have been deleted
      }
    }

    this.stats.entries = files.length;
    this.stats.size = totalSize;
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }

  async get<T>(key: string, options?: CacheOptions): Promise<T | undefined> {
    const filePath = this.getFilePath(key, options);
    
    try {
      const content = await readFile(filePath, 'utf-8');
      const entry: CacheEntry<T> = JSON.parse(content);
      
      // Check TTL
      if (entry.metadata.expiresAt && Date.now() > entry.metadata.expiresAt) {
        await unlink(filePath);
        this.stats.misses++;
        this.stats.evictions++;
        return undefined;
      }

      // Update access metadata
      entry.metadata.lastAccessed = Date.now();
      entry.metadata.accessCount++;
      await writeFile(filePath, JSON.stringify(entry, null, 2));

      this.stats.hits++;
      return entry.value;
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        this.stats.misses++;
      } else {
        console.error('[FileCache] Get error:', error);
      }
      return undefined;
    }
  }

  async set<T>(key: string, value: T, options?: CacheOptions): Promise<void> {
    const filePath = this.getFilePath(key, options);
    const ttl = options?.ttl ?? this.config.defaultTTL;
    
    const entry: CacheEntry<T> = {
      value,
      metadata: {
        key,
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

    await this.ensureDir(dirname(filePath));
    await writeFile(filePath, JSON.stringify(entry, null, 2));
    
    this.stats.writes++;

    // Check if we need to evict old entries
    if (this.config.maxSize > 0) {
      await this.evictIfNeeded();
    }
  }

  async delete(key: string, options?: CacheOptions): Promise<boolean> {
    const filePath = this.getFilePath(key, options);
    
    try {
      await unlink(filePath);
      this.stats.deletes++;
      return true;
    } catch (error) {
      if ((error as any).code !== 'ENOENT') {
        console.error('[FileCache] Delete error:', error);
      }
      return false;
    }
  }

  async has(key: string, options?: CacheOptions): Promise<boolean> {
    const filePath = this.getFilePath(key, options);
    
    try {
      const stats = await stat(filePath);
      return stats.isFile();
    } catch {
      return false;
    }
  }

  async clear(options?: { namespace?: string; tags?: string[] }): Promise<void> {
    if (options?.tags) {
      // Clear by tags
      const files = await this.getAllCacheFiles(options.namespace);
      let evicted = 0;

      for (const file of files) {
        try {
          const content = await readFile(file, 'utf-8');
          const entry: CacheEntry<any> = JSON.parse(content);
          
          if (entry.metadata.tags?.some(tag => options.tags!.includes(tag))) {
            await unlink(file);
            evicted++;
          }
        } catch {
          // Skip invalid files
        }
      }

      this.stats.evictions += evicted;
    } else if (options?.namespace) {
      // Clear namespace
      const nsDir = join(this.config.cacheDir, options.namespace);
      await this.removeDirectory(nsDir);
    } else {
      // Clear all
      await this.removeDirectory(this.config.cacheDir);
      await this.ensureDir(this.config.cacheDir);
    }
  }

  async stats(): Promise<CacheStats> {
    await this.updateStats();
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
    const files = await this.getAllCacheFiles(namespace);
    const keys: string[] = [];

    for (const file of files) {
      try {
        const content = await readFile(file, 'utf-8');
        const entry: CacheEntry<any> = JSON.parse(content);
        
        if (!pattern || this.matchPattern(entry.metadata.key, pattern)) {
          keys.push(entry.metadata.key);
        }
      } catch {
        // Skip invalid files
      }
    }

    return keys;
  }

  async touch(key: string, options?: CacheOptions): Promise<boolean> {
    const filePath = this.getFilePath(key, options);
    
    try {
      const content = await readFile(filePath, 'utf-8');
      const entry: CacheEntry<any> = JSON.parse(content);
      
      entry.metadata.lastAccessed = Date.now();
      entry.metadata.accessCount++;
      
      await writeFile(filePath, JSON.stringify(entry, null, 2));
      return true;
    } catch {
      return false;
    }
  }

  async getEntry<T>(key: string, options?: CacheOptions): Promise<CacheEntry<T> | undefined> {
    const filePath = this.getFilePath(key, options);
    
    try {
      const content = await readFile(filePath, 'utf-8');
      const entry: CacheEntry<T> = JSON.parse(content);
      
      // Check TTL
      if (entry.metadata.expiresAt && Date.now() > entry.metadata.expiresAt) {
        await unlink(filePath);
        return undefined;
      }
      
      return entry;
    } catch {
      return undefined;
    }
  }

  async invalidateByTags(tags: string[], options?: CacheOptions): Promise<number> {
    const files = await this.getAllCacheFiles(options?.namespace);
    let invalidatedCount = 0;

    for (const file of files) {
      try {
        const content = await readFile(file, 'utf-8');
        const entry: CacheEntry<any> = JSON.parse(content);
        
        if (entry.metadata.tags?.some(tag => tags.includes(tag))) {
          await unlink(file);
          invalidatedCount++;
        }
      } catch {
        // Skip invalid files
      }
    }

    this.stats.evictions += invalidatedCount;
    return invalidatedCount;
  }

  async connect(): Promise<void> {
    await this.ensureDir(this.config.cacheDir);
  }

  async disconnect(): Promise<void> {
    this.stopCleanup();
  }

  async ping(): Promise<boolean> {
    try {
      await stat(this.config.cacheDir);
      return true;
    } catch {
      return false;
    }
  }

  private async evictIfNeeded(): Promise<void> {
    if (this.config.maxSize <= 0) return;

    const currentSize = await this.calculateTotalSize();
    if (currentSize <= this.config.maxSize) return;

    // Get all files with their metadata
    const files = await this.getAllCacheFiles();
    const fileEntries: Array<{ path: string; entry: CacheEntry<any>; stats: any }> = [];

    for (const file of files) {
      try {
        const content = await readFile(file, 'utf-8');
        const entry: CacheEntry<any> = JSON.parse(content);
        const stats = await stat(file);
        fileEntries.push({ path: file, entry, stats });
      } catch {
        // Skip invalid files
      }
    }

    // Sort by LRU (least recently accessed first)
    fileEntries.sort((a, b) => 
      a.entry.metadata.lastAccessed - b.entry.metadata.lastAccessed
    );

    // Evict files until we're under the limit
    let evicted = 0;
    let newSize = currentSize;

    for (const { path, stats: fileStats } of fileEntries) {
      if (newSize <= this.config.maxSize * 0.9) break; // Keep 10% buffer
      
      await unlink(path);
      newSize -= fileStats.size;
      evicted++;
    }

    this.stats.evictions += evicted;
  }

  private async calculateTotalSize(): Promise<number> {
    const files = await this.getAllCacheFiles();
    let totalSize = 0;

    for (const file of files) {
      try {
        const stats = await stat(file);
        totalSize += stats.size;
      } catch {
        // File might have been deleted
      }
    }

    return totalSize;
  }

  private async removeDirectory(dir: string): Promise<void> {
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        
        if (entry.isDirectory()) {
          await this.removeDirectory(fullPath);
        } else {
          await unlink(fullPath);
        }
      }
      
      await rmdir(dir);
    } catch (error) {
      if ((error as any).code !== 'ENOENT') {
        console.error('[FileCache] Remove directory error:', error);
      }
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