import React, { useState, useEffect, useCallback } from 'react';
import './ReasoningTransparency.css';

interface ReasoningStep {
  step: number;
  question: string;
  reasoning: string;
  conclusion: string;
  confidence: number;
  timestamp: Date;
}

interface DecisionTrace {
  traceId: string;
  timestamp: Date;
  operation: string;
  input: any;
  output: any;
  reasoning: string;
  confidence: number;
  agentId: string;
}

interface ReasoningChain {
  chainId: string;
  operation: string;
  steps: ReasoningStep[];
  finalAnswer: string;
  overallConfidence: number;
  reasoningPath: string;
  processingTime: number;
  timestamp: Date;
}

interface ReasoningTransparencyProps {
  sessionId?: string;
  gameId?: string;
  onReasoningUpdate?: (reasoning: ReasoningChain) => void;
  isVisible?: boolean;
  className?: string;
}

export const ReasoningTransparency: React.FC<ReasoningTransparencyProps> = ({
  sessionId,
  gameId,
  onReasoningUpdate,
  isVisible = true,
  className = ''
}) => {
  const [reasoningChains, setReasoningChains] = useState<ReasoningChain[]>([]);
  const [selectedChain, setSelectedChain] = useState<ReasoningChain | null>(null);
  const [decisionTraces, setDecisionTraces] = useState<DecisionTrace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'chains' | 'traces' | 'live'>('chains');

  // Load reasoning data
  const loadReasoningData = useCallback(async () => {
    if (!sessionId) return;

    setLoading(true);
    setError(null);

    try {
      // Load reasoning chains
      const chainsResponse = await fetch('/api/reasoning/chains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'get-reasoning-chains',
          payload: { sessionId, gameId, limit: 10 }
        })
      });

      if (chainsResponse.ok) {
        const chainsData = await chainsResponse.json();
        if (chainsData.success) {
          setReasoningChains(chainsData.data.chains || []);
        }
      }

      // Load decision traces
      const tracesResponse = await fetch('/api/reasoning/traces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'get-decision-traces',
          payload: { sessionId, gameId, limit: 20 }
        })
      });

      if (tracesResponse.ok) {
        const tracesData = await tracesResponse.json();
        if (tracesData.success) {
          setDecisionTraces(tracesData.data.traces || []);
        }
      }

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load reasoning data';
      setError(errorMessage);
      console.error('Reasoning data loading error:', err);
    } finally {
      setLoading(false);
    }
  }, [sessionId, gameId]);

  // Test chain-of-thought reasoning
  const testChainOfThought = useCallback(async () => {
    if (!sessionId) return;

    setLoading(true);
    try {
      const response = await fetch('/api/reasoning/chain-of-thought', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'chain-of-thought',
          payload: {
            prompt: 'Analyze the current game and suggest improvements',
            operation: 'game-analysis',
            context: { sessionId, gameId }
          }
        })
      });

      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          const newChain: ReasoningChain = {
            chainId: `chain_${Date.now()}`,
            operation: 'game-analysis',
            steps: result.data.chainOfThought.steps.map((step: any, index: number) => ({
              ...step,
              step: index + 1,
              timestamp: new Date()
            })),
            finalAnswer: result.data.chainOfThought.finalAnswer,
            overallConfidence: result.data.chainOfThought.overallConfidence,
            reasoningPath: result.data.chainOfThought.reasoningPath,
            processingTime: result.data.processingTime,
            timestamp: new Date()
          };

          setReasoningChains(prev => [newChain, ...prev.slice(0, 9)]);
          setSelectedChain(newChain);
          onReasoningUpdate?.(newChain);
          setIsExpanded(true);
        }
      }
    } catch (err) {
      console.error('Chain-of-thought test failed:', err);
      setError('Failed to generate reasoning chain');
    } finally {
      setLoading(false);
    }
  }, [sessionId, gameId, onReasoningUpdate]);

  // Load data on mount and when dependencies change
  useEffect(() => {
    if (isVisible && sessionId) {
      loadReasoningData();
    }
  }, [isVisible, sessionId, loadReasoningData]);

  const getConfidenceColor = (confidence: number): string => {
    if (confidence >= 0.8) return '#4CAF50';
    if (confidence >= 0.6) return '#FF9800';
    return '#F44336';
  };

  const formatTimestamp = (timestamp: Date): string => {
    return timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const renderReasoningChains = () => (
    <div className="reasoning-chains">
      <div className="chains-header">
        <h4>Reasoning Chains ({reasoningChains.length})</h4>
        <button 
          className="test-button"
          onClick={testChainOfThought}
          disabled={loading}
        >
          Generate New Chain
        </button>
      </div>

      {reasoningChains.length === 0 ? (
        <div className="empty-state">
          <p>No reasoning chains available. Generate a game to see AI decision-making.</p>
        </div>
      ) : (
        <div className="chains-list">
          {reasoningChains.map((chain) => (
            <div
              key={chain.chainId}
              className={`chain-item ${selectedChain?.chainId === chain.chainId ? 'selected' : ''}`}
              onClick={() => setSelectedChain(chain)}
            >
              <div className="chain-header">
                <span className="chain-operation">{chain.operation}</span>
                <span className="chain-time">{formatTimestamp(chain.timestamp)}</span>
              </div>
              <div className="chain-summary">
                <span className="chain-steps">{chain.steps.length} steps</span>
                <div 
                  className="chain-confidence"
                  style={{ color: getConfidenceColor(chain.overallConfidence) }}
                >
                  {Math.round(chain.overallConfidence * 100)}% confidence
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedChain && (
        <div className="chain-details">
          <div className="chain-details-header">
            <h5>Reasoning Steps for {selectedChain.operation}</h5>
            <span className="processing-time">
              Processed in {selectedChain.processingTime}ms
            </span>
          </div>

          <div className="reasoning-steps">
            {selectedChain.steps.map((step, index) => (
              <div key={index} className="reasoning-step">
                <div className="step-header">
                  <span className="step-number">Step {step.step}</span>
                  <span 
                    className="step-confidence"
                    style={{ color: getConfidenceColor(step.confidence) }}
                  >
                    {Math.round(step.confidence * 100)}%
                  </span>
                </div>
                <div className="step-question">
                  <strong>Question:</strong> {step.question}
                </div>
                <div className="step-reasoning">
                  <strong>Reasoning:</strong> {step.reasoning}
                </div>
                <div className="step-conclusion">
                  <strong>Conclusion:</strong> {step.conclusion}
                </div>
              </div>
            ))}
          </div>

          <div className="final-answer">
            <h6>Final Answer</h6>
            <p>{selectedChain.finalAnswer}</p>
          </div>
        </div>
      )}
    </div>
  );

  const renderDecisionTraces = () => (
    <div className="decision-traces">
      <div className="traces-header">
        <h4>Decision Traces ({decisionTraces.length})</h4>
        <button 
          className="refresh-button"
          onClick={loadReasoningData}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {decisionTraces.length === 0 ? (
        <div className="empty-state">
          <p>No decision traces available.</p>
        </div>
      ) : (
        <div className="traces-list">
          {decisionTraces.map((trace) => (
            <div key={trace.traceId} className="trace-item">
              <div className="trace-header">
                <span className="trace-operation">{trace.operation}</span>
                <span className="trace-agent">{trace.agentId}</span>
                <span className="trace-time">{formatTimestamp(trace.timestamp)}</span>
              </div>
              <div className="trace-reasoning">
                {trace.reasoning}
              </div>
              <div className="trace-confidence">
                <span 
                  className="confidence-value"
                  style={{ color: getConfidenceColor(trace.confidence) }}
                >
                  Confidence: {Math.round(trace.confidence * 100)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderLiveReasoning = () => (
    <div className="live-reasoning">
      <div className="live-header">
        <h4>Live Reasoning Monitor</h4>
        <div className="live-status">
          <div className="status-indicator active" />
          <span>Monitoring Active</span>
        </div>
      </div>
      
      <div className="live-content">
        <p>Real-time reasoning updates will appear here during game generation.</p>
        <div className="live-metrics">
          <div className="metric">
            <span>Total Decisions:</span>
            <span>{decisionTraces.length}</span>
          </div>
          <div className="metric">
            <span>Avg Confidence:</span>
            <span>
              {decisionTraces.length > 0 
                ? Math.round((decisionTraces.reduce((sum, trace) => sum + trace.confidence, 0) / decisionTraces.length) * 100)
                : 0}%
            </span>
          </div>
          <div className="metric">
            <span>Recent Chains:</span>
            <span>{reasoningChains.length}</span>
          </div>
        </div>
      </div>
    </div>
  );

  if (!isVisible) {
    return null;
  }

  return (
    <div className={`reasoning-transparency ${className} ${isExpanded ? 'expanded' : 'collapsed'}`}>
      <div className="transparency-header" onClick={() => setIsExpanded(!isExpanded)}>
        <div className="transparency-title">
          <span className="transparency-icon">🧠</span>
          <h3>AI Reasoning Transparency</h3>
          {loading && <div className="loading-spinner" />}
        </div>
        <button className="expand-toggle" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
          {isExpanded ? '▼' : '▲'}
        </button>
      </div>

      {isExpanded && (
        <div className="transparency-content">
          {error && (
            <div className="error-state">
              <div className="error-icon">⚠️</div>
              <p>Error loading reasoning data: {error}</p>
              <button className="retry-button" onClick={loadReasoningData}>
                Retry
              </button>
            </div>
          )}

          <div className="transparency-tabs">
            <button 
              className={`tab-button ${activeTab === 'chains' ? 'active' : ''}`}
              onClick={() => setActiveTab('chains')}
            >
              Reasoning Chains
            </button>
            <button 
              className={`tab-button ${activeTab === 'traces' ? 'active' : ''}`}
              onClick={() => setActiveTab('traces')}
            >
              Decision Traces
            </button>
            <button 
              className={`tab-button ${activeTab === 'live' ? 'active' : ''}`}
              onClick={() => setActiveTab('live')}
            >
              Live Monitor
            </button>
          </div>

          <div className="tab-content">
            {activeTab === 'chains' && renderReasoningChains()}
            {activeTab === 'traces' && renderDecisionTraces()}
            {activeTab === 'live' && renderLiveReasoning()}
          </div>
        </div>
      )}
    </div>
  );
};

export default ReasoningTransparency;