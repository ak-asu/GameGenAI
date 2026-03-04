import type { 
  UserErrorMessage,
  UserErrorAction,
  GameError,
  ErrorRecoveryStatus,
  ErrorType,
  ErrorSeverity
} from '../../types/error-models';

/**
 * User-friendly error notification system
 */
export class UserErrorNotification {
  private activeNotifications = new Map<string, UserErrorMessage>();
  private notificationCallbacks: Array<(notification: UserErrorMessage) => void> = [];
  private dismissCallbacks: Array<(notificationId: string) => void> = [];

  /**
   * Create user-friendly error message from technical error
   */
  static createErrorMessage(error: GameError): UserErrorMessage {
    const userMessage = this.translateTechnicalError(error);
    
    return {
      id: `error_${error.id}`,
      type: this.getMessageType(error.severity),
      title: this.getErrorTitle(error.type),
      message: userMessage,
      details: this.getErrorDetails(error),
      actions: this.getErrorActions(error),
      dismissible: error.severity !== 'critical',
      autoHide: error.severity === 'low',
      duration: error.severity === 'low' ? 5000 : undefined
    };
  }

  /**
   * Create recovery status message
   */
  static createRecoveryMessage(status: ErrorRecoveryStatus): UserErrorMessage {
    switch (status.status) {
      case 'pending':
        return {
          id: `recovery_${status.pipelineId}`,
          type: 'info',
          title: 'Preparing Error Fix',
          message: `Analyzing ${status.totalErrors} error(s)...`,
          dismissible: false,
          autoHide: false
        };

      case 'in_progress':
        return {
          id: `recovery_${status.pipelineId}`,
          type: 'info',
          title: 'Fixing Game Errors',
          message: this.getRecoveryProgressMessage(status),
          details: `Step: ${this.humanizeStep(status.currentStep)} • ${Math.round(status.progress)}% complete`,
          dismissible: false,
          autoHide: false
        };

      case 'completed':
        return {
          id: `recovery_${status.pipelineId}`,
          type: 'success',
          title: 'Game Fixed!',
          message: `Successfully fixed ${status.errorsFixed} error(s). Your game is ready to play!`,
          dismissible: true,
          autoHide: true,
          duration: 5000
        };

      case 'failed':
        return {
          id: `recovery_${status.pipelineId}`,
          type: 'error',
          title: 'Unable to Fix All Errors',
          message: `Fixed ${status.errorsFixed} of ${status.totalErrors} errors. Some issues require manual attention.`,
          actions: [
            { id: 'retry', label: 'Try Again', action: 'retry', primary: true, destructive: false },
            { id: 'simplify', label: 'Use Simple Version', action: 'fallback', primary: false, destructive: false },
            { id: 'report', label: 'Report Problem', action: 'report', primary: false, destructive: false }
          ],
          dismissible: true,
          autoHide: false
        };

      case 'cancelled':
        return {
          id: `recovery_${status.pipelineId}`,
          type: 'warning',
          title: 'Error Fix Cancelled',
          message: 'The error recovery process was cancelled. Your game may still have issues.',
          actions: [
            { id: 'restart', label: 'Try Again', action: 'restart', primary: true, destructive: false }
          ],
          dismissible: true,
          autoHide: false
        };

      default:
        return {
          id: `recovery_${status.pipelineId}`,
          type: 'info',
          title: 'Error Recovery',
          message: 'Processing game errors...',
          dismissible: false,
          autoHide: false
        };
    }
  }

  /**
   * Show notification to user
   */
  showNotification(notification: UserErrorMessage): void {
    console.log(`Showing notification: ${notification.title}`);
    
    this.activeNotifications.set(notification.id, notification);
    
    // Notify subscribers
    this.notificationCallbacks.forEach(callback => {
      try {
        callback(notification);
      } catch (error) {
        console.error('Notification callback failed:', error);
      }
    });
    
    // Auto-hide if configured
    if (notification.autoHide && notification.duration) {
      setTimeout(() => {
        this.dismissNotification(notification.id);
      }, notification.duration);
    }
  }

  /**
   * Dismiss notification
   */
  dismissNotification(notificationId: string): void {
    if (this.activeNotifications.has(notificationId)) {
      this.activeNotifications.delete(notificationId);
      
      // Notify dismiss subscribers
      this.dismissCallbacks.forEach(callback => {
        try {
          callback(notificationId);
        } catch (error) {
          console.error('Dismiss callback failed:', error);
        }
      });
    }
  }

  /**
   * Get all active notifications
   */
  getActiveNotifications(): UserErrorMessage[] {
    return Array.from(this.activeNotifications.values());
  }

  /**
   * Subscribe to notification events
   */
  onNotification(callback: (notification: UserErrorMessage) => void): void {
    this.notificationCallbacks.push(callback);
  }

  /**
   * Subscribe to dismiss events
   */
  onDismiss(callback: (notificationId: string) => void): void {
    this.dismissCallbacks.push(callback);
  }

  /**
   * Clear all notifications
   */
  clearAll(): void {
    const notificationIds = Array.from(this.activeNotifications.keys());
    this.activeNotifications.clear();
    
    notificationIds.forEach(id => {
      this.dismissCallbacks.forEach(callback => {
        try {
          callback(id);
        } catch (error) {
          console.error('Dismiss callback failed:', error);
        }
      });
    });
  }

  /**
   * Translate technical error to user-friendly message
   */
  private static translateTechnicalError(error: GameError): string {
    const errorPatterns = [
      // Syntax errors
      {
        pattern: /SyntaxError|Unexpected token/i,
        message: "There's a problem with the game code structure. Don't worry, I'm fixing it!"
      },
      {
        pattern: /Missing \} after|Missing \) after/i,
        message: "Found some missing punctuation in the code. Fixing it now..."
      },
      
      // Runtime errors
      {
        pattern: /Cannot read property|Cannot read properties of null|Cannot read properties of undefined/i,
        message: "The game tried to use something that doesn't exist. I'm adding safety checks..."
      },
      {
        pattern: /is not a function/i,
        message: "The game is trying to use a feature that's not available. Finding an alternative..."
      },
      {
        pattern: /canvas|getContext/i,
        message: "There's an issue with the game display. Setting up a working canvas..."
      },
      
      // Logic errors
      {
        pattern: /Game loop|Animation frame/i,
        message: "The game's main loop isn't working properly. Restarting it..."
      },
      {
        pattern: /Collision detection|Physics/i,
        message: "The game physics need adjustment. Simplifying the collision system..."
      },
      {
        pattern: /Input|Key event/i,
        message: "The controls aren't responding correctly. Fixing the input handling..."
      },
      
      // Performance errors
      {
        pattern: /Frame rate|fps|Animation stuttering/i,
        message: "The game is running slowly. Optimizing performance..."
      },
      {
        pattern: /Memory|Heap size|Out of memory/i,
        message: "The game is using too much memory. Reducing resource usage..."
      },
      {
        pattern: /Input latency|Response time/i,
        message: "The controls feel sluggish. Improving responsiveness..."
      }
    ];

    // Find matching pattern
    for (const { pattern, message } of errorPatterns) {
      if (pattern.test(error.message) || (error.stack && pattern.test(error.stack))) {
        return message;
      }
    }

    // Default messages by error type
    switch (error.type) {
      case 'syntax':
        return "Found a code formatting issue. Fixing it automatically...";
      case 'runtime':
        return "The game encountered an unexpected problem. Working on a solution...";
      case 'logic':
        return "The game logic needs adjustment. Simplifying the approach...";
      case 'performance':
        return "The game performance needs optimization. Making improvements...";
      default:
        return "Detected a game issue. Working on fixing it...";
    }
  }

  /**
   * Get message type based on error severity
   */
  private static getMessageType(severity: ErrorSeverity): 'info' | 'warning' | 'error' | 'success' {
    switch (severity) {
      case 'low':
        return 'info';
      case 'medium':
        return 'warning';
      case 'high':
      case 'critical':
        return 'error';
      default:
        return 'info';
    }
  }

  /**
   * Get user-friendly error title
   */
  private static getErrorTitle(errorType: ErrorType): string {
    switch (errorType) {
      case 'syntax':
        return 'Code Structure Issue';
      case 'runtime':
        return 'Game Runtime Problem';
      case 'logic':
        return 'Game Logic Issue';
      case 'performance':
        return 'Performance Problem';
      default:
        return 'Game Issue Detected';
    }
  }

  /**
   * Get detailed error information for advanced users
   */
  private static getErrorDetails(error: GameError): string {
    const details = [];
    
    if (error.classification) {
      details.push(`Type: ${error.classification.category}`);
    }
    
    if (error.file) {
      details.push(`File: ${error.file}`);
    }
    
    if (error.line) {
      details.push(`Line: ${error.line}`);
    }
    
    if (error.timestamp) {
      details.push(`Time: ${error.timestamp.toLocaleTimeString()}`);
    }
    
    return details.join(' • ');
  }

  /**
   * Get available actions for error
   */
  private static getErrorActions(error: GameError): UserErrorAction[] {
    const actions: UserErrorAction[] = [];
    
    // Always allow dismissing non-critical errors
    if (error.severity !== 'critical') {
      actions.push({
        id: 'dismiss',
        label: 'Dismiss',
        action: 'dismiss',
        primary: false,
        destructive: false
      });
    }
    
    // Add retry action for retryable errors
    if (error.type === 'runtime' || error.type === 'logic') {
      actions.push({
        id: 'retry',
        label: 'Try Again',
        action: 'retry',
        primary: true,
        destructive: false
      });
    }
    
    // Add simplify action for complex errors
    if (error.severity === 'high' || error.severity === 'critical') {
      actions.push({
        id: 'simplify',
        label: 'Use Simple Version',
        action: 'fallback',
        primary: error.type === 'performance',
        destructive: false
      });
    }
    
    // Add report action for persistent errors
    actions.push({
      id: 'report',
      label: 'Report Issue',
      action: 'report',
      primary: false,
      destructive: false
    });
    
    return actions;
  }

  /**
   * Get recovery progress message
   */
  private static getRecoveryProgressMessage(status: ErrorRecoveryStatus): string {
    if (status.errorsFixed === 0) {
      return `Analyzing ${status.totalErrors} error(s)...`;
    } else if (status.errorsFixed < status.totalErrors) {
      return `Fixed ${status.errorsFixed} of ${status.totalErrors} errors...`;
    } else {
      return 'Finalizing fixes...';
    }
  }

  /**
   * Convert technical step names to user-friendly descriptions
   */
  private static humanizeStep(step: string): string {
    const stepMap: Record<string, string> = {
      'idle': 'Ready',
      'classification': 'Analyzing errors',
      'retry': 'Attempting fixes',
      'fallback': 'Applying alternatives',
      'validation': 'Testing fixes',
      'rollback': 'Restoring backup',
      'completed': 'Complete',
      'failed': 'Failed',
      'cancelled': 'Cancelled'
    };
    
    return stepMap[step] || step;
  }
}