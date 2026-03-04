export interface SandboxConfig {
  maxExecutionTime: number; // in milliseconds
  maxMemoryUsage: number; // in bytes
  allowedAPIs: string[];
  blockedPatterns: RegExp[];
  enableCSP: boolean;
}

export interface SandboxResult {
  success: boolean;
  error?: string;
  executionTime: number;
  memoryUsage: number;
  violations: string[];
}

export class GameSandbox {
  private config: SandboxConfig;
  private executionTimeouts = new Map<string, number>();

  constructor(config: Partial<SandboxConfig> = {}) {
    this.config = {
      maxExecutionTime: config.maxExecutionTime || 30000, // 30 seconds
      maxMemoryUsage: config.maxMemoryUsage || 50 * 1024 * 1024, // 50MB
      allowedAPIs: config.allowedAPIs || [
        'console',
        'Math',
        'Date',
        'JSON',
        'Array',
        'Object',
        'String',
        'Number',
        'Boolean',
        'RegExp',
        'Error',
        'setTimeout',
        'setInterval',
        'clearTimeout',
        'clearInterval',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
      blockedPatterns: config.blockedPatterns || [
        /eval\s*\(/gi,
        /Function\s*\(/gi,
        /new\s+Function/gi,
        /document\.write/gi,
        /innerHTML\s*=/gi,
        /outerHTML\s*=/gi,
        /document\.cookie/gi,
        /localStorage/gi,
        /sessionStorage/gi,
        /indexedDB/gi,
        /webkitStorageInfo/gi,
        /navigator\.geolocation/gi,
        /navigator\.camera/gi,
        /navigator\.microphone/gi,
        /XMLHttpRequest/gi,
        /fetch\s*\(/gi,
        /WebSocket/gi,
        /EventSource/gi,
        /import\s*\(/gi,
        /require\s*\(/gi,
        /process\./gi,
        /global\./gi,
        /window\.location/gi,
        /document\.location/gi,
        /history\./gi,
      ],
      enableCSP: config.enableCSP !== false,
    };
  }

  /**
   * Validate game code for security issues
   */
  validateCode(code: string): { valid: boolean; violations: string[] } {
    const violations: string[] = [];

    // Check for blocked patterns
    for (const pattern of this.config.blockedPatterns) {
      const matches = code.match(pattern);
      if (matches) {
        violations.push(`Blocked pattern detected: ${pattern.source} (found: ${matches[0]})`);
      }
    }

    // Check for suspicious function calls
    const suspiciousCalls = [
      'alert(',
      'confirm(',
      'prompt(',
      'open(',
      'close(',
      'print(',
      'postMessage(',
      'addEventListener(',
      'removeEventListener(',
    ];

    for (const call of suspiciousCalls) {
      if (code.includes(call)) {
        violations.push(`Potentially unsafe function call: ${call}`);
      }
    }

    // Check for DOM manipulation beyond canvas (but allow getElementById for gameCanvas)
    const domPatterns = [
      { pattern: /document\.querySelector(?!.*gameCanvas)/gi, message: 'Unsafe querySelector detected' },
      { pattern: /document\.createElement/gi, message: 'createElement not allowed' },
      { pattern: /document\.body/gi, message: 'Direct body access not allowed' },
      { pattern: /document\.head/gi, message: 'Direct head access not allowed' },
      { pattern: /\.appendChild/gi, message: 'appendChild not allowed' },
      { pattern: /\.removeChild/gi, message: 'removeChild not allowed' },
      { pattern: /\.insertBefore/gi, message: 'insertBefore not allowed' },
    ];

    for (const { pattern, message } of domPatterns) {
      if (pattern.test(code)) {
        violations.push(message);
      }
    }

    return {
      valid: violations.length === 0,
      violations,
    };
  }

  /**
   * Sanitize game code by removing or replacing unsafe patterns
   */
  sanitizeCode(code: string): string {
    let sanitized = code;

    // Remove blocked patterns
    for (const pattern of this.config.blockedPatterns) {
      sanitized = sanitized.replace(pattern, '/* BLOCKED */');
    }

    // Replace dangerous functions with safe alternatives
    const replacements: Record<string, string> = {
      'document\\.write': '/* document.write blocked */',
      '\\.innerHTML\\s*=': '.textContent =',
      '\\.outerHTML\\s*=': '.textContent =',
      'eval\\s*\\(': '/* eval blocked */ (',
      'Function\\s*\\(': '/* Function constructor blocked */ (',
      'new\\s+Function': '/* Function constructor blocked */',
    };

    for (const [dangerous, safe] of Object.entries(replacements)) {
      sanitized = sanitized.replace(new RegExp(dangerous, 'gi'), safe);
    }

    return sanitized;
  }

  /**
   * Create a sandboxed iframe for game execution
   */
  createSandboxedFrame(gameCode: string, gameId: string): HTMLIFrameElement {
    const iframe = document.createElement('iframe');
    
    // Set sandbox attributes for maximum security
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');

    // Set security attributes
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('loading', 'lazy');
    
    // Generate Content Security Policy
    const csp = this.generateCSP();
    
    // Create the sandboxed HTML content
    const sandboxedHTML = this.createSandboxedHTML(gameCode, gameId, csp);
    
    // Set the iframe content
    iframe.srcdoc = sandboxedHTML;
    
    // Set up execution timeout
    const timeout = window.setTimeout(() => {
      this.terminateExecution(gameId, 'Execution timeout exceeded');
    }, this.config.maxExecutionTime);
    
    this.executionTimeouts.set(gameId, timeout);

    // Clean up timeout when iframe is removed
    iframe.addEventListener('load', () => {
      // Set up message listener for sandbox communication
      window.addEventListener('message', (event) => {
        if (event.source === iframe.contentWindow) {
          this.handleSandboxMessage(gameId, event.data);
        }
      });
    });

    return iframe;
  }

  /**
   * Generate Content Security Policy for the sandbox
   */
  private generateCSP(): string {
    if (!this.config.enableCSP) {
      return '';
    }

    const policies = [
      "default-src 'none'",
      "script-src 'unsafe-inline' 'unsafe-eval'", // Needed for game code execution
      "style-src 'unsafe-inline'",
      "img-src data: blob:",
      "media-src data: blob:",
      "connect-src 'none'",
      "font-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ];

    return policies.join('; ');
  }

  /**
   * Create sandboxed HTML content
   */
  private createSandboxedHTML(gameCode: string, gameId: string, csp: string): string {
    const sanitizedCode = this.sanitizeCode(gameCode);
    
    return `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    ${csp ? `<meta http-equiv="Content-Security-Policy" content="${csp}">` : ''}
    <title>Game Sandbox</title>
    <style>
        body {
            margin: 0;
            padding: 0;
            overflow: hidden;
            background: #000;
            font-family: Arial, sans-serif;
        }
        canvas {
            display: block;
            margin: 0 auto;
            border: 1px solid #333;
        }
        .error {
            color: #ff6b6b;
            padding: 20px;
            text-align: center;
        }
    </style>
</head>
<body>
    <canvas id="gameCanvas" width="800" height="600"></canvas>
    
    <script>
        // Sandbox monitoring and security
        const GAME_ID = '${gameId}';
        const startTime = performance.now();
        let memoryCheckInterval;
        
        // Override dangerous globals
        window.eval = function() { throw new Error('eval is not allowed in sandbox'); };
        window.Function = function() { throw new Error('Function constructor is not allowed in sandbox'); };
        
        // Memory monitoring
        function checkMemoryUsage() {
            if (performance.memory) {
                const memoryUsage = performance.memory.usedJSHeapSize;
                if (memoryUsage > ${this.config.maxMemoryUsage}) {
                    throw new Error('Memory usage limit exceeded');
                }
            }
        }
        
        // Error handling
        window.onerror = function(message, source, lineno, colno, error) {
            parent.postMessage({
                type: 'error',
                gameId: GAME_ID,
                error: {
                    message: message,
                    source: source,
                    line: lineno,
                    column: colno,
                    stack: error ? error.stack : null
                }
            }, '*');
            return true;
        };
        
        window.addEventListener('unhandledrejection', function(event) {
            parent.postMessage({
                type: 'error',
                gameId: GAME_ID,
                error: {
                    message: 'Unhandled promise rejection: ' + event.reason,
                    source: 'promise',
                    line: 0,
                    column: 0,
                    stack: null
                }
            }, '*');
        });
        
        // Start memory monitoring
        memoryCheckInterval = setInterval(checkMemoryUsage, 1000);
        
        // Notify parent that sandbox is ready
        parent.postMessage({
            type: 'ready',
            gameId: GAME_ID
        }, '*');
        
        try {
            // Execute the game code
            ${sanitizedCode}
            
            // Notify successful execution
            parent.postMessage({
                type: 'success',
                gameId: GAME_ID,
                executionTime: performance.now() - startTime
            }, '*');
        } catch (error) {
            parent.postMessage({
                type: 'error',
                gameId: GAME_ID,
                error: {
                    message: error.message,
                    source: 'game_code',
                    line: 0,
                    column: 0,
                    stack: error.stack
                }
            }, '*');
        }
    </script>
</body>
</html>`;
  }

  /**
   * Handle messages from sandboxed iframe
   */
  private handleSandboxMessage(gameId: string, data: any): void {
    switch (data.type) {
      case 'ready':
        console.log(`Sandbox ${gameId} is ready`);
        break;
        
      case 'success':
        console.log(`Game ${gameId} executed successfully in ${data.executionTime}ms`);
        this.cleanupExecution(gameId);
        break;
        
      case 'error':
        console.error(`Sandbox error in game ${gameId}:`, data.error);
        this.terminateExecution(gameId, data.error.message);
        break;
        
      default:
        console.warn(`Unknown message type from sandbox ${gameId}:`, data.type);
    }
  }

  /**
   * Terminate game execution
   */
  private terminateExecution(gameId: string, reason: string): void {
    console.warn(`Terminating execution for game ${gameId}: ${reason}`);
    
    // Find and remove the iframe
    const iframe = document.querySelector(`iframe[data-game-id="${gameId}"]`) as HTMLIFrameElement;
    if (iframe) {
      iframe.remove();
    }
    
    this.cleanupExecution(gameId);
  }

  /**
   * Clean up execution resources
   */
  private cleanupExecution(gameId: string): void {
    const timeout = this.executionTimeouts.get(gameId);
    if (timeout) {
      window.clearTimeout(timeout);
      this.executionTimeouts.delete(gameId);
    }
  }

  /**
   * Get sandbox statistics
   */
  getStats(): {
    activeExecutions: number;
    totalValidations: number;
    blockedAttempts: number;
  } {
    return {
      activeExecutions: this.executionTimeouts.size,
      totalValidations: 0, // Would need to track this
      blockedAttempts: 0, // Would need to track this
    };
  }
}

// Global sandbox instance
export const gameSandbox = new GameSandbox();