export interface RuntimeError {
  timestamp: number;
  type: 'javascript' | 'unhandledrejection' | 'performance' | 'memory';
  message: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  error?: any;
  stack?: string;
  sessionId: string;
  gameId: string;
}

export interface PerformanceAlert {
  timestamp: number;
  type: 'fps_drop' | 'memory_leak' | 'high_latency';
  value: number;
  threshold: number;
  sessionId: string;
  gameId: string;
}

export interface PerformanceMetrics {
  frameRate: number;
  memoryUsage: number;
  inputLatency: number;
  renderTime: number;
}

export interface MonitoringConfig {
  sessionId: string;
  gameId: string;
  websocketUrl?: string;
  performanceThresholds: {
    minFrameRate: number;
    maxMemoryUsage: number;
    maxInputLatency: number;
  };
  errorReportingEnabled: boolean;
  performanceMonitoringEnabled: boolean;
}

export class RuntimeMonitorClient {
  private config: MonitoringConfig;
  private websocket: WebSocket | null = null;
  private isMonitoring = false;
  private performanceMetrics: PerformanceMetrics = {
    frameRate: 0,
    memoryUsage: 0,
    inputLatency: 0,
    renderTime: 0
  };

  private performanceCheckInterval: number | null = null;
  private errorHandlers: Array<(error: RuntimeError) => void> = [];
  private performanceHandlers: Array<(alert: PerformanceAlert) => void> = [];

  constructor(config: MonitoringConfig) {
    this.config = config;
  }

  /**
   * Start runtime monitoring
   */
  async startMonitoring(): Promise<void> {
    if (this.isMonitoring) {
      console.warn('Runtime monitoring already started');
      return;
    }

    console.log('Starting runtime monitoring for session:', this.config.sessionId);
    this.isMonitoring = true;

    // Set up error monitoring
    if (this.config.errorReportingEnabled) {
      this.setupErrorMonitoring();
    }

    // Set up performance monitoring
    if (this.config.performanceMonitoringEnabled) {
      this.setupPerformanceMonitoring();
    }

    // Connect to WebSocket if URL provided
    if (this.config.websocketUrl) {
      await this.connectWebSocket();
    }
  }

  /**
   * Stop runtime monitoring
   */
  stopMonitoring(): void {
    if (!this.isMonitoring) {
      return;
    }

    console.log('Stopping runtime monitoring for session:', this.config.sessionId);
    this.isMonitoring = false;

    // Clean up error handlers
    this.removeErrorMonitoring();

    // Clean up performance monitoring
    if (this.performanceCheckInterval) {
      clearInterval(this.performanceCheckInterval);
      this.performanceCheckInterval = null;
    }

    // Close WebSocket connection
    if (this.websocket) {
      this.websocket.close();
      this.websocket = null;
    }
  }

  /**
   * Add error handler
   */
  onError(handler: (error: RuntimeError) => void): void {
    this.errorHandlers.push(handler);
  }

  /**
   * Add performance alert handler
   */
  onPerformanceAlert(handler: (alert: PerformanceAlert) => void): void {
    this.performanceHandlers.push(handler);
  }

  /**
   * Get current performance metrics
   */
  getPerformanceMetrics(): PerformanceMetrics {
    return { ...this.performanceMetrics };
  }

  /**
   * Inject monitoring code into game canvas
   */
  injectGameMonitoring(_canvas: HTMLCanvasElement): string {
    return `
// Runtime Monitor Injection
(function() {
  const runtimeMonitor = window.runtimeMonitor;
  if (!runtimeMonitor) return;

  // Frame rate monitoring
  let frameCount = 0;
  let lastTime = performance.now();
  
  const originalRequestAnimationFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = function(callback) {
    return originalRequestAnimationFrame.call(window, function(timestamp) {
      frameCount++;
      const currentTime = performance.now();
      
      if (currentTime - lastTime >= 1000) {
        const fps = Math.round((frameCount * 1000) / (currentTime - lastTime));
        runtimeMonitor.updateFrameRate(fps);
        frameCount = 0;
        lastTime = currentTime;
      }
      
      const startRender = performance.now();
      const result = callback(timestamp);
      const renderTime = performance.now() - startRender;
      runtimeMonitor.updateRenderTime(renderTime);
      
      return result;
    });
  };

  // Input latency monitoring
  const inputEvents = ['keydown', 'keyup', 'mousedown', 'mouseup', 'click'];
  inputEvents.forEach(eventType => {
    canvas.addEventListener(eventType, function(event) {
      const inputTime = performance.now();
      runtimeMonitor.recordInputLatency(inputTime - event.timeStamp);
    }, true);
  });

  // Memory monitoring (if available)
  if (performance.memory) {
    setInterval(() => {
      runtimeMonitor.updateMemoryUsage(performance.memory.usedJSHeapSize);
    }, 2000);
  }

  // Canvas context monitoring
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const originalDrawImage = ctx.drawImage;
    ctx.drawImage = function(...args) {
      try {
        return originalDrawImage.apply(this, args);
      } catch (error) {
        runtimeMonitor.reportError({
          type: 'javascript',
          message: 'Canvas drawImage error: ' + error.message,
          error: error,
          timestamp: Date.now()
        });
        throw error;
      }
    };

    const originalFillRect = ctx.fillRect;
    ctx.fillRect = function(...args) {
      try {
        return originalFillRect.apply(this, args);
      } catch (error) {
        runtimeMonitor.reportError({
          type: 'javascript',
          message: 'Canvas fillRect error: ' + error.message,
          error: error,
          timestamp: Date.now()
        });
        throw error;
      }
    };
  }
})();`;
  }

  private setupErrorMonitoring(): void {
    // Global error handler
    window.addEventListener('error', (event) => {
      if (!this.isMonitoring) return;

      const error: RuntimeError = {
        timestamp: Date.now(),
        type: 'javascript',
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error,
        stack: event.error?.stack,
        sessionId: this.config.sessionId,
        gameId: this.config.gameId
      };

      this.handleError(error);
    });

    // Unhandled promise rejection handler
    window.addEventListener('unhandledrejection', (event) => {
      if (!this.isMonitoring) return;

      const error: RuntimeError = {
        timestamp: Date.now(),
        type: 'unhandledrejection',
        message: event.reason?.message || 'Unhandled promise rejection',
        error: event.reason,
        stack: event.reason?.stack,
        sessionId: this.config.sessionId,
        gameId: this.config.gameId
      };

      this.handleError(error);
    });

    // Expose global runtime monitor for injected code
    (window as any).runtimeMonitor = {
      updateFrameRate: (fps: number) => this.updateFrameRate(fps),
      updateRenderTime: (time: number) => this.updateRenderTime(time),
      updateMemoryUsage: (usage: number) => this.updateMemoryUsage(usage),
      recordInputLatency: (latency: number) => this.recordInputLatency(latency),
      reportError: (error: Partial<RuntimeError>) => this.reportError(error)
    };
  }

  private removeErrorMonitoring(): void {
    // Remove global runtime monitor
    delete (window as any).runtimeMonitor;
  }

  private setupPerformanceMonitoring(): void {
    this.performanceCheckInterval = window.setInterval(() => {
      this.checkPerformanceThresholds();
    }, 2000); // Check every 2 seconds
  }

  private updateFrameRate(fps: number): void {
    this.performanceMetrics.frameRate = fps;
  }

  private updateRenderTime(time: number): void {
    this.performanceMetrics.renderTime = time;
  }

  private updateMemoryUsage(usage: number): void {
    this.performanceMetrics.memoryUsage = usage;
  }

  private recordInputLatency(latency: number): void {
    // Use exponential moving average for smoother latency tracking
    const alpha = 0.1;
    this.performanceMetrics.inputLatency = 
      alpha * latency + (1 - alpha) * this.performanceMetrics.inputLatency;
  }

  private reportError(errorData: Partial<RuntimeError>): void {
    const error: RuntimeError = {
      timestamp: Date.now(),
      type: 'javascript',
      message: 'Unknown error',
      sessionId: this.config.sessionId,
      gameId: this.config.gameId,
      ...errorData
    };

    this.handleError(error);
  }

  private handleError(error: RuntimeError): void {
    console.warn('Runtime error detected:', error);

    // Notify local handlers
    this.errorHandlers.forEach(handler => {
      try {
        handler(error);
      } catch (e) {
        console.error('Error handler failed:', e);
      }
    });

    // Send to backend via WebSocket
    if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
      this.websocket.send(JSON.stringify({
        action: 'runtimeError',
        data: error
      }));
    }
  }

  private checkPerformanceThresholds(): void {
    const { performanceThresholds } = this.config;
    const metrics = this.performanceMetrics;

    // Check frame rate
    if (metrics.frameRate > 0 && metrics.frameRate < performanceThresholds.minFrameRate) {
      this.handlePerformanceAlert({
        timestamp: Date.now(),
        type: 'fps_drop',
        value: metrics.frameRate,
        threshold: performanceThresholds.minFrameRate,
        sessionId: this.config.sessionId,
        gameId: this.config.gameId
      });
    }

    // Check memory usage
    if (metrics.memoryUsage > performanceThresholds.maxMemoryUsage) {
      this.handlePerformanceAlert({
        timestamp: Date.now(),
        type: 'memory_leak',
        value: metrics.memoryUsage,
        threshold: performanceThresholds.maxMemoryUsage,
        sessionId: this.config.sessionId,
        gameId: this.config.gameId
      });
    }

    // Check input latency
    if (metrics.inputLatency > performanceThresholds.maxInputLatency) {
      this.handlePerformanceAlert({
        timestamp: Date.now(),
        type: 'high_latency',
        value: metrics.inputLatency,
        threshold: performanceThresholds.maxInputLatency,
        sessionId: this.config.sessionId,
        gameId: this.config.gameId
      });
    }
  }

  private handlePerformanceAlert(alert: PerformanceAlert): void {
    console.warn('Performance alert:', alert);

    // Notify local handlers
    this.performanceHandlers.forEach(handler => {
      try {
        handler(alert);
      } catch (e) {
        console.error('Performance handler failed:', e);
      }
    });

    // Send to backend via WebSocket
    if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
      this.websocket.send(JSON.stringify({
        action: 'performanceAlert',
        data: alert
      }));
    }
  }

  private async connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.websocket = new WebSocket(this.config.websocketUrl!);

        this.websocket.onopen = () => {
          console.log('Runtime monitor WebSocket connected');
          
          // Send monitoring initialization
          this.websocket!.send(JSON.stringify({
            action: 'startMonitoring',
            data: {
              sessionId: this.config.sessionId,
              gameId: this.config.gameId
            }
          }));
          
          resolve();
        };

        this.websocket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            this.handleWebSocketMessage(message);
          } catch (error) {
            console.error('Failed to parse WebSocket message:', error);
          }
        };

        this.websocket.onerror = (error) => {
          console.error('Runtime monitor WebSocket error:', error);
          reject(error);
        };

        this.websocket.onclose = () => {
          console.log('Runtime monitor WebSocket disconnected');
          this.websocket = null;
        };

      } catch (error) {
        reject(error);
      }
    });
  }

  private handleWebSocketMessage(message: any): void {
    switch (message.type) {
      case 'hotPatch':
        this.applyHotPatch(message.patch);
        break;
      case 'performanceRecommendation':
        console.log('Performance recommendation:', message.recommendation);
        break;
      case 'runtimeMonitor':
        console.log('Runtime monitor status:', message.status);
        break;
      default:
        console.log('Unknown runtime monitor message:', message);
    }
  }

  private applyHotPatch(patch: any): void {
    console.log('Applying hot patch:', patch);
    
    try {
      // In a real implementation, this would apply the code patch
      // For now, we'll just log it and potentially reload the game
      console.warn('Hot patch received but automatic application not implemented');
      console.log('Patch details:', patch);
      
      // Notify the application that a patch is available
      window.dispatchEvent(new CustomEvent('hotPatchAvailable', {
        detail: patch
      }));
      
    } catch (error) {
      console.error('Failed to apply hot patch:', error);
    }
  }
}