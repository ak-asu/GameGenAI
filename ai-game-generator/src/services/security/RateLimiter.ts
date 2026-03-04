export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  keyGenerator?: (identifier: string) => string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: Date;
  totalHits: number;
}

interface RateLimitEntry {
  count: number;
  resetTime: number;
  firstRequest: number;
}

export class RateLimiter {
  private store = new Map<string, RateLimitEntry>();
  private config: Required<RateLimitConfig>;

  constructor(config: RateLimitConfig) {
    this.config = {
      keyGenerator: (id: string) => id,
      skipSuccessfulRequests: false,
      skipFailedRequests: false,
      ...config,
    };

    // Clean up expired entries every minute
    setInterval(() => this.cleanup(), 60 * 1000);
  }

  /**
   * Check if request is allowed and update counters
   */
  checkLimit(identifier: string, success?: boolean): RateLimitResult {
    const key = this.config.keyGenerator(identifier);
    const now = Date.now();
    
    let entry = this.store.get(key);
    
    // Initialize or reset entry if window has passed
    if (!entry || now >= entry.resetTime) {
      entry = {
        count: 0,
        resetTime: now + this.config.windowMs,
        firstRequest: now,
      };
      this.store.set(key, entry);
    }

    // Check if we should skip this request
    const shouldSkip = (
      (success === true && this.config.skipSuccessfulRequests) ||
      (success === false && this.config.skipFailedRequests)
    );

    if (!shouldSkip) {
      entry.count++;
    }

    const allowed = entry.count <= this.config.maxRequests;
    const remaining = Math.max(0, this.config.maxRequests - entry.count);

    return {
      allowed,
      remaining,
      resetTime: new Date(entry.resetTime),
      totalHits: entry.count,
    };
  }

  /**
   * Get current status for an identifier
   */
  getStatus(identifier: string): RateLimitResult | null {
    const key = this.config.keyGenerator(identifier);
    const entry = this.store.get(key);
    
    if (!entry) {
      return null;
    }

    const now = Date.now();
    if (now >= entry.resetTime) {
      return null;
    }

    const remaining = Math.max(0, this.config.maxRequests - entry.count);

    return {
      allowed: entry.count <= this.config.maxRequests,
      remaining,
      resetTime: new Date(entry.resetTime),
      totalHits: entry.count,
    };
  }

  /**
   * Reset limits for an identifier
   */
  reset(identifier: string): boolean {
    const key = this.config.keyGenerator(identifier);
    return this.store.delete(key);
  }

  /**
   * Clean up expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [key, entry] of this.store.entries()) {
      if (now >= entry.resetTime) {
        this.store.delete(key);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      console.log(`Rate limiter cleaned up ${cleanedCount} expired entries`);
    }
  }

  /**
   * Get statistics
   */
  getStats(): {
    totalEntries: number;
    activeEntries: number;
    memoryUsage: number;
  } {
    const now = Date.now();
    let activeEntries = 0;

    for (const entry of this.store.values()) {
      if (now < entry.resetTime) {
        activeEntries++;
      }
    }

    return {
      totalEntries: this.store.size,
      activeEntries,
      memoryUsage: this.store.size * 64, // Rough estimate in bytes
    };
  }
}

export class AbuseDetector {
  private suspiciousIPs = new Map<string, { count: number; firstSeen: number; lastSeen: number }>();
  private blockedIPs = new Set<string>();
  private suspiciousPatterns = new Map<string, number>();
  private config: {
    suspiciousThreshold: number;
    blockThreshold: number;
    blockDuration: number; // in milliseconds
    patternWindow: number; // in milliseconds
  };

  constructor(
    config: {
      suspiciousThreshold: number;
      blockThreshold: number;
      blockDuration: number; // in milliseconds
      patternWindow: number; // in milliseconds
    } = {
      suspiciousThreshold: 100,
      blockThreshold: 500,
      blockDuration: 60 * 60 * 1000, // 1 hour
      patternWindow: 5 * 60 * 1000, // 5 minutes
    }
  ) {
    this.config = config;
    // Clean up old entries every 10 minutes
    setInterval(() => this.cleanup(), 10 * 60 * 1000);
  }

  /**
   * Report suspicious activity
   */
  reportActivity(
    ipAddress: string,
    activity: {
      type: 'failed_auth' | 'rate_limit_exceeded' | 'invalid_request' | 'suspicious_pattern';
      severity: 'low' | 'medium' | 'high';
      details?: string;
    }
  ): { blocked: boolean; reason?: string } {
    const now = Date.now();
    
    // Check if IP is already blocked
    if (this.blockedIPs.has(ipAddress)) {
      return { blocked: true, reason: 'IP address is blocked' };
    }

    // Update suspicious activity tracking
    let ipData = this.suspiciousIPs.get(ipAddress);
    if (!ipData) {
      ipData = { count: 0, firstSeen: now, lastSeen: now };
      this.suspiciousIPs.set(ipAddress, ipData);
    }

    // Calculate severity multiplier
    const severityMultiplier = activity.severity === 'high' ? 5 : activity.severity === 'medium' ? 2 : 1;
    ipData.count += severityMultiplier;
    ipData.lastSeen = now;

    // Check if we should block this IP
    if (ipData.count >= this.config.blockThreshold) {
      this.blockedIPs.add(ipAddress);
      console.warn(`Blocked IP ${ipAddress} due to suspicious activity: ${activity.type}`);
      
      // Schedule unblock
      setTimeout(() => {
        this.blockedIPs.delete(ipAddress);
        console.log(`Unblocked IP ${ipAddress}`);
      }, this.config.blockDuration);

      return { blocked: true, reason: `Blocked due to ${activity.type}` };
    }

    // Track patterns
    const patternKey = `${activity.type}:${ipAddress}`;
    const patternCount = (this.suspiciousPatterns.get(patternKey) || 0) + 1;
    this.suspiciousPatterns.set(patternKey, patternCount);

    return { blocked: false };
  }

  /**
   * Check if IP is blocked
   */
  isBlocked(ipAddress: string): boolean {
    return this.blockedIPs.has(ipAddress);
  }

  /**
   * Check if IP is suspicious
   */
  isSuspicious(ipAddress: string): boolean {
    const ipData = this.suspiciousIPs.get(ipAddress);
    return ipData ? ipData.count >= this.config.suspiciousThreshold : false;
  }

  /**
   * Manually block an IP
   */
  blockIP(ipAddress: string, duration?: number): void {
    this.blockedIPs.add(ipAddress);
    
    if (duration) {
      setTimeout(() => {
        this.blockedIPs.delete(ipAddress);
      }, duration);
    }
  }

  /**
   * Manually unblock an IP
   */
  unblockIP(ipAddress: string): boolean {
    return this.blockedIPs.delete(ipAddress);
  }

  /**
   * Get abuse statistics
   */
  getStats(): {
    blockedIPs: number;
    suspiciousIPs: number;
    totalReports: number;
    topPatterns: Array<{ pattern: string; count: number }>;
  } {
    const topPatterns = Array.from(this.suspiciousPatterns.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([pattern, count]) => ({ pattern, count }));

    return {
      blockedIPs: this.blockedIPs.size,
      suspiciousIPs: this.suspiciousIPs.size,
      totalReports: Array.from(this.suspiciousIPs.values()).reduce((sum, data) => sum + data.count, 0),
      topPatterns,
    };
  }

  private cleanup(): void {
    const now = Date.now();
    const cutoff = now - this.config.patternWindow;
    let cleanedCount = 0;

    // Clean up old suspicious IP data
    for (const [ip, data] of this.suspiciousIPs.entries()) {
      if (data.lastSeen < cutoff) {
        this.suspiciousIPs.delete(ip);
        cleanedCount++;
      }
    }

    // Clean up old pattern data
    this.suspiciousPatterns.clear();

    if (cleanedCount > 0) {
      console.log(`Abuse detector cleaned up ${cleanedCount} old entries`);
    }
  }
}

// Pre-configured rate limiters for different endpoints
export const rateLimiters = {
  // Game generation - more restrictive
  gameGeneration: new RateLimiter({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 10, // 10 games per 15 minutes
  }),

  // API requests - moderate
  api: new RateLimiter({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 60, // 60 requests per minute
  }),

  // WebSocket connections - lenient
  websocket: new RateLimiter({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 100, // 100 messages per minute
  }),

  // Authentication attempts - strict
  auth: new RateLimiter({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 5, // 5 attempts per 15 minutes
    skipSuccessfulRequests: true,
  }),
};

// Global abuse detector
export const abuseDetector = new AbuseDetector();