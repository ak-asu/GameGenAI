/**
 * Example usage of the Performance Monitoring System
 * 
 * This file demonstrates how to integrate performance monitoring
 * into the AI Game Generator application.
 */

import { PerformanceMonitoringService } from './PerformanceMonitoringService';
import type { GameCode } from '../../types/game-models';

// Initialize the performance monitoring service
const performanceService = new PerformanceMonitoringService('us-east-1');

export async function initializePerformanceMonitoring() {
  await performanceService.initialize();
  console.log('Performance monitoring initialized');
}

// Example: Track game generation performance
export function trackGameGeneration() {
  // Start tracking
  const { startTime, trackingId } = performanceService.startGameGeneration();
  
  // Simulate game generation process
  return new Promise((resolve) => {
    setTimeout(() => {
      // End tracking with success
      performanceService.endGameGeneration(startTime, trackingId, true, 0);
      resolve(trackingId);
    }, 2000); // 2 second generation time
  });
}

// Example: Monitor game runtime performance
export function monitorGameRuntime(gameId: string, sessionId: string) {
  // Start monitoring
  performanceService.startGameMonitoring(gameId, sessionId);
  
  // Simulate game events
  setTimeout(() => {
    // Record input latency
    const inputStart = performance.now();
    setTimeout(() => {
      performanceService.recordInputLatency(inputStart, performance.now());
    }, 50); // 50ms input latency
    
    // Record render time
    performanceService.recordRenderTime(16.67); // 60 FPS
  }, 1000);
  
  // Stop monitoring after 10 seconds and get suggestions
  setTimeout(() => {
    const suggestions = performanceService.stopGameMonitoring();
    console.log('Optimization suggestions:', suggestions);
  }, 10000);
}

// Example: Optimize game code
export function optimizeGameCode(gameCode: GameCode): GameCode {
  // Analyze performance first
  performanceService.analyzeGamePerformance(gameCode).then(analysis => {
    console.log('Performance analysis:', analysis);
    console.log('Optimization suggestions:', analysis.optimizationSuggestions);
  });
  
  // Apply optimizations
  const optimizedCode = performanceService.optimizeGameCode(gameCode);
  console.log('Code optimized successfully');
  
  return optimizedCode;
}

// Example: Get performance dashboard data
export async function getPerformanceDashboard() {
  const dashboardData = await performanceService.getDashboardData();
  
  console.log('System Health:', dashboardData.systemHealth);
  console.log('Active Alerts:', dashboardData.activeAlerts.length);
  console.log('Cache Hit Rate:', dashboardData.cacheMetrics.hitRate + '%');
  
  return dashboardData;
}

// Example: Generate performance report
export async function generatePerformanceReport() {
  const report = await performanceService.getPerformanceReport();
  
  console.log('Performance Score:', report.performanceScore + '/100');
  console.log('Summary:', report.summary);
  
  if (report.criticalIssues.length > 0) {
    console.warn('Critical Issues:', report.criticalIssues);
  }
  
  if (report.recommendations.length > 0) {
    console.log('Recommendations:', report.recommendations);
  }
  
  return report;
}

// Example: Handle alerts
export async function handleAlerts() {
  const alerts = await performanceService.checkAlerts();
  
  if (alerts.length > 0) {
    console.warn(`Found ${alerts.length} active alerts:`);
    
    alerts.forEach(alert => {
      console.warn(`- ${alert.severity.toUpperCase()}: ${alert.message}`);
      
      // Auto-resolve low severity alerts after logging
      if (alert.severity === 'low') {
        performanceService.resolveAlert(alert.id);
        console.log(`Auto-resolved alert: ${alert.id}`);
      }
    });
  } else {
    console.log('No active alerts');
  }
  
  return alerts;
}

// Example: Cache management
export function manageCachePerformance() {
  // Get current cache metrics
  const metrics = performanceService.getCacheMetrics();
  console.log('Cache Performance:', {
    hitRate: metrics.hitRate + '%',
    size: metrics.cacheSize,
    requests: metrics.totalRequests
  });
  
  // Optimize cache if hit rate is low
  if (metrics.hitRate < 70) {
    console.log('Cache hit rate is low, optimizing...');
    performanceService.optimizeCache();
  }
  
  // Clear expired entries
  performanceService.clearExpiredCache();
}

// Example: Export performance data
export function exportPerformanceData(format: 'json' | 'csv' = 'json') {
  const data = performanceService.exportPerformanceData(format);
  
  // In a real application, you might save this to a file or send to analytics
  console.log(`Performance data exported in ${format} format`);
  console.log('Data size:', data.length, 'characters');
  
  return data;
}

// Example: Complete workflow
export async function completePerformanceWorkflow() {
  try {
    // Initialize
    await initializePerformanceMonitoring();
    
    // Track a game generation
    const trackingId = await trackGameGeneration();
    console.log('Game generation tracked:', trackingId);
    
    // Monitor runtime performance
    monitorGameRuntime('game-123', 'session-456');
    
    // Check system health
    const health = performanceService.getSystemHealthStatus();
    console.log('System health:', health);
    
    // Handle any alerts
    await handleAlerts();
    
    // Manage cache
    manageCachePerformance();
    
    // Generate report
    await generatePerformanceReport();
    
    // Export data for analysis
    exportPerformanceData('json');
    
    console.log('Performance monitoring workflow completed successfully');
    
  } catch (error) {
    console.error('Error in performance monitoring workflow:', error);
  }
}

// Example game code for testing
export const sampleGameCode: GameCode = {
  html: `
    <canvas id="gameCanvas" width="800" height="600"></canvas>
    <div id="score">Score: 0</div>
  `,
  css: `
    canvas {
      border: 2px solid #333;
      display: block;
      margin: 20px auto;
    }
    #score {
      text-align: center;
      font-size: 24px;
      font-family: Arial, sans-serif;
    }
  `,
  javascript: `
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const scoreElement = document.getElementById('score');
    
    let player = { x: 400, y: 300, width: 30, height: 30, speed: 5 };
    let enemies = [];
    let score = 0;
    let gameRunning = true;
    
    // Create enemies
    for (let i = 0; i < 5; i++) {
      enemies.push({
        x: Math.random() * (canvas.width - 30),
        y: Math.random() * (canvas.height - 30),
        width: 20,
        height: 20,
        speed: 2 + Math.random() * 3
      });
    }
    
    function gameLoop() {
      if (!gameRunning) return;
      
      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      // Draw player
      ctx.fillStyle = 'blue';
      ctx.fillRect(player.x, player.y, player.width, player.height);
      
      // Update and draw enemies
      ctx.fillStyle = 'red';
      enemies.forEach(enemy => {
        enemy.x += enemy.speed;
        if (enemy.x > canvas.width) {
          enemy.x = -enemy.width;
          score += 10;
        }
        ctx.fillRect(enemy.x, enemy.y, enemy.width, enemy.height);
      });
      
      // Update score
      scoreElement.textContent = 'Score: ' + score;
      
      requestAnimationFrame(gameLoop);
    }
    
    // Handle input
    document.addEventListener('keydown', (e) => {
      switch(e.key) {
        case 'ArrowUp':
          if (player.y > 0) player.y -= player.speed;
          break;
        case 'ArrowDown':
          if (player.y < canvas.height - player.height) player.y += player.speed;
          break;
        case 'ArrowLeft':
          if (player.x > 0) player.x -= player.speed;
          break;
        case 'ArrowRight':
          if (player.x < canvas.width - player.width) player.x += player.speed;
          break;
      }
    });
    
    // Start game
    gameLoop();
  `,
  assets: [],
  metadata: {
    version: '1.0.0',
    generatedAt: new Date(),
    agentVersions: {
      'prompt-agent': '1.0.0',
      'design-agent': '1.0.0',
      'code-agent': '1.0.0'
    }
  }
};

// Example: Test with sample game
export async function testWithSampleGame() {
  await initializePerformanceMonitoring();
  
  // Optimize the sample game
  const optimizedGame = optimizeGameCode(sampleGameCode);
  
  // Run performance tests
  const benchmarks = await performanceService.runPerformanceTests(optimizedGame);
  console.log('Benchmark results:', benchmarks);
  
  // Measure specific metrics
  const loadTime = await performanceService.measureGameLoadTime(optimizedGame);
  console.log('Load time:', loadTime + 'ms');
  
  return {
    optimizedGame,
    benchmarks,
    loadTime
  };
}

// Cleanup function
export async function shutdownPerformanceMonitoring() {
  await performanceService.shutdown();
  console.log('Performance monitoring shut down');
}