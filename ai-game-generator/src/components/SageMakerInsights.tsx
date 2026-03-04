import React, { useState, useEffect, useCallback } from 'react';
import { SageMakerService } from '../services/SageMakerService';
import type { GameCode, GameMetrics } from '../types';
import './SageMakerInsights.css';

interface SageMakerInsightsProps {
  gameCode?: GameCode;
  gameMetrics?: GameMetrics;
  sessionId?: string;
  onInsightUpdate?: (insights: QualityInsights) => void;
  isVisible?: boolean;
  className?: string;
}

interface QualityInsights {
  qualityScore: number;
  recommendations: string[];
  performanceMetrics: {
    predictedFPS: number;
    memoryUsage: number;
    loadTime: number;
  };
  bugPredictions: Array<{
    type: 'syntax' | 'runtime' | 'logic' | 'performance' | 'security';
    confidence: number;
    location: string;
    suggestion: string;
  }>;
  engagementScore?: number;
  retentionProbability?: number;
  suggestedImprovements?: string[];
}

export const SageMakerInsights: React.FC<SageMakerInsightsProps> = ({
  gameCode,
  sessionId,
  onInsightUpdate,
  isVisible = true,
  className = ''
}) => {
  const [insights, setInsights] = useState<QualityInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sagemakerService] = useState(() => new SageMakerService());
  const [isExpanded, setIsExpanded] = useState(false);
  const [lastAnalyzedCode, setLastAnalyzedCode] = useState<string>('');

  const analyzeGame = useCallback(async () => {
    if (!gameCode?.javascript || gameCode.javascript === lastAnalyzedCode) {
      return; // Skip if no code or same code as last analysis
    }

    setLoading(true);
    setError(null);

    try {
      // Assess game quality
      const qualityAssessment = await sagemakerService.assessGameQuality(
        gameCode.javascript,
        {
          complexity: 'medium',
          sessionId: sessionId || 'unknown',
          codeLength: gameCode.javascript.length,
          timestamp: new Date().toISOString()
        }
      );

      // Predict user engagement
      const gameFeatures = {
        gameType: extractGameType(gameCode.javascript),
        complexity: 'medium' as const,
        interactivity: calculateInteractivity(gameCode.javascript),
        visualElements: countVisualElements(gameCode.javascript),
        audioElements: countAudioElements(gameCode.javascript),
        mechanics: extractMechanics(gameCode.javascript)
      };

      const userHistory = {
        previousGames: 0,
        averagePlayTime: 0,
        preferredGenres: [],
        skillLevel: 'beginner' as const
      };

      const engagementPrediction = await sagemakerService.predictUserEngagement(
        gameFeatures,
        userHistory
      );

      const combinedInsights: QualityInsights = {
        ...qualityAssessment,
        engagementScore: engagementPrediction.engagementScore,
        retentionProbability: engagementPrediction.retentionProbability,
        suggestedImprovements: engagementPrediction.suggestedImprovements
      };

      setInsights(combinedInsights);
      setLastAnalyzedCode(gameCode.javascript);
      onInsightUpdate?.(combinedInsights);

      // Auto-expand if there are important issues
      if (qualityAssessment.qualityScore < 0.6 || qualityAssessment.bugPredictions.length > 0) {
        setIsExpanded(true);
      }

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to analyze game';
      setError(errorMessage);
      console.error('SageMaker analysis error:', err);
    } finally {
      setLoading(false);
    }
  }, [gameCode, sessionId, sagemakerService, onInsightUpdate, lastAnalyzedCode]);

  // Auto-analyze when game code changes
  useEffect(() => {
    if (gameCode?.javascript && isVisible) {
      const debounceTimer = setTimeout(analyzeGame, 2000); // Debounce analysis
      return () => clearTimeout(debounceTimer);
    }
  }, [gameCode?.javascript, isVisible, analyzeGame]);

  const getQualityColor = (score: number): string => {
    if (score >= 0.8) return '#4CAF50'; // Green
    if (score >= 0.6) return '#FF9800'; // Orange
    return '#F44336'; // Red
  };

  const getBugSeverityColor = (type: string): string => {
    switch (type) {
      case 'syntax': return '#F44336';
      case 'runtime': return '#FF5722';
      case 'logic': return '#FF9800';
      case 'performance': return '#2196F3';
      default: return '#757575';
    }
  };

  if (!isVisible) {
    return null;
  }

  return (
    <div className={`sagemaker-insights ${className} ${isExpanded ? 'expanded' : 'collapsed'}`}>
      <div className="insights-header" onClick={() => setIsExpanded(!isExpanded)}>
        <div className="insights-title">
          <span className="insights-icon">🧠</span>
          <h3>AI Quality Insights</h3>
          {loading && <div className="loading-spinner" />}
        </div>
        <button className="expand-toggle" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
          {isExpanded ? '▼' : '▲'}
        </button>
      </div>

      {isExpanded && (
        <div className="insights-content">
          {loading && (
            <div className="loading-state">
              <div className="loading-animation">
                <div className="dot"></div>
                <div className="dot"></div>
                <div className="dot"></div>
              </div>
              <p>Analyzing game with SageMaker AI...</p>
            </div>
          )}

          {error && (
            <div className="error-state">
              <div className="error-icon">⚠️</div>
              <p>Analysis failed: {error}</p>
              <button className="retry-button" onClick={analyzeGame}>
                Retry Analysis
              </button>
            </div>
          )}

          {insights && !loading && (
            <div className="insights-results">
              {/* Quality Score */}
              <div className="quality-score-section">
                <h4>Overall Quality Score</h4>
                <div className="score-display">
                  <div 
                    className="score-circle"
                    style={{ borderColor: getQualityColor(insights.qualityScore) }}
                  >
                    <span className="score-value">
                      {Math.round(insights.qualityScore * 100)}%
                    </span>
                  </div>
                  <div className="score-details">
                    <div className="score-breakdown">
                      <div className="metric">
                        <span>Predicted FPS:</span>
                        <span>{Math.round(insights.performanceMetrics.predictedFPS)}</span>
                      </div>
                      <div className="metric">
                        <span>Memory Usage:</span>
                        <span>{Math.round(insights.performanceMetrics.memoryUsage)}MB</span>
                      </div>
                      <div className="metric">
                        <span>Load Time:</span>
                        <span>{insights.performanceMetrics.loadTime.toFixed(1)}s</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Engagement Metrics */}
              {insights.engagementScore !== undefined && (
                <div className="engagement-section">
                  <h4>Engagement Prediction</h4>
                  <div className="engagement-metrics">
                    <div className="engagement-score">
                      <span>Engagement Score:</span>
                      <div className="score-bar">
                        <div 
                          className="score-fill"
                          style={{ width: `${insights.engagementScore * 100}%` }}
                        />
                        <span className="score-text">
                          {Math.round(insights.engagementScore * 100)}%
                        </span>
                      </div>
                    </div>
                    {insights.retentionProbability !== undefined && (
                      <div className="retention-score">
                        <span>Retention Probability:</span>
                        <div className="score-bar">
                          <div 
                            className="score-fill"
                            style={{ width: `${insights.retentionProbability * 100}%` }}
                          />
                          <span className="score-text">
                            {Math.round(insights.retentionProbability * 100)}%
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Bug Predictions */}
              {insights.bugPredictions.length > 0 && (
                <div className="bug-predictions-section">
                  <h4>Potential Issues ({insights.bugPredictions.length})</h4>
                  <div className="bug-list">
                    {insights.bugPredictions.map((bug, index) => (
                      <div key={index} className="bug-item">
                        <div className="bug-header">
                          <span 
                            className="bug-type"
                            style={{ backgroundColor: getBugSeverityColor(bug.type) }}
                          >
                            {bug.type}
                          </span>
                          <span className="bug-confidence">
                            {Math.round(bug.confidence * 100)}% confidence
                          </span>
                        </div>
                        <div className="bug-location">{bug.location}</div>
                        <div className="bug-suggestion">{bug.suggestion}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommendations */}
              {insights.recommendations.length > 0 && (
                <div className="recommendations-section">
                  <h4>Quality Recommendations</h4>
                  <ul className="recommendations-list">
                    {insights.recommendations.map((rec, index) => (
                      <li key={index} className="recommendation-item">
                        <span className="rec-icon">💡</span>
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Engagement Improvements */}
              {insights.suggestedImprovements && insights.suggestedImprovements.length > 0 && (
                <div className="improvements-section">
                  <h4>Engagement Improvements</h4>
                  <ul className="improvements-list">
                    {insights.suggestedImprovements.map((improvement, index) => (
                      <li key={index} className="improvement-item">
                        <span className="imp-icon">🎯</span>
                        {improvement}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Manual Analysis Button */}
              <div className="manual-analysis">
                <button 
                  className="analyze-button"
                  onClick={analyzeGame}
                  disabled={loading}
                >
                  Re-analyze Game
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// Helper functions for code analysis
function extractGameType(code: string): string {
  const lowerCode = code.toLowerCase();
  if (lowerCode.includes('platformer') || lowerCode.includes('jump')) return 'platformer';
  if (lowerCode.includes('shooter') || lowerCode.includes('bullet')) return 'shooter';
  if (lowerCode.includes('puzzle')) return 'puzzle';
  if (lowerCode.includes('racing') || lowerCode.includes('car')) return 'racing';
  if (lowerCode.includes('rpg') || lowerCode.includes('character')) return 'rpg';
  return 'arcade';
}

function calculateInteractivity(code: string): number {
  let score = 0;
  if (code.includes('addEventListener')) score += 2;
  if (code.includes('keydown') || code.includes('keyup')) score += 2;
  if (code.includes('click') || code.includes('mouse')) score += 1;
  if (code.includes('collision')) score += 2;
  if (code.includes('score')) score += 1;
  return Math.min(score, 10);
}

function countVisualElements(code: string): number {
  let count = 0;
  if (code.includes('canvas')) count++;
  if (code.includes('drawRect') || code.includes('fillRect')) count++;
  if (code.includes('drawImage') || code.includes('sprite')) count++;
  if (code.includes('animation') || code.includes('animate')) count++;
  if (code.includes('particle') || code.includes('effect')) count++;
  return count;
}

function countAudioElements(code: string): number {
  let count = 0;
  if (code.includes('Audio') || code.includes('sound')) count++;
  if (code.includes('play()')) count++;
  if (code.includes('music') || code.includes('bgm')) count++;
  return count;
}

function extractMechanics(code: string): string[] {
  const mechanics: string[] = [];
  const lowerCode = code.toLowerCase();
  
  if (lowerCode.includes('jump')) mechanics.push('jumping');
  if (lowerCode.includes('shoot') || lowerCode.includes('bullet')) mechanics.push('shooting');
  if (lowerCode.includes('collision')) mechanics.push('collision-detection');
  if (lowerCode.includes('score')) mechanics.push('scoring');
  if (lowerCode.includes('level')) mechanics.push('level-progression');
  if (lowerCode.includes('enemy') || lowerCode.includes('ai')) mechanics.push('ai-behavior');
  if (lowerCode.includes('physics')) mechanics.push('physics');
  if (lowerCode.includes('inventory')) mechanics.push('inventory');
  
  return mechanics;
}

export default SageMakerInsights;