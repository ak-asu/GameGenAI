import React, { useState, useCallback, useEffect } from 'react';
import type { GameMetrics, UserInteraction } from '../types';
import './AmazonQAssistant.css';

interface AmazonQContext {
  gameCode?: string;
  gameMetrics?: GameMetrics;
  gameType?: string;
  currentErrors?: string[];
  userHistory?: UserInteraction[];
  sessionId: string;
}

interface AmazonQSuggestion {
  text: string;
  category: string;
  confidence: number;
}

interface AmazonQResponse {
  answer: string;
  conversationId: string | null;
  messageId: string | null;
  suggestions: string[];
  categories: Array<{
    category: string;
    relevance: number;
    matchedKeywords: string[];
  }>;
  confidence: number;
  sources: any[];
  fallback?: boolean;
}

interface AmazonQAssistantProps {
  gameContext: AmazonQContext;
  onSuggestion?: (suggestions: AmazonQSuggestion[]) => void;
  onInsightGenerated?: (insight: string) => void;
  isVisible?: boolean;
  className?: string;
}

export const AmazonQAssistant: React.FC<AmazonQAssistantProps> = ({
  gameContext,
  onSuggestion,
  onInsightGenerated,
  isVisible = true,
  className = ''
}) => {
  const [qResponse, setQResponse] = useState<string>('');
  const [suggestions, setSuggestions] = useState<AmazonQSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [lastMessageId, setLastMessageId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [customQuestion, setCustomQuestion] = useState('');

  // Quick action buttons with contextual questions
  const quickActions = [
    {
      label: 'Optimize Performance',
      question: "How can I improve this game's performance and achieve consistent 60 FPS?",
      icon: '⚡',
      category: 'performance'
    },
    {
      label: 'Enhance Gameplay',
      question: "What game mechanics would make this more engaging and fun to play?",
      icon: '🎮',
      category: 'gameplay'
    },
    {
      label: 'Debug Issues',
      question: "Are there any bugs or potential issues in this game code?",
      icon: '🐛',
      category: 'debugging'
    },
    {
      label: 'Improve Visuals',
      question: "How can I enhance the visual appeal and user interface of this game?",
      icon: '🎨',
      category: 'visual'
    },
    {
      label: 'Add Features',
      question: "What additional features would complement this game's current mechanics?",
      icon: '✨',
      category: 'features'
    }
  ];

  const askAmazonQ = useCallback(async (question: string) => {
    if (!question.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/amazon-q/query`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          question: question.trim(),
          context: gameContext,
          conversationId,
          parentMessageId: lastMessageId
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      
      if (!result.success) {
        throw new Error(result.error || 'Amazon Q request failed');
      }

      const data: AmazonQResponse = result.data;
      
      // Update state with response
      setQResponse(data.answer);
      setConversationId(data.conversationId);
      setLastMessageId(data.messageId);
      
      // Process suggestions
      const processedSuggestions: AmazonQSuggestion[] = data.suggestions.map((suggestion, index) => ({
        text: suggestion,
        category: data.categories[0]?.category || 'general',
        confidence: Math.max(0.5, data.confidence - (index * 0.1))
      }));
      
      setSuggestions(processedSuggestions);
      
      // Notify parent components
      if (onSuggestion && processedSuggestions.length > 0) {
        onSuggestion(processedSuggestions);
      }
      
      if (onInsightGenerated) {
        onInsightGenerated(data.answer);
      }

      // Auto-expand if we got a good response
      if (data.confidence > 0.7 && !isExpanded) {
        setIsExpanded(true);
      }

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to get Amazon Q response';
      setError(errorMessage);
      console.error('Amazon Q Error:', err);
      
      // Provide fallback suggestions
      const fallbackSuggestions: AmazonQSuggestion[] = [
        { text: "Check browser console for JavaScript errors", category: 'debugging', confidence: 0.8 },
        { text: "Test game performance across different devices", category: 'performance', confidence: 0.7 },
        { text: "Ensure all game assets load properly", category: 'general', confidence: 0.6 }
      ];
      setSuggestions(fallbackSuggestions);
      
    } finally {
      setLoading(false);
    }
  }, [gameContext, conversationId, lastMessageId, onSuggestion, onInsightGenerated, isExpanded]);

  const handleQuickAction = useCallback((action: typeof quickActions[0]) => {
    askAmazonQ(action.question);
  }, [askAmazonQ]);

  const handleCustomQuestion = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    if (customQuestion.trim()) {
      askAmazonQ(customQuestion);
      setCustomQuestion('');
    }
  }, [customQuestion, askAmazonQ]);

  const applySuggestion = useCallback((suggestion: AmazonQSuggestion) => {
    // Create a more detailed question based on the suggestion
    const detailedQuestion = `Can you provide specific implementation details for: "${suggestion.text}"? Include code examples if applicable.`;
    askAmazonQ(detailedQuestion);
  }, [askAmazonQ]);

  // Auto-ask contextual question when game context changes significantly
  useEffect(() => {
    if (gameContext.currentErrors && gameContext.currentErrors.length > 0) {
      const errorQuestion = `I'm encountering these errors in my game: ${gameContext.currentErrors.join(', ')}. How can I fix them?`;
      askAmazonQ(errorQuestion);
    }
  }, [gameContext.currentErrors, askAmazonQ]);

  if (!isVisible) {
    return null;
  }

  return (
    <div className={`amazon-q-assistant ${className} ${isExpanded ? 'expanded' : 'collapsed'}`}>
      <div className="q-header" onClick={() => setIsExpanded(!isExpanded)}>
        <div className="q-title">
          <span className="q-icon">🤖</span>
          <h3>Amazon Q Assistant</h3>
          {loading && <div className="loading-spinner" />}
        </div>
        <button className="expand-toggle" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
          {isExpanded ? '▼' : '▲'}
        </button>
      </div>

      {isExpanded && (
        <div className="q-content">
          {/* Quick Actions */}
          <div className="quick-actions">
            <h4>Quick Help</h4>
            <div className="action-buttons">
              {quickActions.map((action, index) => (
                <button
                  key={index}
                  className={`action-button ${action.category}`}
                  onClick={() => handleQuickAction(action)}
                  disabled={loading}
                  title={action.question}
                >
                  <span className="action-icon">{action.icon}</span>
                  <span className="action-label">{action.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Question Input */}
          <div className="custom-question">
            <form onSubmit={handleCustomQuestion}>
              <div className="input-group">
                <input
                  type="text"
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                  placeholder="Ask Amazon Q about your game..."
                  className="question-input"
                  disabled={loading}
                />
                <button
                  type="submit"
                  className="ask-button"
                  disabled={loading || !customQuestion.trim()}
                >
                  Ask
                </button>
              </div>
            </form>
          </div>

          {/* Loading State */}
          {loading && (
            <div className="loading-state">
              <div className="loading-animation">
                <div className="dot"></div>
                <div className="dot"></div>
                <div className="dot"></div>
              </div>
              <p>Amazon Q is analyzing your game...</p>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="error-state">
              <div className="error-icon">⚠️</div>
              <p>Unable to connect to Amazon Q: {error}</p>
              <button 
                className="retry-button"
                onClick={() => setError(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Response Display */}
          {qResponse && !loading && (
            <div className="q-response">
              <h4>💡 Amazon Q Insight</h4>
              <div className="response-content">
                <p>{qResponse}</p>
              </div>
            </div>
          )}

          {/* Suggestions */}
          {suggestions.length > 0 && !loading && (
            <div className="suggestions">
              <h4>🎯 Actionable Suggestions</h4>
              <div className="suggestion-list">
                {suggestions.map((suggestion, index) => (
                  <div
                    key={index}
                    className={`suggestion-item ${suggestion.category}`}
                    onClick={() => applySuggestion(suggestion)}
                  >
                    <div className="suggestion-content">
                      <span className="suggestion-text">{suggestion.text}</span>
                      <div className="suggestion-meta">
                        <span className="category-tag">{suggestion.category}</span>
                        <div 
                          className="confidence-bar"
                          style={{ width: `${suggestion.confidence * 100}%` }}
                        />
                      </div>
                    </div>
                    <button className="apply-button" title="Get more details">
                      →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Context Info */}
          <div className="context-info">
            <details>
              <summary>Current Game Context</summary>
              <div className="context-details">
                {gameContext.gameType && (
                  <div className="context-item">
                    <strong>Game Type:</strong> {gameContext.gameType}
                  </div>
                )}
                {gameContext.gameMetrics && (
                  <div className="context-item">
                    <strong>Performance:</strong> 
                    {gameContext.gameMetrics.fps && ` ${gameContext.gameMetrics.fps} FPS`}
                    {gameContext.gameMetrics.memoryUsage && ` | ${gameContext.gameMetrics.memoryUsage}MB`}
                  </div>
                )}
                {gameContext.currentErrors && gameContext.currentErrors.length > 0 && (
                  <div className="context-item">
                    <strong>Current Issues:</strong> {gameContext.currentErrors.length} error(s)
                  </div>
                )}
                <div className="context-item">
                  <strong>Session:</strong> {gameContext.sessionId.substring(0, 8)}...
                </div>
              </div>
            </details>
          </div>
        </div>
      )}
    </div>
  );
};

export default AmazonQAssistant;