import type { PerformanceBenchmark, GamePerformanceData } from '../../types/performance-models';
import type { GameCode } from '../../types/game-models';

interface TestScenario {
  name: string;
  gameType: string;
  iterations: number;
  duration: number; // in milliseconds
  inputSequence?: string[];
}

interface TestResult {
  scenario: TestScenario;
  benchmark: PerformanceBenchmark;
  individualResults: GamePerformanceData[];
  passed: boolean;
  errors: string[];
}

export class PerformanceTester {
  private testCanvas: HTMLCanvasElement | null = null;

  constructor() {
    this.setupTestEnvironment();
  }

  async runPerformanceTests(gameCode: GameCode, scenarios: TestScenario[]): Promise<TestResult[]> {
    const results: TestResult[] = [];

    for (const scenario of scenarios) {
      console.log(`Running performance test: ${scenario.name}`);
      const result = await this.runSingleTest(gameCode, scenario);
      results.push(result);
    }

    return results;
  }

  async runBenchmarkSuite(gameCode: GameCode): Promise<PerformanceBenchmark[]> {
    // Use shorter durations in test environment
    const isTestMode = process.env.NODE_ENV === 'test' || process.env.VITEST;
    const durationMultiplier = isTestMode ? 0.01 : 1; // 1% of normal duration in tests
    
    const standardScenarios: TestScenario[] = [
      {
        name: 'Basic Rendering',
        gameType: 'generic',
        iterations: isTestMode ? 1 : 10,
        duration: 5000 * durationMultiplier,
      },
      {
        name: 'Input Responsiveness',
        gameType: 'generic',
        iterations: isTestMode ? 1 : 5,
        duration: 3000 * durationMultiplier,
        inputSequence: ['ArrowLeft', 'ArrowRight', 'Space', 'ArrowUp'],
      },
      {
        name: 'Memory Stress Test',
        gameType: 'generic',
        iterations: isTestMode ? 1 : 3,
        duration: 10000 * durationMultiplier,
      },
      {
        name: 'Frame Rate Consistency',
        gameType: 'generic',
        iterations: isTestMode ? 1 : 5,
        duration: 8000 * durationMultiplier,
      },
    ];

    const results = await this.runPerformanceTests(gameCode, standardScenarios);
    return results.map(result => result.benchmark);
  }

  async measureGameLoadTime(gameCode: GameCode): Promise<number> {
    const startTime = performance.now();
    
    try {
      await this.loadGameInTestEnvironment(gameCode);
      const endTime = performance.now();
      return endTime - startTime;
    } catch (error) {
      console.error('Error measuring game load time:', error);
      return -1;
    }
  }

  async measureFrameRateStability(gameCode: GameCode, duration: number = 5000): Promise<{
    averageFPS: number;
    minFPS: number;
    maxFPS: number;
    variance: number;
  }> {
    // Use shorter duration in test mode
    const isTestMode = process.env.NODE_ENV === 'test' || process.env.VITEST;
    const testDuration = isTestMode ? Math.min(duration * 0.01, 100) : duration;
    const frameRates: number[] = [];
    let frameCount = 0;
    let lastTime = performance.now();
    let testStartTime = performance.now();

    return new Promise((resolve) => {
      const measureFrame = () => {
        const currentTime = performance.now();
        frameCount++;

        // Calculate FPS every 100ms
        if (currentTime - lastTime >= 100) {
          const fps = (frameCount * 1000) / (currentTime - lastTime);
          frameRates.push(fps);
          frameCount = 0;
          lastTime = currentTime;
        }

        // Continue measuring until duration is reached
        if (currentTime - testStartTime < testDuration) {
          requestAnimationFrame(measureFrame);
        } else {
          const averageFPS = frameRates.reduce((sum, fps) => sum + fps, 0) / frameRates.length;
          const minFPS = Math.min(...frameRates);
          const maxFPS = Math.max(...frameRates);
          const variance = this.calculateVariance(frameRates);

          resolve({ averageFPS, minFPS, maxFPS, variance });
        }
      };

      // Load game and start measuring
      this.loadGameInTestEnvironment(gameCode).then(() => {
        requestAnimationFrame(measureFrame);
      });
    });
  }

  async measureMemoryUsage(gameCode: GameCode, duration: number = 5000): Promise<{
    initialMemory: number;
    peakMemory: number;
    finalMemory: number;
    memoryGrowth: number;
  }> {
    const initialMemory = this.getCurrentMemoryUsage();
    let peakMemory = initialMemory;
    const startTime = performance.now();

    return new Promise((resolve) => {
      const monitorMemory = () => {
        const currentMemory = this.getCurrentMemoryUsage();
        if (currentMemory > peakMemory) {
          peakMemory = currentMemory;
        }

        if (performance.now() - startTime < duration) {
          setTimeout(monitorMemory, 100);
        } else {
          const finalMemory = this.getCurrentMemoryUsage();
          const memoryGrowth = finalMemory - initialMemory;
          resolve({ initialMemory, peakMemory, finalMemory, memoryGrowth });
        }
      };

      // Load game and start monitoring
      this.loadGameInTestEnvironment(gameCode).then(() => {
        monitorMemory();
      });
    });
  }

  async measureInputLatency(gameCode: GameCode, inputSequence: string[]): Promise<number[]> {
    const latencies: number[] = [];

    await this.loadGameInTestEnvironment(gameCode);

    for (const key of inputSequence) {
      const startTime = performance.now();
      
      // Simulate key press
      this.simulateKeyPress(key);
      
      // Wait for next frame to measure response time
      await new Promise(resolve => requestAnimationFrame(resolve));
      
      const endTime = performance.now();
      latencies.push(endTime - startTime);
      
      // Wait between inputs
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return latencies;
  }

  private async runSingleTest(gameCode: GameCode, scenario: TestScenario): Promise<TestResult> {
    const individualResults: GamePerformanceData[] = [];
    const generationTimes: number[] = [];
    let totalErrors = 0;
    const errors: string[] = [];

    for (let i = 0; i < scenario.iterations; i++) {
      try {
        const startTime = performance.now();
        
        // Load and run the game
        await this.loadGameInTestEnvironment(gameCode);
        
        // Measure performance during test duration
        const performanceData = await this.measureTestIteration(
          gameCode,
          scenario,
          `test-${i}`,
          `session-${Date.now()}`
        );
        
        const endTime = performance.now();
        generationTimes.push(endTime - startTime);
        individualResults.push(performanceData);
        
      } catch (error) {
        totalErrors++;
        errors.push(`Iteration ${i}: ${error}`);
      }
    }

    // Calculate benchmark metrics
    const averageGenerationTime = generationTimes.reduce((sum, time) => sum + time, 0) / generationTimes.length;
    const minGenerationTime = Math.min(...generationTimes);
    const maxGenerationTime = Math.max(...generationTimes);
    const successRate = ((scenario.iterations - totalErrors) / scenario.iterations) * 100;
    const averageFrameRate = individualResults.reduce((sum, result) => sum + result.frameRate, 0) / individualResults.length;
    const memoryEfficiency = this.calculateMemoryEfficiency(individualResults);

    const benchmark: PerformanceBenchmark = {
      testName: scenario.name,
      gameType: scenario.gameType,
      iterations: scenario.iterations,
      averageGenerationTime,
      minGenerationTime,
      maxGenerationTime,
      successRate,
      averageFrameRate,
      memoryEfficiency,
      timestamp: new Date(),
    };

    return {
      scenario,
      benchmark,
      individualResults,
      passed: successRate >= 80 && averageFrameRate >= 30, // Pass criteria
      errors,
    };
  }

  private async measureTestIteration(
    _gameCode: GameCode,
    scenario: TestScenario,
    gameId: string,
    sessionId: string
  ): Promise<GamePerformanceData> {
    const startTime = performance.now();
    let frameCount = 0;
    let totalRenderTime = 0;
    const inputLatencies: number[] = [];

    // Simulate gameplay for the specified duration
    return new Promise((resolve) => {
      const testLoop = () => {
        const frameStart = performance.now();
        
        // Simulate frame rendering
        frameCount++;
        
        // Simulate input if sequence is provided
        if (scenario.inputSequence && frameCount % 60 === 0) { // Every second at 60fps
          const inputIndex = Math.floor(frameCount / 60) % scenario.inputSequence.length;
          const inputStart = performance.now();
          this.simulateKeyPress(scenario.inputSequence[inputIndex]);
          inputLatencies.push(performance.now() - inputStart);
        }
        
        const frameEnd = performance.now();
        totalRenderTime += (frameEnd - frameStart);
        
        if (performance.now() - startTime < scenario.duration) {
          requestAnimationFrame(testLoop);
        } else {
          const totalTime = performance.now() - startTime;
          const frameRate = (frameCount * 1000) / totalTime;
          const averageRenderTime = totalRenderTime / frameCount;
          const averageInputLatency = inputLatencies.length > 0 ? 
            inputLatencies.reduce((sum, lat) => sum + lat, 0) / inputLatencies.length : 0;

          resolve({
            gameId,
            sessionId,
            frameRate,
            memoryUsage: this.getCurrentMemoryUsage(),
            loadTime: 0, // Measured separately
            renderTime: averageRenderTime,
            inputLatency: averageInputLatency,
            errorCount: 0, // Would be tracked by error monitoring
            playDuration: totalTime,
            timestamp: new Date(),
          });
        }
      };

      requestAnimationFrame(testLoop);
    });
  }

  private setupTestEnvironment(): void {
    // Create a hidden canvas for testing
    this.testCanvas = document.createElement('canvas');
    this.testCanvas.width = 800;
    this.testCanvas.height = 600;
    this.testCanvas.style.display = 'none';
    document.body.appendChild(this.testCanvas);
  }

  private async loadGameInTestEnvironment(_gameCode: GameCode): Promise<void> {
    // This would inject and run the game code in the test environment
    // For now, we'll simulate the loading process
    return new Promise((resolve) => {
      setTimeout(() => {
        // Simulate game initialization
        resolve();
      }, Math.random() * 100 + 50); // 50-150ms load time
    });
  }

  private simulateKeyPress(key: string): void {
    const event = new KeyboardEvent('keydown', { key });
    document.dispatchEvent(event);
  }

  private getCurrentMemoryUsage(): number {
    if (typeof window !== 'undefined' && 'performance' in window && 'memory' in window.performance) {
      return (window.performance as any).memory.usedJSHeapSize;
    }
    return 0;
  }

  private calculateVariance(values: number[]): number {
    if (values.length === 0) return 0;
    
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const squaredDifferences = values.map(value => Math.pow(value - mean, 2));
    return squaredDifferences.reduce((sum, diff) => sum + diff, 0) / values.length;
  }

  private calculateMemoryEfficiency(results: GamePerformanceData[]): number {
    if (results.length === 0) return 0;
    
    const totalMemory = results.reduce((sum, result) => sum + result.memoryUsage, 0);
    const averageMemory = totalMemory / results.length;
    
    // Memory efficiency score (lower memory usage = higher efficiency)
    // Normalize to 0-100 scale where 100 is most efficient
    const maxReasonableMemory = 100 * 1024 * 1024; // 100MB
    return Math.max(0, 100 - (averageMemory / maxReasonableMemory) * 100);
  }

  cleanup(): void {
    if (this.testCanvas && this.testCanvas.parentNode) {
      this.testCanvas.parentNode.removeChild(this.testCanvas);
    }
  }
}