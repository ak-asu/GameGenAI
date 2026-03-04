/**
 * Stress Testing Framework for Concurrent Game Generation
 * Tests system performance under high load conditions
 */

import type { 
  GeneratedGame, 
  GamePrompt, 
  StressTestResult,
  PerformanceMetrics,
  SystemResourceUsage
} from '../../types';

export interface StressTestConfig {
  maxConcurrentUsers: number;
  testDuration: number; // in milliseconds
  rampUpTime: number; // in milliseconds
  rampDownTime: number; // in milliseconds
  requestInterval: number; // in milliseconds
  timeoutThreshold: number; // in milliseconds
  errorThreshold: number; // percentage
  resourceMonitoringInterval: number; // in milliseconds
}

export interface LoadPattern {
  type: 'constant' | 'ramp' | 'spike' | 'wave' | 'burst';
  parameters: Record<string, number>;
}

export interface VirtualUser {
  id: string;
  startTime: number;
  requests: StressTestRequest[];
  errors: StressTestError[];
  isActive: boolean;
}

export interface StressTestRequest {
  id: string;
  userId: string;
  type: 'generate_game' | 'test_game' | 'save_game' | 'load_game';
  startTime: number;
  endTime?: number;
  success: boolean;
  responseTime: number;
  payload?: any;
  error?: string;
}

export interface StressTestError {
  userId: string;
  requestId: string;
  type: 'timeout' | 'server_error' | 'network_error' | 'validation_error';
  message: string;
  timestamp: number;
}

export interface SystemResourceSnapshot {
  timestamp: number;
  cpu: {
    usage: number; // percentage
    cores: number;
    loadAverage: number[];
  };
  memory: {
    used: number; // bytes
    total: number; // bytes
    usage: number; // percentage
    heap: {
      used: number;
      total: number;
    };
  };
  network: {
    bytesIn: number;
    bytesOut: number;
    connectionsActive: number;
    connectionsTotal: number;
  };
  storage: {
    reads: number;
    writes: number;
    usage: number; // percentage
  };
}

export class StressTestFramework {
  private config: StressTestConfig;
  private virtualUsers: Map<string, VirtualUser> = new Map();
  private requests: Map<string, StressTestRequest> = new Map();
  private resourceSnapshots: SystemResourceSnapshot[] = [];
  private isRunning: boolean = false;
  private startTime: number = 0;
  private endTime: number = 0;

  constructor(config: StressTestConfig) {
    this.config = config;
  }

  /**
   * Execute stress test with specified load pattern
   */
  public async executeStressTest(
    loadPattern: LoadPattern,
    testScenarios: StressTestScenario[]
  ): Promise<StressTestResult> {
    console.log(`Starting stress test with ${loadPattern.type} load pattern`);
    
    this.isRunning = true;
    this.startTime = Date.now();
    
    try {
      // Start resource monitoring
      const resourceMonitor = this.startResourceMonitoring();
      
      // Execute load pattern
      await this.executeLoadPattern(loadPattern, testScenarios);
      
      // Wait for all requests to complete or timeout
      await this.waitForCompletion();
      
      // Stop resource monitoring
      clearInterval(resourceMonitor);
      
      this.endTime = Date.now();
      this.isRunning = false;
      
      // Generate and return results
      return this.generateStressTestResult();
      
    } catch (error) {
      this.isRunning = false;
      console.error('Stress test execution failed:', error);
      throw error;
    }
  }

  /**
   * Execute different load patterns
   */
  private async executeLoadPattern(
    pattern: LoadPattern, 
    scenarios: StressTestScenario[]
  ): Promise<void> {
    switch (pattern.type) {
      case 'constant':
        await this.executeConstantLoad(pattern.parameters, scenarios);
        break;
      case 'ramp':
        await this.executeRampLoad(pattern.parameters, scenarios);
        break;
      case 'spike':
        await this.executeSpikeLoad(pattern.parameters, scenarios);
        break;
      case 'wave':
        await this.executeWaveLoad(pattern.parameters, scenarios);
        break;
      case 'burst':
        await this.executeBurstLoad(pattern.parameters, scenarios);
        break;
      default:
        throw new Error(`Unknown load pattern: ${pattern.type}`);
    }
  }

  /**
   * Execute constant load pattern
   */
  private async executeConstantLoad(
    parameters: Record<string, number>,
    scenarios: StressTestScenario[]
  ): Promise<void> {
    const userCount = parameters.users || this.config.maxConcurrentUsers;
    const duration = parameters.duration || this.config.testDuration;
    
    // Create all virtual users at once
    const users = await this.createVirtualUsers(userCount, scenarios);
    
    // Start all users simultaneously
    await Promise.all(users.map(user => this.startVirtualUser(user, duration)));
  }

  /**
   * Execute ramp load pattern
   */
  private async executeRampLoad(
    parameters: Record<string, number>,
    scenarios: StressTestScenario[]
  ): Promise<void> {
    const maxUsers = parameters.maxUsers || this.config.maxConcurrentUsers;
    const rampTime = parameters.rampTime || this.config.rampUpTime;
    const holdTime = parameters.holdTime || this.config.testDuration;
    
    const userInterval = rampTime / maxUsers;
    const users: VirtualUser[] = [];
    
    // Gradually add users
    for (let i = 0; i < maxUsers; i++) {
      const user = await this.createVirtualUser(`ramp-user-${i}`, scenarios);
      users.push(user);
      
      // Start user and wait for interval
      this.startVirtualUser(user, holdTime + (rampTime - (i * userInterval)));
      
      if (i < maxUsers - 1) {
        await this.sleep(userInterval);
      }
    }
    
    // Wait for hold time
    await this.sleep(holdTime);
  }

  /**
   * Execute spike load pattern
   */
  private async executeSpikeLoad(
    parameters: Record<string, number>,
    scenarios: StressTestScenario[]
  ): Promise<void> {
    const baseUsers = parameters.baseUsers || 10;
    const spikeUsers = parameters.spikeUsers || this.config.maxConcurrentUsers;
    const spikeDuration = parameters.spikeDuration || 30000;
    const totalDuration = parameters.totalDuration || this.config.testDuration;
    
    // Start base load
    const baseUserList = await this.createVirtualUsers(baseUsers, scenarios);
    await Promise.all(baseUserList.map(user => 
      this.startVirtualUser(user, totalDuration)
    ));
    
    // Wait for spike time
    const spikeStartTime = (totalDuration - spikeDuration) / 2;
    await this.sleep(spikeStartTime);
    
    // Add spike users
    const spikeUserList = await this.createVirtualUsers(spikeUsers - baseUsers, scenarios);
    await Promise.all(spikeUserList.map(user => 
      this.startVirtualUser(user, spikeDuration)
    ));
    
    // Wait for remaining time
    await this.sleep(totalDuration - spikeStartTime - spikeDuration);
  }

  /**
   * Execute wave load pattern
   */
  private async executeWaveLoad(
    parameters: Record<string, number>,
    scenarios: StressTestScenario[]
  ): Promise<void> {
    const maxUsers = parameters.maxUsers || this.config.maxConcurrentUsers;
    const waveCount = parameters.waves || 3;
    const waveDuration = parameters.waveDuration || this.config.testDuration / waveCount;
    
    for (let wave = 0; wave < waveCount; wave++) {
      const waveUsers = Math.floor(maxUsers * (0.5 + 0.5 * Math.sin(wave * Math.PI / waveCount)));
      
      const users = await this.createVirtualUsers(waveUsers, scenarios);
      await Promise.all(users.map(user => 
        this.startVirtualUser(user, waveDuration)
      ));
      
      if (wave < waveCount - 1) {
        await this.sleep(waveDuration * 0.5); // Overlap waves
      }
    }
  }

  /**
   * Execute burst load pattern
   */
  private async executeBurstLoad(
    parameters: Record<string, number>,
    scenarios: StressTestScenario[]
  ): Promise<void> {
    const burstSize = parameters.burstSize || 50;
    const burstInterval = parameters.burstInterval || 10000;
    const burstCount = parameters.burstCount || 5;
    
    for (let burst = 0; burst < burstCount; burst++) {
      const users = await this.createVirtualUsers(burstSize, scenarios);
      
      // Start all users in burst simultaneously
      await Promise.all(users.map(user => 
        this.startVirtualUser(user, burstInterval * 0.8)
      ));
      
      if (burst < burstCount - 1) {
        await this.sleep(burstInterval);
      }
    }
  }

  /**
   * Create multiple virtual users
   */
  private async createVirtualUsers(
    count: number, 
    scenarios: StressTestScenario[]
  ): Promise<VirtualUser[]> {
    const users: VirtualUser[] = [];
    
    for (let i = 0; i < count; i++) {
      const user = await this.createVirtualUser(`user-${Date.now()}-${i}`, scenarios);
      users.push(user);
    }
    
    return users;
  }

  /**
   * Create a single virtual user
   */
  private async createVirtualUser(
    userId: string, 
    scenarios: StressTestScenario[]
  ): Promise<VirtualUser> {
    const user: VirtualUser = {
      id: userId,
      startTime: Date.now(),
      requests: [],
      errors: [],
      isActive: false
    };
    
    this.virtualUsers.set(userId, user);
    return user;
  }

  /**
   * Start virtual user execution
   */
  private async startVirtualUser(
    user: VirtualUser, 
    duration: number
  ): Promise<void> {
    user.isActive = true;
    const endTime = Date.now() + duration;
    
    try {
      while (Date.now() < endTime && this.isRunning && user.isActive) {
        // Select random scenario
        const scenario = this.selectRandomScenario();
        
        // Execute scenario
        await this.executeScenario(user, scenario);
        
        // Wait for next request
        await this.sleep(this.config.requestInterval);
      }
    } catch (error) {
      console.error(`Virtual user ${user.id} encountered error:`, error);
      user.errors.push({
        userId: user.id,
        requestId: 'user-execution',
        type: 'server_error',
        message: `User execution failed: ${error}`,
        timestamp: Date.now()
      });
    } finally {
      user.isActive = false;
    }
  }

  /**
   * Execute a test scenario for a virtual user
   */
  private async executeScenario(
    user: VirtualUser, 
    scenario: StressTestScenario
  ): Promise<void> {
    for (const step of scenario.steps) {
      if (!user.isActive || !this.isRunning) break;
      
      const request: StressTestRequest = {
        id: `req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        userId: user.id,
        type: step.type,
        startTime: Date.now(),
        success: false,
        responseTime: 0,
        payload: step.payload
      };
      
      try {
        // Execute the request
        await this.executeRequest(request, step);
        
        request.success = true;
        request.endTime = Date.now();
        request.responseTime = request.endTime - request.startTime;
        
        // Check for timeout
        if (request.responseTime > this.config.timeoutThreshold) {
          throw new Error(`Request timeout: ${request.responseTime}ms`);
        }
        
      } catch (error) {
        request.success = false;
        request.endTime = Date.now();
        request.responseTime = request.endTime - request.startTime;
        request.error = error instanceof Error ? error.message : String(error);
        
        user.errors.push({
          userId: user.id,
          requestId: request.id,
          type: this.categorizeError(error),
          message: request.error,
          timestamp: Date.now()
        });
      }
      
      user.requests.push(request);
      this.requests.set(request.id, request);
      
      // Wait between steps if specified
      if (step.delay) {
        await this.sleep(step.delay);
      }
    }
  }

  /**
   * Execute individual request based on type
   */
  private async executeRequest(
    request: StressTestRequest, 
    step: StressTestScenarioStep
  ): Promise<void> {
    switch (request.type) {
      case 'generate_game':
        await this.simulateGameGeneration(request, step);
        break;
      case 'test_game':
        await this.simulateGameTesting(request, step);
        break;
      case 'save_game':
        await this.simulateGameSaving(request, step);
        break;
      case 'load_game':
        await this.simulateGameLoading(request, step);
        break;
      default:
        throw new Error(`Unknown request type: ${request.type}`);
    }
  }

  /**
   * Simulate game generation request
   */
  private async simulateGameGeneration(
    request: StressTestRequest, 
    step: StressTestScenarioStep
  ): Promise<void> {
    // Simulate API call to game generation endpoint
    const prompt = step.payload?.prompt || 'Create a simple platformer game';
    
    // Simulate processing time (varies based on complexity)
    const processingTime = Math.random() * 30000 + 10000; // 10-40 seconds
    await this.sleep(processingTime);
    
    // Simulate potential failures
    if (Math.random() < 0.05) { // 5% failure rate
      throw new Error('Game generation failed due to AI model timeout');
    }
  }

  /**
   * Simulate game testing request
   */
  private async simulateGameTesting(
    request: StressTestRequest, 
    step: StressTestScenarioStep
  ): Promise<void> {
    // Simulate game testing process
    const testingTime = Math.random() * 5000 + 2000; // 2-7 seconds
    await this.sleep(testingTime);
    
    // Simulate potential failures
    if (Math.random() < 0.02) { // 2% failure rate
      throw new Error('Game testing failed due to browser timeout');
    }
  }

  /**
   * Simulate game saving request
   */
  private async simulateGameSaving(
    request: StressTestRequest, 
    step: StressTestScenarioStep
  ): Promise<void> {
    // Simulate database write operation
    const saveTime = Math.random() * 1000 + 500; // 0.5-1.5 seconds
    await this.sleep(saveTime);
    
    // Simulate potential failures
    if (Math.random() < 0.01) { // 1% failure rate
      throw new Error('Game saving failed due to database error');
    }
  }

  /**
   * Simulate game loading request
   */
  private async simulateGameLoading(
    request: StressTestRequest, 
    step: StressTestScenarioStep
  ): Promise<void> {
    // Simulate database read operation
    const loadTime = Math.random() * 800 + 200; // 0.2-1.0 seconds
    await this.sleep(loadTime);
    
    // Simulate potential failures
    if (Math.random() < 0.005) { // 0.5% failure rate
      throw new Error('Game loading failed due to network error');
    }
  }

  /**
   * Start system resource monitoring
   */
  private startResourceMonitoring(): NodeJS.Timeout {
    return setInterval(() => {
      const snapshot = this.captureResourceSnapshot();
      this.resourceSnapshots.push(snapshot);
    }, this.config.resourceMonitoringInterval);
  }

  /**
   * Capture current system resource usage
   */
  private captureResourceSnapshot(): SystemResourceSnapshot {
    // In a real implementation, this would use system monitoring APIs
    // For now, we'll simulate resource usage
    return {
      timestamp: Date.now(),
      cpu: {
        usage: Math.random() * 100,
        cores: 8,
        loadAverage: [Math.random() * 2, Math.random() * 2, Math.random() * 2]
      },
      memory: {
        used: Math.random() * 8 * 1024 * 1024 * 1024, // 0-8GB
        total: 16 * 1024 * 1024 * 1024, // 16GB
        usage: Math.random() * 100,
        heap: {
          used: Math.random() * 1024 * 1024 * 1024, // 0-1GB
          total: 2 * 1024 * 1024 * 1024 // 2GB
        }
      },
      network: {
        bytesIn: Math.random() * 1000000,
        bytesOut: Math.random() * 1000000,
        connectionsActive: this.virtualUsers.size,
        connectionsTotal: this.requests.size
      },
      storage: {
        reads: Math.random() * 1000,
        writes: Math.random() * 500,
        usage: Math.random() * 100
      }
    };
  }

  /**
   * Wait for all active requests to complete
   */
  private async waitForCompletion(): Promise<void> {
    const maxWaitTime = 60000; // 1 minute
    const startWait = Date.now();
    
    while (this.hasActiveUsers() && (Date.now() - startWait) < maxWaitTime) {
      await this.sleep(1000);
    }
    
    // Force stop any remaining users
    this.virtualUsers.forEach(user => {
      user.isActive = false;
    });
  }

  /**
   * Check if there are active users
   */
  private hasActiveUsers(): boolean {
    return Array.from(this.virtualUsers.values()).some(user => user.isActive);
  }

  /**
   * Generate comprehensive stress test results
   */
  private generateStressTestResult(): StressTestResult {
    const allRequests = Array.from(this.requests.values());
    const allErrors = Array.from(this.virtualUsers.values())
      .flatMap(user => user.errors);
    
    const totalRequests = allRequests.length;
    const successfulRequests = allRequests.filter(r => r.success).length;
    const failedRequests = totalRequests - successfulRequests;
    
    const responseTimes = allRequests
      .filter(r => r.success)
      .map(r => r.responseTime);
    
    const avgResponseTime = responseTimes.length > 0 
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length 
      : 0;
    
    const maxResponseTime = responseTimes.length > 0 
      ? Math.max(...responseTimes) 
      : 0;
    
    const minResponseTime = responseTimes.length > 0 
      ? Math.min(...responseTimes) 
      : 0;
    
    const p95ResponseTime = this.calculatePercentile(responseTimes, 95);
    const p99ResponseTime = this.calculatePercentile(responseTimes, 99);
    
    const throughput = totalRequests / ((this.endTime - this.startTime) / 1000);
    const errorRate = totalRequests > 0 ? (failedRequests / totalRequests) * 100 : 0;
    
    return {
      testId: `stress-test-${Date.now()}`,
      startTime: new Date(this.startTime),
      endTime: new Date(this.endTime),
      duration: this.endTime - this.startTime,
      configuration: this.config,
      
      performance: {
        totalRequests,
        successfulRequests,
        failedRequests,
        errorRate,
        throughput,
        responseTime: {
          average: avgResponseTime,
          min: minResponseTime,
          max: maxResponseTime,
          p95: p95ResponseTime,
          p99: p99ResponseTime
        }
      },
      
      resourceUsage: this.analyzeResourceUsage(),
      errors: this.categorizeErrors(allErrors),
      recommendations: this.generatePerformanceRecommendations(errorRate, avgResponseTime),
      
      passed: errorRate < this.config.errorThreshold && avgResponseTime < this.config.timeoutThreshold
    };
  }

  // Helper methods
  private selectRandomScenario(): StressTestScenario {
    // Return a default scenario for now
    return {
      id: 'default-scenario',
      name: 'Default Game Generation Scenario',
      description: 'Basic game generation and testing flow',
      steps: [
        {
          type: 'generate_game',
          payload: { prompt: 'Create a simple platformer game' },
          delay: 1000
        },
        {
          type: 'test_game',
          payload: {},
          delay: 500
        },
        {
          type: 'save_game',
          payload: {},
          delay: 0
        }
      ]
    };
  }

  private categorizeError(error: any): StressTestError['type'] {
    const message = error instanceof Error ? error.message : String(error);
    
    if (message.includes('timeout')) return 'timeout';
    if (message.includes('network')) return 'network_error';
    if (message.includes('validation')) return 'validation_error';
    return 'server_error';
  }

  private calculatePercentile(values: number[], percentile: number): number {
    if (values.length === 0) return 0;
    
    const sorted = [...values].sort((a, b) => a - b);
    const index = Math.ceil((percentile / 100) * sorted.length) - 1;
    return sorted[Math.max(0, index)];
  }

  private analyzeResourceUsage(): any {
    if (this.resourceSnapshots.length === 0) return null;
    
    const cpuUsages = this.resourceSnapshots.map(s => s.cpu.usage);
    const memoryUsages = this.resourceSnapshots.map(s => s.memory.usage);
    
    return {
      cpu: {
        average: cpuUsages.reduce((a, b) => a + b, 0) / cpuUsages.length,
        max: Math.max(...cpuUsages),
        min: Math.min(...cpuUsages)
      },
      memory: {
        average: memoryUsages.reduce((a, b) => a + b, 0) / memoryUsages.length,
        max: Math.max(...memoryUsages),
        min: Math.min(...memoryUsages)
      }
    };
  }

  private categorizeErrors(errors: StressTestError[]): Record<string, number> {
    const categories: Record<string, number> = {};
    
    errors.forEach(error => {
      categories[error.type] = (categories[error.type] || 0) + 1;
    });
    
    return categories;
  }

  private generatePerformanceRecommendations(
    errorRate: number, 
    avgResponseTime: number
  ): string[] {
    const recommendations: string[] = [];
    
    if (errorRate > 5) {
      recommendations.push('High error rate detected. Consider scaling infrastructure.');
    }
    
    if (avgResponseTime > 10000) {
      recommendations.push('High response times. Consider optimizing AI model performance.');
    }
    
    if (recommendations.length === 0) {
      recommendations.push('System performance is within acceptable limits.');
    }
    
    return recommendations;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Supporting interfaces
export interface StressTestScenario {
  id: string;
  name: string;
  description: string;
  steps: StressTestScenarioStep[];
}

export interface StressTestScenarioStep {
  type: 'generate_game' | 'test_game' | 'save_game' | 'load_game';
  payload?: any;
  delay?: number; // milliseconds to wait after this step
}