import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { GameCode, GameMetrics } from '../types';
import { RuntimeMonitorClient } from '../services/RuntimeMonitorClient';
import type { RuntimeError, PerformanceAlert } from '../services/RuntimeMonitorClient';
import { SageMakerInsights } from './SageMakerInsights';
import './GameCanvas.css';

interface GameCanvasProps {
  gameCode?: GameCode;
  sessionId?: string;
  gameId?: string;
  websocketUrl?: string;
  onError?: (error: Error) => void;
  onGameLoad?: () => void;
  onRuntimeError?: (error: RuntimeError) => void;
  onPerformanceAlert?: (alert: PerformanceAlert) => void;
  showSageMakerInsights?: boolean;
  onSageMakerInsight?: (insights: any) => void;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  gameCode,
  sessionId,
  gameId,
  websocketUrl,
  onError,
  onGameLoad,
  onRuntimeError,
  onPerformanceAlert,
  showSageMakerInsights = true,
  onSageMakerInsight
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const runtimeMonitorRef = useRef<RuntimeMonitorClient | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [gameLoaded, setGameLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [monitoringActive, setMonitoringActive] = useState(false);
  const [performanceMetrics, setPerformanceMetrics] = useState<GameMetrics>({
    fps: 0,
    memoryUsage: 0,
    inputLatency: 0,
    renderTime: 0
  });

  const createGameHTML = useCallback((code: GameCode): string => {
    const canvas = document.createElement('canvas');
    const monitoringCode = runtimeMonitorRef.current?.injectGameMonitoring(canvas) || '';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Generated Game</title>
    <style>
        body {
            margin: 0;
            padding: 0;
            background: #000;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            font-family: Arial, sans-serif;
            overflow: hidden;
        }
        canvas {
            border: 1px solid #333;
            background: #000;
        }
        .game-info {
            position: absolute;
            top: 10px;
            left: 10px;
            color: white;
            font-size: 12px;
            background: rgba(0,0,0,0.7);
            padding: 5px 10px;
            border-radius: 3px;
        }
        .error-display {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            color: #ff6b6b;
            text-align: center;
            background: rgba(0,0,0,0.8);
            padding: 20px;
            border-radius: 8px;
            max-width: 80%;
        }
        .performance-overlay {
            position: absolute;
            top: 10px;
            right: 10px;
            color: white;
            font-size: 10px;
            background: rgba(0,0,0,0.7);
            padding: 5px;
            border-radius: 3px;
            font-family: monospace;
        }
        ${code.css || ''}
    </style>
</head>
<body>
    ${code.html || '<canvas id="gameCanvas" width="800" height="600"></canvas>'}
    
    <div class="performance-overlay" id="performanceOverlay" style="display: none;">
        <div>FPS: <span id="fpsDisplay">0</span></div>
        <div>Memory: <span id="memoryDisplay">0</span>MB</div>
        <div>Latency: <span id="latencyDisplay">0</span>ms</div>
    </div>
    
    <script>
        // Enhanced error handling with runtime monitoring
        window.onerror = function(msg, url, lineNo, columnNo, error) {
            const errorData = {
                type: 'game-error',
                error: {
                    message: msg,
                    line: lineNo,
                    column: columnNo,
                    stack: error ? error.stack : null,
                    filename: url
                }
            };
            
            window.parent.postMessage(errorData, '*');
            
            // Also send to runtime monitor if available
            if (window.runtimeMonitor) {
                window.runtimeMonitor.reportError({
                    type: 'javascript',
                    message: msg,
                    filename: url,
                    lineno: lineNo,
                    colno: columnNo,
                    error: error,
                    stack: error ? error.stack : null,
                    timestamp: Date.now()
                });
            }
            
            return false;
        };

        window.addEventListener('unhandledrejection', function(event) {
            const errorData = {
                type: 'game-error',
                error: {
                    message: event.reason.message || 'Unhandled promise rejection',
                    stack: event.reason.stack || null
                }
            };
            
            window.parent.postMessage(errorData, '*');
            
            // Also send to runtime monitor if available
            if (window.runtimeMonitor) {
                window.runtimeMonitor.reportError({
                    type: 'unhandledrejection',
                    message: event.reason.message || 'Unhandled promise rejection',
                    error: event.reason,
                    stack: event.reason.stack,
                    timestamp: Date.now()
                });
            }
        });

        // Game loaded notification
        window.addEventListener('load', function() {
            window.parent.postMessage({ type: 'game-loaded' }, '*');
            
            // Show performance overlay if monitoring is active
            if (window.runtimeMonitor) {
                const overlay = document.getElementById('performanceOverlay');
                if (overlay) {
                    overlay.style.display = 'block';
                }
            }
        });

        // Performance metrics display update
        function updatePerformanceDisplay() {
            if (window.runtimeMonitor) {
                const metrics = window.runtimeMonitor.getPerformanceMetrics ? 
                    window.runtimeMonitor.getPerformanceMetrics() : null;
                
                if (metrics) {
                    const fpsDisplay = document.getElementById('fpsDisplay');
                    const memoryDisplay = document.getElementById('memoryDisplay');
                    const latencyDisplay = document.getElementById('latencyDisplay');
                    
                    if (fpsDisplay) fpsDisplay.textContent = Math.round(metrics.frameRate);
                    if (memoryDisplay) memoryDisplay.textContent = Math.round(metrics.memoryUsage / (1024 * 1024));
                    if (latencyDisplay) latencyDisplay.textContent = Math.round(metrics.inputLatency);
                }
            }
        }

        // Update performance display every second
        setInterval(updatePerformanceDisplay, 1000);

        // Keyboard event forwarding
        document.addEventListener('keydown', function(e) {
            // Prevent default for game keys to avoid browser shortcuts
            const gameKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
            if (gameKeys.includes(e.code)) {
                e.preventDefault();
            }
        });

        document.addEventListener('keyup', function(e) {
            const gameKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
            if (gameKeys.includes(e.code)) {
                e.preventDefault();
            }
        });

        // Focus management
        window.addEventListener('focus', function() {
            document.body.focus();
        });

        // Hot patch handling
        window.addEventListener('hotPatchAvailable', function(event) {
            console.log('Hot patch available:', event.detail);
            window.parent.postMessage({
                type: 'hot-patch-available',
                patch: event.detail
            }, '*');
        });

        // Inject runtime monitoring code
        ${monitoringCode}

        try {
            ${code.javascript || ''}
        } catch (error) {
            const errorData = {
                type: 'game-error',
                error: {
                    message: error.message,
                    stack: error.stack
                }
            };
            
            window.parent.postMessage(errorData, '*');
            
            if (window.runtimeMonitor) {
                window.runtimeMonitor.reportError({
                    type: 'javascript',
                    message: error.message,
                    error: error,
                    stack: error.stack,
                    timestamp: Date.now()
                });
            }
        }
    </script>
</body>
</html>`;
  }, []);

  const loadGame = useCallback(async (code: GameCode) => {
    if (!iframeRef.current) return;

    setIsLoading(true);
    setError(null);
    setGameLoaded(false);

    try {
      const gameHTML = createGameHTML(code);
      const blob = new Blob([gameHTML], { type: 'text/html' });
      const url = URL.createObjectURL(blob);

      iframeRef.current.src = url;

      // Cleanup previous URL
      return () => URL.revokeObjectURL(url);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to load game');
      setError(error.message);
      onError?.(error);
      setIsLoading(false);
    }
  }, [createGameHTML, onError]);

  // Initialize runtime monitoring
  useEffect(() => {
    if (sessionId && gameId && websocketUrl) {
      const monitor = new RuntimeMonitorClient({
        sessionId,
        gameId,
        websocketUrl,
        performanceThresholds: {
          minFrameRate: 30,
          maxMemoryUsage: 100 * 1024 * 1024, // 100MB
          maxInputLatency: 100 // 100ms
        },
        errorReportingEnabled: true,
        performanceMonitoringEnabled: true
      });

      // Set up event handlers
      monitor.onError((error) => {
        console.warn('Runtime error detected:', error);
        onRuntimeError?.(error);
      });

      monitor.onPerformanceAlert((alert) => {
        console.warn('Performance alert:', alert);
        onPerformanceAlert?.(alert);
      });

      runtimeMonitorRef.current = monitor;

      // Start monitoring
      monitor.startMonitoring().then(() => {
        setMonitoringActive(true);
        console.log('Runtime monitoring started');
      }).catch((error) => {
        console.error('Failed to start runtime monitoring:', error);
      });

      return () => {
        monitor.stopMonitoring();
        runtimeMonitorRef.current = null;
        setMonitoringActive(false);
      };
    }
  }, [sessionId, gameId, websocketUrl, onRuntimeError, onPerformanceAlert]);

  // Update performance metrics display
  useEffect(() => {
    if (!monitoringActive || !runtimeMonitorRef.current) return;

    const interval = setInterval(() => {
      const metrics = runtimeMonitorRef.current?.getPerformanceMetrics();
      if (metrics) {
        setPerformanceMetrics(metrics);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [monitoringActive]);

  useEffect(() => {
    if (gameCode) {
      let cleanup: (() => void) | undefined;

      loadGame(gameCode).then((cleanupFn) => {
        cleanup = cleanupFn;
      });

      return () => {
        if (cleanup) {
          cleanup();
        }
      };
    }
  }, [gameCode, loadGame]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;

      switch (event.data.type) {
        case 'game-loaded':
          setIsLoading(false);
          setGameLoaded(true);
          onGameLoad?.();
          break;
        case 'game-error':
          const error = new Error(event.data.error.message);
          error.stack = event.data.error.stack;
          setError(event.data.error.message);
          onError?.(error);
          setIsLoading(false);
          break;
        case 'hot-patch-available':
          console.log('Hot patch available for game:', event.data.patch);
          // In a real implementation, this could trigger a UI notification
          // or automatically apply the patch
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onError, onGameLoad]);

  const handleIframeLoad = () => {
    // Focus the iframe for keyboard events
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
    }
  };

  const focusGame = () => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
    }
  };

  return (
    <div className="game-canvas" ref={containerRef}>
      <div className="game-header">
        <h3>Game Preview</h3>
        {gameLoaded && (
          <button className="focus-button" onClick={focusGame}>
            Click to Focus Game
          </button>
        )}
      </div>

      <div className="canvas-container">
        {!gameCode && (
          <div className="no-game-placeholder">
            <div className="placeholder-content">
              <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
              <h4>No Game Generated Yet</h4>
              <p>Describe a game in the chat to see it appear here</p>
            </div>
          </div>
        )}

        {gameCode && (
          <>
            {isLoading && (
              <div className="loading-overlay">
                <div className="loading-spinner"></div>
                <p>Loading game...</p>
              </div>
            )}

            {error && (
              <div className="error-overlay">
                <div className="error-content">
                  <h4>Game Error</h4>
                  <p>{error}</p>
                  <button onClick={() => gameCode && loadGame(gameCode)}>
                    Retry
                  </button>
                </div>
              </div>
            )}

            <iframe
              ref={iframeRef}
              className={`game-iframe ${gameLoaded ? 'loaded' : ''}`}
              title="Generated Game"
              sandbox="allow-scripts allow-same-origin"
              onLoad={handleIframeLoad}
            />
          </>
        )}
      </div>

      {gameCode && gameLoaded && (
        <div className="game-info">
          <div className="game-metadata">
            <span>Generated: {new Date(gameCode.metadata.generatedAt).toLocaleTimeString()}</span>
            <span>Version: {gameCode.metadata.version}</span>
            {monitoringActive && (
              <span className="monitoring-status">🔍 Monitoring Active</span>
            )}
          </div>
          <div className="controls-hint">
            <p>Use keyboard controls to play. Common keys: WASD, Arrow Keys, Spacebar</p>
          </div>
          {monitoringActive && (
            <div className="performance-info">
              <div className="performance-metrics">
                <span>FPS: {Math.round(performanceMetrics.fps || 0)}</span>
                <span>Memory: {Math.round((performanceMetrics.memoryUsage || 0) / (1024 * 1024))}MB</span>
                <span>Latency: {Math.round(performanceMetrics.inputLatency || 0)}ms</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SageMaker Quality Insights */}
      {showSageMakerInsights && gameCode && (
        <SageMakerInsights
          gameCode={gameCode}
          gameMetrics={performanceMetrics}
          sessionId={sessionId}
          onInsightUpdate={onSageMakerInsight}
          isVisible={gameLoaded}
          className="game-canvas-insights"
        />
      )}
    </div>
  );
};