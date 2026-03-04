// Reasoning LLM Dashboard Component
// Provides UI for interacting with the reasoning system

import React, { useState, useEffect } from 'react';
import './ReasoningDashboard.css';

interface ReasoningMetrics {
  totalDecisions: number;
  averageConfidence: number;
  successRate: number;
  improvementTrend: number;
  positiveFeedbackRate: number;
}

interface ChainOfThoughtStep {
  step: number;
  question: string;
  reasoning: string;
  conclusion: string;
  confidence: number;
}

interface ReasoningResult {
  chainOfThought: {
    steps: ChainOfThoughtStep[];
    finalAnswer: string;
    overallConfidence: number;
    reasoningPath: string;
  };
  confidenceMetrics: {
    adjustedConfidence: number;
    uncertaintyFactors: Array<{
      factor: string;
      impact: number;
      description: string;
      severity: string;
    }>;
  };
  transparency: string;
  processingTime: number;
}

const ReasoningDashboard: React.FC = () => {
  const [metrics, setMetrics] = useState<ReasoningMetrics | null>(null);
  const [recentDecisions, setRecentDecisions] = useState<any[]>([]);
  const [selectedDecision, setSelectedDecision] = useState<ReasoningResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'decisions' | 'feedback' | 'health'>('overview');

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      // Load metrics
      const metricsResponse = await fetch('/api/reasoning/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'get-decision-analytics',
          payload: { timeRange: '7d' }
        })
      });
      
      if (metricsResponse.ok) {
        const metricsData = await metricsResponse.json();
        setMetrics(metricsData.data.learningMetrics);
      }

      // Load recent decisions
      const decisionsResponse = await fetch('/api/reasoning/decisions');
      if (decisionsResponse.ok) {
        const decisionsData = await decisionsResponse.json();
        setRecentDecisions(decisionsData.decisions || []);
      }
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const testChainOfThought = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/reasoning/chain-of-thought', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'chain-of-thought',
          payload: {
            prompt: 'Create a simple platformer game with jumping mechanics',
            operation: 'game-design',
            context: { complexity: 'medium' }
          }
        })
      });

      if (response.ok) {
        const result = await response.json();
        setSelectedDecision(result.data);
      }
    } catch (error) {
      console.error('Chain-of-thought test failed:', error);
    } finally {
      setLoading(false);
    }
  };

  const testMultiAgentArbitration = async () => {
    setLoading(true);
    try {
      const proposals = [
        {
          agentId: 'design-agent-1',
          agentType: 'game-design',
          proposal: { gameType: 'platformer', complexity: 'simple' },
          reasoning: 'Simple platformer is easier to implement and test',
          confidence: 0.8,
          priority: 7
        },
        {
          agentId: 'design-agent-2',
          agentType: 'game-design',
          proposal: { gameType: 'puzzle', complexity: 'medium' },
          reasoning: 'Puzzle games are more engaging and have better retention',
          confidence: 0.7,
          priority: 8
        }
      ];

      const response = await fetch('/api/reasoning/arbitration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'multi-agent-arbitration',
          payload: {
            proposals,
            context: { domain: 'game-design' },
            urgency: 'medium'
          }
        })
      });

      if (response.ok) {
        const result = await response.json();
        console.log('Arbitration result:', result.data);
        alert(`Selected: ${result.data.selectedProposal.agentId} with confidence ${result.data.confidence}`);
      }
    } catch (error) {
      console.error('Multi-agent arbitration test failed:', error);
    } finally {
      setLoading(false);
    }
  };

  const submitFeedback = async (decisionId: string, rating: number, comments: string) => {
    try {
      const response = await fetch('/api/reasoning/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: 'process-feedback',
          payload: {
            decisionId,
            feedback: {
              rating,
              comments,
              helpful: rating >= 4,
              timestamp: new Date().toISOString()
            }
          }
        })
      });

      if (response.ok) {
        alert('Feedback submitted successfully!');
        loadDashboardData(); // Refresh data
      }
    } catch (error) {
      console.error('Failed to submit feedback:', error);
    }
  };

  const renderOverview = () => (
    <div className="reasoning-overview">
      <div className="metrics-grid">
        <div className="metric-card">
          <h3>Total Decisions</h3>
          <div className="metric-value">{metrics?.totalDecisions || 0}</div>
        </div>
        <div className="metric-card">
          <h3>Average Confidence</h3>
          <div className="metric-value">{((metrics?.averageConfidence || 0) * 100).toFixed(1)}%</div>
        </div>
        <div className="metric-card">
          <h3>Success Rate</h3>
          <div className="metric-value">{((metrics?.successRate || 0) * 100).toFixed(1)}%</div>
        </div>
        <div className="metric-card">
          <h3>Positive Feedback</h3>
          <div className="metric-value">{((metrics?.positiveFeedbackRate || 0) * 100).toFixed(1)}%</div>
        </div>
      </div>

      <div className="test-actions">
        <h3>Test Reasoning Features</h3>
        <div className="action-buttons">
          <button onClick={testChainOfThought} disabled={loading}>
            Test Chain-of-Thought
          </button>
          <button onClick={testMultiAgentArbitration} disabled={loading}>
            Test Multi-Agent Arbitration
          </button>
        </div>
      </div>

      {selectedDecision && (
        <div className="reasoning-result">
          <h3>Latest Reasoning Result</h3>
          <div className="result-content">
            <div className="confidence-info">
              <strong>Overall Confidence:</strong> {(selectedDecision.chainOfThought.overallConfidence * 100).toFixed(1)}%
            </div>
            <div className="processing-time">
              <strong>Processing Time:</strong> {selectedDecision.processingTime}ms
            </div>
            
            <div className="chain-of-thought">
              <h4>Reasoning Steps:</h4>
              {selectedDecision.chainOfThought.steps.map((step, index) => (
                <div key={index} className="reasoning-step">
                  <div className="step-header">
                    <strong>Step {step.step}:</strong> {step.question}
                  </div>
                  <div className="step-reasoning">{step.reasoning}</div>
                  <div className="step-conclusion">
                    <strong>Conclusion:</strong> {step.conclusion}
                  </div>
                  <div className="step-confidence">
                    Confidence: {(step.confidence * 100).toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>

            {selectedDecision.confidenceMetrics.uncertaintyFactors.length > 0 && (
              <div className="uncertainty-factors">
                <h4>Uncertainty Factors:</h4>
                {selectedDecision.confidenceMetrics.uncertaintyFactors.map((factor, index) => (
                  <div key={index} className={`uncertainty-factor ${factor.severity}`}>
                    <strong>{factor.factor}:</strong> {factor.description}
                    <span className="impact">Impact: {factor.impact > 0 ? '+' : ''}{factor.impact}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const renderDecisions = () => (
    <div className="decisions-list">
      <h3>Recent Decisions</h3>
      {recentDecisions.length === 0 ? (
        <p>No recent decisions found.</p>
      ) : (
        <div className="decisions-table">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Operation</th>
                <th>Agent</th>
                <th>Confidence</th>
                <th>Timestamp</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {recentDecisions.map((decision) => (
                <tr key={decision.id}>
                  <td>{decision.id.substring(0, 8)}...</td>
                  <td>{decision.operation}</td>
                  <td>{decision.agentId}</td>
                  <td>{(decision.confidence * 100).toFixed(1)}%</td>
                  <td>{new Date(decision.timestamp).toLocaleString()}</td>
                  <td>
                    <button 
                      onClick={() => setSelectedDecision(decision)}
                      className="view-button"
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const renderFeedback = () => {
    const [selectedDecisionId, setSelectedDecisionId] = useState('');
    const [rating, setRating] = useState(5);
    const [comments, setComments] = useState('');

    return (
      <div className="feedback-section">
        <h3>Submit Feedback</h3>
        <div className="feedback-form">
          <div className="form-group">
            <label>Decision ID:</label>
            <select 
              value={selectedDecisionId} 
              onChange={(e) => setSelectedDecisionId(e.target.value)}
            >
              <option value="">Select a decision...</option>
              {recentDecisions.map((decision) => (
                <option key={decision.id} value={decision.id}>
                  {decision.id.substring(0, 8)}... - {decision.operation}
                </option>
              ))}
            </select>
          </div>
          
          <div className="form-group">
            <label>Rating (1-5):</label>
            <input 
              type="number" 
              min="1" 
              max="5" 
              value={rating}
              onChange={(e) => setRating(parseInt(e.target.value))}
            />
          </div>
          
          <div className="form-group">
            <label>Comments:</label>
            <textarea 
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Provide feedback on the decision quality..."
            />
          </div>
          
          <button 
            onClick={() => submitFeedback(selectedDecisionId, rating, comments)}
            disabled={!selectedDecisionId || loading}
            className="submit-button"
          >
            Submit Feedback
          </button>
        </div>
      </div>
    );
  };

  const renderHealth = () => {
    const [healthStatus, setHealthStatus] = useState<any>(null);

    const checkHealth = async () => {
      setLoading(true);
      try {
        const response = await fetch('/api/reasoning/health', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operation: 'health-check',
            payload: {}
          })
        });

        if (response.ok) {
          const result = await response.json();
          setHealthStatus(result.data);
        }
      } catch (error) {
        console.error('Health check failed:', error);
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      checkHealth();
    }, []);

    return (
      <div className="health-section">
        <div className="health-header">
          <h3>System Health</h3>
          <button onClick={checkHealth} disabled={loading}>
            Refresh Health Status
          </button>
        </div>
        
        {healthStatus && (
          <div className="health-status">
            <div className={`overall-status ${healthStatus.status}`}>
              <strong>Overall Status:</strong> {healthStatus.status}
            </div>
            
            <div className="components-health">
              <h4>Components:</h4>
              {Object.entries(healthStatus.components).map(([component, status]: [string, any]) => (
                <div key={component} className={`component-status ${status.status || 'unknown'}`}>
                  <strong>{component}:</strong> {status.status || 'unknown'}
                  {status.error && <span className="error-message"> - {status.error}</span>}
                </div>
              ))}
            </div>
            
            <div className="health-timestamp">
              Last checked: {new Date(healthStatus.timestamp).toLocaleString()}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="reasoning-dashboard">
      <div className="dashboard-header">
        <h2>🧠 Reasoning LLM Dashboard</h2>
        <p>Monitor and interact with the AI reasoning system</p>
      </div>

      <div className="dashboard-tabs">
        <button 
          className={activeTab === 'overview' ? 'active' : ''}
          onClick={() => setActiveTab('overview')}
        >
          Overview
        </button>
        <button 
          className={activeTab === 'decisions' ? 'active' : ''}
          onClick={() => setActiveTab('decisions')}
        >
          Decisions
        </button>
        <button 
          className={activeTab === 'feedback' ? 'active' : ''}
          onClick={() => setActiveTab('feedback')}
        >
          Feedback
        </button>
        <button 
          className={activeTab === 'health' ? 'active' : ''}
          onClick={() => setActiveTab('health')}
        >
          Health
        </button>
      </div>

      <div className="dashboard-content">
        {loading && <div className="loading-indicator">Loading...</div>}
        
        {activeTab === 'overview' && renderOverview()}
        {activeTab === 'decisions' && renderDecisions()}
        {activeTab === 'feedback' && renderFeedback()}
        {activeTab === 'health' && renderHealth()}
      </div>
    </div>
  );
};

export default ReasoningDashboard;