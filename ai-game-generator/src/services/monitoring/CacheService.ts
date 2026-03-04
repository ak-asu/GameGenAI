import type { CacheMetrics } from '../../types/performance-models';
import type { GameSpecification, DetailedGameDesign, GameCode } from '../../types/game-models';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  accessCount: number;
  lastAccessed: number;
}

interface CacheStats {
  hits: number;
  misses: number;
  evictions: number;
  totalRequests: number;
}

export class CacheService {
  private gameSpecCache: Map<string, CacheEntry<GameSpecification>> = new Map();
  private gameDesignCache: Map<string, CacheEntry<DetailedGameDesign>> = new Map();
  private gameCodeCache: Map<string, CacheEntry<GameCode>> = new Map();
  private templateCache: Map<string, CacheEntry<string>> = new Map();
  
  private maxCacheSize: number = 100;
  private ttl: number = 30 * 60 * 1000; // 30 minutes
  private stats: CacheStats = { hits: 0, misses: 0, evictions: 0, totalRequests: 0 };

  // Game Specification Caching
  cacheGameSpecification(key: string, spec: GameSpecification): void {
    this.setCacheEntry(this.gameSpecCache, key, spec);
  }

  getGameSpecification(key: string): GameSpecification | null {
    return this.getCacheEntry(this.gameSpecCache, key);
  }

  // Game Design Caching
  cacheGameDesign(key: string, design: DetailedGameDesign): void {
    this.setCacheEntry(this.gameDesignCache, key, design);
  }

  getGameDesign(key: string): DetailedGameDesign | null {
    return this.getCacheEntry(this.gameDesignCache, key);
  }

  // Game Code Caching
  cacheGameCode(key: string, code: GameCode): void {
    this.setCacheEntry(this.gameCodeCache, key, code);
  }

  getGameCode(key: string): GameCode | null {
    return this.getCacheEntry(this.gameCodeCache, key);
  }

  // Template Caching
  cacheTemplate(key: string, template: string): void {
    this.setCacheEntry(this.templateCache, key, template);
  }

  getTemplate(key: string): string | null {
    return this.getCacheEntry(this.templateCache, key);
  }

  // Cache Management
  clearCache(): void {
    this.gameSpecCache.clear();
    this.gameDesignCache.clear();
    this.gameCodeCache.clear();
    this.templateCache.clear();
    this.stats = { hits: 0, misses: 0, evictions: 0, totalRequests: 0 };
  }

  clearExpiredEntries(): void {
    const now = Date.now();
    
    this.clearExpiredFromCache(this.gameSpecCache, now);
    this.clearExpiredFromCache(this.gameDesignCache, now);
    this.clearExpiredFromCache(this.gameCodeCache, now);
    this.clearExpiredFromCache(this.templateCache, now);
  }

  getCacheMetrics(): CacheMetrics {
    const totalSize = this.gameSpecCache.size + this.gameDesignCache.size + 
                     this.gameCodeCache.size + this.templateCache.size;
    
    const hitRate = this.stats.totalRequests > 0 ? 
                   (this.stats.hits / this.stats.totalRequests) * 100 : 0;
    const missRate = this.stats.totalRequests > 0 ? 
                    (this.stats.misses / this.stats.totalRequests) * 100 : 0;
    const evictionRate = this.stats.totalRequests > 0 ? 
                        (this.stats.evictions / this.stats.totalRequests) * 100 : 0;

    return {
      hitRate,
      missRate,
      evictionRate,
      totalRequests: this.stats.totalRequests,
      cacheSize: totalSize,
      timestamp: new Date(),
    };
  }

  // Generate cache keys for different types of requests
  generateGameSpecKey(prompt: string, userPreferences?: any): string {
    const prefsHash = userPreferences ? this.hashObject(userPreferences) : '';
    return `gamespec:${this.hashString(prompt)}:${prefsHash}`;
  }

  generateGameDesignKey(spec: GameSpecification): string {
    return `gamedesign:${this.hashObject(spec)}`;
  }

  generateGameCodeKey(design: DetailedGameDesign): string {
    return `gamecode:${this.hashObject(design)}`;
  }

  generateTemplateKey(gameType: string, mechanics: string[]): string {
    return `template:${gameType}:${mechanics.sort().join(',')}`;
  }

  // Preload frequently used templates and patterns
  preloadCommonTemplates(): void {
    const commonGameTypes = ['platformer', 'shooter', 'puzzle', 'maze', 'arcade'];
    // Common mechanics for template generation would be used here

    // This would be populated with actual template data
    commonGameTypes.forEach(gameType => {
      const templateKey = this.generateTemplateKey(gameType, []);
      const template = this.generateBasicTemplate(gameType);
      this.cacheTemplate(templateKey, template);
    });
  }

  // Optimize cache by removing least recently used items
  optimizeCache(): void {
    this.optimizeCacheMap(this.gameSpecCache);
    this.optimizeCacheMap(this.gameDesignCache);
    this.optimizeCacheMap(this.gameCodeCache);
    this.optimizeCacheMap(this.templateCache);
  }

  private setCacheEntry<T>(cache: Map<string, CacheEntry<T>>, key: string, data: T): void {
    const now = Date.now();
    
    // Check if cache is full and evict LRU item (only if key doesn't exist)
    if (!cache.has(key) && cache.size >= this.maxCacheSize) {
      this.evictLRU(cache);
    }

    cache.set(key, {
      data,
      timestamp: now,
      accessCount: 1,
      lastAccessed: now,
    });
  }

  private getCacheEntry<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
    this.stats.totalRequests++;
    
    const entry = cache.get(key);
    if (!entry) {
      this.stats.misses++;
      return null;
    }

    // Check if entry is expired
    if (Date.now() - entry.timestamp > this.ttl) {
      cache.delete(key);
      this.stats.misses++;
      return null;
    }

    // Update access statistics
    entry.accessCount++;
    entry.lastAccessed = Date.now();
    this.stats.hits++;
    
    return entry.data;
  }

  private clearExpiredFromCache<T>(cache: Map<string, CacheEntry<T>>, now: number): void {
    for (const [key, entry] of cache.entries()) {
      if (now - entry.timestamp > this.ttl) {
        cache.delete(key);
      }
    }
  }

  private evictLRU<T>(cache: Map<string, CacheEntry<T>>): void {
    let oldestKey: string | null = null;
    let oldestTime = Date.now();

    for (const [key, entry] of cache.entries()) {
      if (entry.lastAccessed < oldestTime) {
        oldestTime = entry.lastAccessed;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      cache.delete(oldestKey);
      this.stats.evictions++;
    }
  }

  private optimizeCacheMap<T>(cache: Map<string, CacheEntry<T>>): void {
    const entries = Array.from(cache.entries());
    
    // Sort by access frequency and recency
    entries.sort((a, b) => {
      const scoreA = a[1].accessCount * (1 / (Date.now() - a[1].lastAccessed));
      const scoreB = b[1].accessCount * (1 / (Date.now() - b[1].lastAccessed));
      return scoreB - scoreA;
    });

    // Keep only top 80% of entries
    const keepCount = Math.floor(entries.length * 0.8);
    cache.clear();
    
    for (let i = 0; i < keepCount; i++) {
      cache.set(entries[i][0], entries[i][1]);
    }
  }

  private hashString(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash.toString(36);
  }

  private hashObject(obj: any): string {
    return this.hashString(JSON.stringify(obj));
  }

  private generateBasicTemplate(gameType: string): string {
    // This would contain actual game templates
    const templates: Record<string, string> = {
      platformer: `
        // Basic platformer template
        class PlatformerGame {
          constructor() {
            this.player = { x: 50, y: 300, width: 30, height: 30, velocityY: 0 };
            this.platforms = [{ x: 0, y: 350, width: 800, height: 50 }];
            this.gravity = 0.5;
            this.jumpPower = -12;
          }
        }
      `,
      shooter: `
        // Basic shooter template
        class ShooterGame {
          constructor() {
            this.player = { x: 400, y: 300, width: 30, height: 30 };
            this.bullets = [];
            this.enemies = [];
            this.score = 0;
          }
        }
      `,
      puzzle: `
        // Basic puzzle template
        class PuzzleGame {
          constructor() {
            this.grid = [];
            this.moves = 0;
            this.solved = false;
          }
        }
      `,
    };

    return templates[gameType] || templates.platformer;
  }
}