import React from 'react';
import type { GameGenerationProgress } from '../services/WebSocketClient';
import './LoadingIndicator.css';

interface LoadingIndicatorProps {
  isLoading: boolean;
  progress?: GameGenerationProgress;
  message?: string;
  showAgentStatus?: boolean;
}

export const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  isLoading,
  progress,
  message,
  showAgentStatus = true
}) => {
  if (!isLoading && !progress) {
    return null;
  }

  const getStageIcon = (stage: string) => {
    switch (stage) {
      case 'parsing':
        return '🧠';
      case 'designing':
        return '🎨';
      case 'coding':
        return '⚡';
      case 'testing':
        return '🔍';
      case 'deploying':
        return '🚀';
      default:
        return '⚙️';
    }
  };

  const getAgentIcon = (agentType: string) => {
    switch (agentType) {
      case 'prompt':
        return '🧠';
      case 'design':
        return '🎨';
      case 'code':
        return '⚡';
      case 'test':
        return '🔍';
      case 'monitor':
        return '📊';
      default:
        return '🤖';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'processing':
        return '#007bff';
      case 'completed':
        return '#28a745';
      case 'error':
        return '#dc3545';
      case 'idle':
      default:
        return '#6c757d';
    }
  };

  const formatTimeRemaining = (seconds: number) => {
    if (seconds < 60) {
      return `${Math.round(seconds)}s`;
    }
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.round(seconds % 60);
    return `${minutes}m ${remainingSeconds}s`;
  };

  return (
    <div className="loading-indicator">
      <div className="loading-content">
        {/* Main loading spinner */}
        <div className="loading-spinner">
          <div className="spinner"></div>
        </div>

        {/* Progress information */}
        {progress ? (
          <div className="progress-info">
            <div className="stage-info">
              <span className="stage-icon">{getStageIcon(progress.stage)}</span>
              <h3 className="stage-title">
                {progress.stage.charAt(0).toUpperCase() + progress.stage.slice(1)}
              </h3>
            </div>

            <div className="progress-bar-container">
              <div className="progress-bar">
                <div 
                  className="progress-fill"
                  style={{ width: `${progress.progress}%` }}
                />
              </div>
              <span className="progress-percentage">{Math.round(progress.progress)}%</span>
            </div>

            <p className="progress-message">{progress.message}</p>

            {progress.estimatedTimeRemaining && (
              <p className="time-remaining">
                Estimated time remaining: {formatTimeRemaining(progress.estimatedTimeRemaining)}
              </p>
            )}

            {/* Agent status indicators */}
            {showAgentStatus && progress.agentStatuses && progress.agentStatuses.length > 0 && (
              <div className="agent-statuses">
                <h4>Agent Status</h4>
                <div className="agent-list">
                  {progress.agentStatuses.map((agent, index) => (
                    <div key={index} className="agent-status">
                      <div className="agent-info">
                        <span className="agent-icon">{getAgentIcon(agent.agentType)}</span>
                        <span className="agent-name">
                          {agent.agentType.charAt(0).toUpperCase() + agent.agentType.slice(1)} Agent
                        </span>
                      </div>
                      <div className="agent-details">
                        <div 
                          className="status-indicator"
                          style={{ backgroundColor: getStatusColor(agent.status) }}
                        />
                        <span className="status-text">{agent.status}</span>
                        {agent.progress !== undefined && (
                          <span className="agent-progress">({agent.progress}%)</span>
                        )}
                      </div>
                      {agent.message && (
                        <p className="agent-message">{agent.message}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="simple-loading">
            <h3>Processing your request...</h3>
            {message && <p>{message}</p>}
          </div>
        )}
      </div>
    </div>
  );
};

// Simplified loading spinner for smaller components
export const SimpleSpinner: React.FC<{ size?: 'small' | 'medium' | 'large' }> = ({ 
  size = 'medium' 
}) => (
  <div className={`simple-spinner ${size}`}>
    <div className="spinner"></div>
  </div>
);

// Progress bar component
interface ProgressBarProps {
  progress: number;
  showPercentage?: boolean;
  color?: string;
  height?: number;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  progress,
  showPercentage = true,
  color = '#007bff',
  height = 8
}) => (
  <div className="progress-bar-standalone">
    <div 
      className="progress-bar"
      style={{ height: `${height}px` }}
    >
      <div 
        className="progress-fill"
        style={{ 
          width: `${Math.min(100, Math.max(0, progress))}%`,
          backgroundColor: color
        }}
      />
    </div>
    {showPercentage && (
      <span className="progress-percentage">
        {Math.round(Math.min(100, Math.max(0, progress)))}%
      </span>
    )}
  </div>
);

// Skeleton loader for content placeholders
export const SkeletonLoader: React.FC<{ 
  lines?: number;
  height?: number;
  className?: string;
}> = ({ 
  lines = 3, 
  height = 20,
  className = ''
}) => (
  <div className={`skeleton-loader ${className}`}>
    {Array.from({ length: lines }, (_, index) => (
      <div 
        key={index}
        className="skeleton-line"
        style={{ 
          height: `${height}px`,
          width: index === lines - 1 ? '70%' : '100%'
        }}
      />
    ))}
  </div>
);