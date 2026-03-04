import DynamoDBService from '../database/DynamoDBService';

const CircuitState = {
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN'
} as const;

type CircuitState = typeof CircuitState[keyof typeof CircuitState];

interface CircuitBreakerConfig {
  failureThreshold: number;
  recoveryTimeout: number; // in milliseconds
  monitoringPeriod: number; // in milliseconds
  halfOpenMaxCalls: number;
  fallbackEnabled: boolean;
}

interface CircuitBreakerStats {
  serviceName: string;
  state: CircuitState;
  failureCount: number;
  successCount: number;
  lastFailureTime: number;
  lastSuccessTime: number;
  totalCalls: number;
  circuitOpenTime?: number;
}

interface FallbackStrategy {
  type: 'cache' | 'default' | 'alternative_service' | 'degraded_service';
  config: any;
}

interface ServiceCall<T> {
  (): Promise<T>;
}

interface FallbackCall<T> {
  (): Promise<T>;
}

class CircuitBreakerService {
  private circuits: Map<string, CircuitBreakerStats>;
  private configs: Map<string, CircuitBreakerConfig>;
  private fallbackStrategies: Map<string, FallbackStrategy>;
  private dynamoService: DynamoDBService;
  private monitoringIntervals: Map<string, NodeJS.Timeout>;

  constructor() {
    this.circuits = new Map();
    this.configs = new Map();
    this.fallbackStrategies = new Map();
    this.dynamoService = new DynamoDBService();
    this.monitoringIntervals = new Map();
  }

  registerService(
    serviceName: string, 
    config: Partial<CircuitBreakerConfig> = {},
    fallbackStrategy?: FallbackStrategy
  ): void {
    const defaultConfig: CircuitBreakerConfig = {
      failureThreshold: 5,
      recoveryTimeout: 60000, // 1 minute
      monitoringPeriod: 10000, // 10 seconds
      halfOpenMaxCalls: 3,
      fallbackEnabled: true
    };

    const serviceConfig = { ...defaultConfig, ...config };
    this.configs.set(serviceName, serviceConfig);

    const initialStats: CircuitBreakerStats = {
      serviceName,
      state: CircuitState.CLOSED,
      failureCount: 0,
      successCount: 0,
      lastFailureTime: 0,
      lastSuccessTime: 0,
      totalCalls: 0
    };

    this.circuits.set(serviceName, initialStats);

    if (fallbackStrategy) {
      this.fallbackStrategies.set(serviceName, fallbackStrategy);
    }

    // Start monitoring
    this.startMonitoring(serviceName);
  }

  async executeWithCircuitBreaker<T>(
    serviceName: string,
    serviceCall: ServiceCall<T>,
    fallbackCall?: FallbackCall<T>
  ): Promise<T> {
    const stats = this.circuits.get(serviceName);
    const config = this.configs.get(serviceName);

    if (!stats || !config) {
      throw new Error(`Service ${serviceName} not registered with circuit breaker`);
    }

    // Check circuit state
    if (stats.state === CircuitState.OPEN) {
      if (this.shouldAttemptReset(stats, config)) {
        stats.state = CircuitState.HALF_OPEN;
        console.log(`Circuit breaker for ${serviceName} moved to HALF_OPEN state`);
      } else {
        return this.executeFallback(serviceName, fallbackCall);
      }
    }

    if (stats.state === CircuitState.HALF_OPEN && stats.totalCalls >= config.halfOpenMaxCalls) {
      return this.executeFallback(serviceName, fallbackCall);
    }

    // Execute the service call
    stats.totalCalls++;
    // const startTime = Date.now();

    try {
      const result = await Promise.race([
        serviceCall(),
        this.createTimeoutPromise(config.recoveryTimeout)
      ]);

      // Success
      this.recordSuccess(serviceName);
      return result as T;
    } catch (error) {
      // Failure
      this.recordFailure(serviceName, error);
      return this.executeFallback(serviceName, fallbackCall, error);
    }
  }

  private async executeFallback<T>(
    serviceName: string, 
    fallbackCall?: FallbackCall<T>,
    originalError?: any
  ): Promise<T> {
    const config = this.configs.get(serviceName);
    const fallbackStrategy = this.fallbackStrategies.get(serviceName);

    if (!config?.fallbackEnabled) {
      throw originalError || new Error(`Service ${serviceName} is unavailable and fallback is disabled`);
    }

    // Try provided fallback first
    if (fallbackCall) {
      try {
        console.log(`Executing custom fallback for ${serviceName}`);
        return await fallbackCall();
      } catch (fallbackError) {
        console.error(`Custom fallback failed for ${serviceName}:`, fallbackError);
      }
    }

    // Try configured fallback strategy
    if (fallbackStrategy) {
      try {
        return await this.executeStrategyFallback(serviceName, fallbackStrategy);
      } catch (strategyError) {
        console.error(`Strategy fallback failed for ${serviceName}:`, strategyError);
      }
    }

    // Default fallback
    return this.executeDefaultFallback(serviceName, originalError);
  }

  private async executeStrategyFallback<T>(serviceName: string, strategy: FallbackStrategy): Promise<T> {
    switch (strategy.type) {
      case 'cache':
        return this.executeCacheFallback(serviceName, strategy.config);
      
      case 'default':
        return strategy.config.defaultValue;
      
      case 'alternative_service':
        return this.executeAlternativeService(strategy.config);
      
      case 'degraded_service':
        return this.executeDegradedService(serviceName, strategy.config);
      
      default:
        throw new Error(`Unknown fallback strategy: ${strategy.type}`);
    }
  }

  private async executeCacheFallback<T>(serviceName: string, config: any): Promise<T> {
    const cacheKey = config.cacheKey || `fallback:${serviceName}`;
    const cached = await this.dynamoService.getCachedResult(cacheKey);
    
    if (cached && cached.expiresAt > Date.now()) {
      console.log(`Using cached fallback for ${serviceName}`);
      return cached.data;
    }
    
    throw new Error(`No valid cache available for ${serviceName}`);
  }

  private async executeAlternativeService<T>(config: any): Promise<T> {
    const { alternativeCall } = config;
    if (typeof alternativeCall === 'function') {
      return await alternativeCall();
    }
    throw new Error('Alternative service not properly configured');
  }

  private async executeDegradedService<T>(serviceName: string, config: any): Promise<T> {
    console.log(`Executing degraded service for ${serviceName}`);
    const { degradedCall } = config;
    if (typeof degradedCall === 'function') {
      return await degradedCall();
    }
    throw new Error('Degraded service not properly configured');
  }

  private executeDefaultFallback<T>(serviceName: string, originalError?: any): T {
    // Service-specific default fallbacks
    switch (serviceName) {
      case 'web_search':
        return {
          query: '',
          totalResults: 0,
          results: [],
          searchTime: 0,
          cached: false,
          error: 'Search service unavailable'
        } as any;
      
      case 'code_execution':
        return {
          success: false,
          error: 'Code execution service unavailable',
          executionTime: 0
        } as any;
      
      case 'database':
        return {
          success: false,
          error: 'Database service unavailable',
          data: null
        } as any;
      
      default:
        throw originalError || new Error(`Service ${serviceName} is unavailable and no fallback configured`);
    }
  }

  private recordSuccess(serviceName: string): void {
    const stats = this.circuits.get(serviceName);
    if (!stats) return;

    stats.successCount++;
    stats.lastSuccessTime = Date.now();

    if (stats.state === CircuitState.HALF_OPEN) {
      // Reset circuit if we have enough successful calls
      const config = this.configs.get(serviceName);
      if (config && stats.successCount >= config.halfOpenMaxCalls) {
        stats.state = CircuitState.CLOSED;
        stats.failureCount = 0;
        stats.circuitOpenTime = undefined;
        console.log(`Circuit breaker for ${serviceName} reset to CLOSED state`);
      }
    }

    // Store stats
    this.persistStats(serviceName, stats);
  }

  private recordFailure(serviceName: string, error: any): void {
    const stats = this.circuits.get(serviceName);
    const config = this.configs.get(serviceName);
    if (!stats || !config) return;

    stats.failureCount++;
    stats.lastFailureTime = Date.now();

    console.error(`Service ${serviceName} failed:`, error.message);

    // Check if we should open the circuit
    if (stats.failureCount >= config.failureThreshold && stats.state === CircuitState.CLOSED) {
      stats.state = CircuitState.OPEN;
      stats.circuitOpenTime = Date.now();
      console.log(`Circuit breaker for ${serviceName} opened due to ${stats.failureCount} failures`);
    }

    // Store stats
    this.persistStats(serviceName, stats);
  }

  private shouldAttemptReset(stats: CircuitBreakerStats, config: CircuitBreakerConfig): boolean {
    if (!stats.circuitOpenTime) return false;
    return Date.now() - stats.circuitOpenTime >= config.recoveryTimeout;
  }

  private createTimeoutPromise<T>(timeout: number): Promise<T> {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Service call timed out after ${timeout}ms`));
      }, timeout);
    });
  }

  private startMonitoring(serviceName: string): void {
    const config = this.configs.get(serviceName);
    if (!config) return;

    const interval = setInterval(() => {
      this.monitorService(serviceName);
    }, config.monitoringPeriod);

    this.monitoringIntervals.set(serviceName, interval);
  }

  private monitorService(serviceName: string): void {
    const stats = this.circuits.get(serviceName);
    if (!stats) return;

    // Log current state
    console.log(`Circuit breaker stats for ${serviceName}:`, {
      state: stats.state,
      failures: stats.failureCount,
      successes: stats.successCount,
      totalCalls: stats.totalCalls
    });

    // Reset counters periodically
    const now = Date.now();
    const resetPeriod = 300000; // 5 minutes

    if (stats.lastSuccessTime > 0 && now - stats.lastSuccessTime > resetPeriod) {
      stats.successCount = Math.floor(stats.successCount * 0.5); // Decay success count
    }

    if (stats.lastFailureTime > 0 && now - stats.lastFailureTime > resetPeriod) {
      stats.failureCount = Math.floor(stats.failureCount * 0.5); // Decay failure count
    }
  }

  private async persistStats(serviceName: string, stats: CircuitBreakerStats): Promise<void> {
    try {
      const cacheKey = `circuit_breaker:${serviceName}`;
      await this.dynamoService.cacheToolResult({
        cacheKey,
        toolType: 'database_query',
        data: stats,
        createdAt: Date.now(),
        expiresAt: Date.now() + (24 * 60 * 60 * 1000) // 24 hours
      });
    } catch (error) {
      console.error(`Error persisting circuit breaker stats for ${serviceName}:`, error);
    }
  }

  // Public methods for monitoring and control
  getServiceStats(serviceName: string): CircuitBreakerStats | undefined {
    return this.circuits.get(serviceName);
  }

  getAllStats(): Map<string, CircuitBreakerStats> {
    return new Map(this.circuits);
  }

  forceOpenCircuit(serviceName: string): void {
    const stats = this.circuits.get(serviceName);
    if (stats) {
      stats.state = CircuitState.OPEN;
      stats.circuitOpenTime = Date.now();
      console.log(`Circuit breaker for ${serviceName} manually opened`);
    }
  }

  forceCloseCircuit(serviceName: string): void {
    const stats = this.circuits.get(serviceName);
    if (stats) {
      stats.state = CircuitState.CLOSED;
      stats.failureCount = 0;
      stats.circuitOpenTime = undefined;
      console.log(`Circuit breaker for ${serviceName} manually closed`);
    }
  }

  updateConfig(serviceName: string, config: Partial<CircuitBreakerConfig>): void {
    const currentConfig = this.configs.get(serviceName);
    if (currentConfig) {
      this.configs.set(serviceName, { ...currentConfig, ...config });
    }
  }

  // Cleanup
  stopMonitoring(serviceName: string): void {
    const interval = this.monitoringIntervals.get(serviceName);
    if (interval) {
      clearInterval(interval);
      this.monitoringIntervals.delete(serviceName);
    }
  }

  shutdown(): void {
    this.monitoringIntervals.forEach((interval, _serviceName) => {
      clearInterval(interval);
    });
    this.monitoringIntervals.clear();
  }

  // Health check
  async healthCheck(): Promise<{ [serviceName: string]: boolean }> {
    const health: { [serviceName: string]: boolean } = {};
    
    for (const [serviceName, stats] of this.circuits) {
      health[serviceName] = stats.state !== CircuitState.OPEN;
    }
    
    return health;
  }
}

// Singleton instance
const circuitBreakerService = new CircuitBreakerService();

export default circuitBreakerService;
export { CircuitBreakerService, CircuitState };
export type { CircuitBreakerConfig, CircuitBreakerStats, FallbackStrategy };