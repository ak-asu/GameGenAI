import React, { useState, useEffect } from 'react';
import { autonomousSystem } from '../services/autonomous';
import type { 
  MonitoringDashboard, 
  AutonomousInsight
} from '../services/autonomous/AutonomousMonitoring';
import console from 'console';

interface DashboardProps {
  agentId?: string;
  refreshInterval?: number;
}

interface SystemHealthStatus {
  overall: {
    healthy: boolean;
    message: string;
  };
  components: Record<string, {
    healthy: boolean;
    message: string;
  }>;
  activeRecoveries: number;
  recentErrors: number;
}

const AutonomousMonitoringDashboard: React.FC<DashboardProps> = ({ 
  refreshInterval = 30000 
}) => {
  const [dashboards, setDashboards] = useState<MonitoringDashboard[]>([]);
  const [selectedDashboard, setSelectedDashboard] = useState<string>('');
  const [insights, setInsights] = useState<AutonomousInsight[]>([]);
  const [systemHealth, setSystemHealth] = useState<SystemHealthStatus | null>(null);
  const [decisionAnalytics, setDecisionAnalytics] = useState<any>(null);
  const [learningMetrics, setLearningMetrics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDashboards();
    loadSystemData();
    
    const interval = setInterval(() => {
      loadSystemData();
      if (selectedDashboard) {
        loadDashboardData(selectedDashboard);
      }
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [refreshInterval, selectedDashboard]);

  const loadDashboards = async () => {
    try {
      const dashboardList = autonomousSystem.getMonitoringDashboards();
      setDashboards(dashboardList);
      
      if (dashboardList.length > 0 && !selectedDashboard) {
        setSelectedDashboard(dashboardList[0].id);
      }
    } catch (err) {
      setError(`Failed to load dashboards: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const loadSystemData = async () => {
    try {
      const [health, analytics, learning, systemInsights] = await Promise.all([
        autonomousSystem.getSystemHealth(),
        autonomousSystem.getDecisionAnalytics(),
        autonomousSystem.getLearningMetrics(),
        autonomousSystem.getSystemInsights(10)
      ]);

      setSystemHealth(health);
      setDecisionAnalytics(analytics);
      setLearningMetrics(learning);
      setInsights(systemInsights);
      setLoading(false);
    } catch (err) {
      setError(`Failed to load system data: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setLoading(false);
    }
  };

  const loadDashboardData = async (dashboardId: string) => {
    try {
      const data = autonomousSystem.getMonitoring().getDashboardData(dashboardId);
      // setDashboardData(data); // Removed since dashboardData is not used
      console.log('Dashboard data loaded:', data);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    }
  };

  const handleDashboardChange = (dashboardId: string) => {
    setSelectedDashboard(dashboardId);
    loadDashboardData(dashboardId);
  };

  const getSeverityColor = (severity: string): string => {
    switch (severity) {
      case 'critical': return '#dc3545';
      case 'warning': return '#ffc107';
      case 'info': return '#17a2b8';
      default: return '#28a745';
    }
  };

  const getHealthStatusColor = (healthy: boolean): string => {
    return healthy ? '#28a745' : '#dc3545';
  };

  if (loading) {
    return (
      <div className="autonomous-dashboard loading">
        <div className="loading-spinner">Loading autonomous monitoring data...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="autonomous-dashboard error">
        <div className="error-message">
          <h3>Error Loading Dashboard</h3>
          <p>{error}</p>
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="autonomous-dashboard">
      <div className="dashboard-header">
        <h2>🤖 Autonomous System Monitoring</h2>
        <div className="dashboard-controls">
          <select 
            value={selectedDashboard} 
            onChange={(e) => handleDashboardChange(e.target.value)}
            className="dashboard-selector"
          >
            {dashboards.map(dashboard => (
              <option key={dashboard.id} value={dashboard.id}>
                {dashboard.name}
              </option>
            ))}
          </select>
          <button onClick={loadSystemData} className="refresh-btn">
            🔄 Refresh
          </button>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* System Health Overview */}
        <div className="dashboard-card system-health">
          <h3>System Health</h3>
          {systemHealth && (
            <div className="health-overview">
              <div 
                className="health-status"
                style={{ color: getHealthStatusColor(systemHealth.overall.healthy) }}
              >
                <span className="status-indicator">
                  {systemHealth.overall.healthy ? '✅' : '❌'}
                </span>
                {systemHealth.overall.message}
              </div>
              
              <div className="health-metrics">
                <div className="metric">
                  <span className="metric-label">Active Recoveries:</span>
                  <span className="metric-value">{systemHealth.activeRecoveries}</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Recent Errors:</span>
                  <span className="metric-value">{systemHealth.recentErrors}</span>
                </div>
              </div>

              <div className="component-health">
                <h4>Component Status</h4>
                {Object.entries(systemHealth.components).map(([name, status]) => (
                  <div key={name} className="component-status">
                    <span 
                      className="component-indicator"
                      style={{ color: getHealthStatusColor(status.healthy) }}
                    >
                      {status.healthy ? '●' : '●'}
                    </span>
                    <span className="component-name">{name}</span>
                    <span className="component-message">{status.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Decision Analytics */}
        <div className="dashboard-card decision-analytics">
          <h3>Decision Analytics</h3>
          {decisionAnalytics && (
            <div className="analytics-overview">
              <div className="analytics-metrics">
                <div className="metric">
                  <span className="metric-label">Total Decisions:</span>
                  <span className="metric-value">{decisionAnalytics.totalDecisions}</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Success Rate:</span>
                  <span className="metric-value">
                    {(decisionAnalytics.successRate * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="metric">
                  <span className="metric-label">Avg Confidence:</span>
                  <span className="metric-value">
                    {(decisionAnalytics.averageConfidence * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="metric">
                  <span className="metric-label">Avg Duration:</span>
                  <span className="metric-value">{decisionAnalytics.averageDuration}ms</span>
                </div>
              </div>

              <div className="confidence-distribution">
                <h4>Confidence Distribution</h4>
                {decisionAnalytics.confidenceDistribution?.map((range: any) => (
                  <div key={range.range} className="confidence-bar">
                    <span className="range-label">{range.range}</span>
                    <div className="bar-container">
                      <div 
                        className="bar-fill"
                        style={{ 
                          width: `${(range.count / decisionAnalytics.totalDecisions) * 100}%`,
                          backgroundColor: '#007bff'
                        }}
                      />
                    </div>
                    <span className="range-count">{range.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Learning Metrics */}
        <div className="dashboard-card learning-metrics">
          <h3>Learning & Adaptation</h3>
          {learningMetrics && (
            <div className="learning-overview">
              <div className="learning-stats">
                <div className="metric">
                  <span className="metric-label">Total Adaptations:</span>
                  <span className="metric-value">{learningMetrics.totalAdaptations}</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Successful:</span>
                  <span className="metric-value">{learningMetrics.successfulAdaptations}</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Performance Improvement:</span>
                  <span className="metric-value">
                    {(learningMetrics.averagePerformanceImprovement * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="metric">
                  <span className="metric-label">User Satisfaction:</span>
                  <span className="metric-value">
                    {(learningMetrics.averageUserSatisfactionImprovement * 100).toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="effective-patterns">
                <h4>Most Effective Patterns</h4>
                {learningMetrics.mostEffectivePatterns?.slice(0, 3).map((pattern: any, index: number) => (
                  <div key={pattern.id} className="pattern-item">
                    <span className="pattern-rank">#{index + 1}</span>
                    <span className="pattern-name">{pattern.name}</span>
                    <span className="pattern-success">
                      {(pattern.successRate * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Recent Insights */}
        <div className="dashboard-card insights">
          <h3>Recent Insights</h3>
          <div className="insights-list">
            {insights.length > 0 ? (
              insights.map(insight => (
                <div key={insight.id} className="insight-item">
                  <div className="insight-header">
                    <span 
                      className="insight-severity"
                      style={{ color: getSeverityColor(insight.severity) }}
                    >
                      {insight.severity.toUpperCase()}
                    </span>
                    <span className="insight-type">{insight.type}</span>
                    <span className="insight-confidence">
                      {(insight.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className="insight-title">{insight.title}</div>
                  <div className="insight-description">{insight.description}</div>
                  {insight.recommendations.length > 0 && (
                    <div className="insight-recommendations">
                      <strong>Recommendations:</strong>
                      <ul>
                        {insight.recommendations.map((rec, index) => (
                          <li key={index}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="insight-timestamp">
                    {new Date(insight.timestamp).toLocaleString()}
                  </div>
                </div>
              ))
            ) : (
              <div className="no-insights">No recent insights available</div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .autonomous-dashboard {
          padding: 20px;
          background: #f8f9fa;
          min-height: 100vh;
        }

        .dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
          padding: 20px;
          background: white;
          border-radius: 8px;
          box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }

        .dashboard-header h2 {
          margin: 0;
          color: #333;
        }

        .dashboard-controls {
          display: flex;
          gap: 10px;
          align-items: center;
        }

        .dashboard-selector {
          padding: 8px 12px;
          border: 1px solid #ddd;
          border-radius: 4px;
          background: white;
        }

        .refresh-btn {
          padding: 8px 16px;
          background: #007bff;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
        }

        .refresh-btn:hover {
          background: #0056b3;
        }

        .dashboard-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
          gap: 20px;
        }

        .dashboard-card {
          background: white;
          border-radius: 8px;
          padding: 20px;
          box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }

        .dashboard-card h3 {
          margin: 0 0 15px 0;
          color: #333;
          border-bottom: 2px solid #007bff;
          padding-bottom: 5px;
        }

        .health-status {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 16px;
          font-weight: bold;
          margin-bottom: 15px;
        }

        .status-indicator {
          font-size: 20px;
        }

        .health-metrics {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-bottom: 15px;
        }

        .metric {
          display: flex;
          justify-content: space-between;
          padding: 8px;
          background: #f8f9fa;
          border-radius: 4px;
        }

        .metric-label {
          font-weight: 500;
        }

        .metric-value {
          font-weight: bold;
          color: #007bff;
        }

        .component-health h4 {
          margin: 15px 0 10px 0;
          color: #666;
        }

        .component-status {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 4px 0;
        }

        .component-indicator {
          font-size: 12px;
        }

        .component-name {
          font-weight: 500;
          min-width: 100px;
        }

        .component-message {
          color: #666;
          font-size: 14px;
        }

        .analytics-metrics {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-bottom: 20px;
        }

        .confidence-distribution h4 {
          margin: 15px 0 10px 0;
          color: #666;
        }

        .confidence-bar {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 8px;
        }

        .range-label {
          min-width: 60px;
          font-size: 12px;
        }

        .bar-container {
          flex: 1;
          height: 20px;
          background: #e9ecef;
          border-radius: 10px;
          overflow: hidden;
        }

        .bar-fill {
          height: 100%;
          transition: width 0.3s ease;
        }

        .range-count {
          min-width: 30px;
          text-align: right;
          font-size: 12px;
          color: #666;
        }

        .learning-stats {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-bottom: 20px;
        }

        .effective-patterns h4 {
          margin: 15px 0 10px 0;
          color: #666;
        }

        .pattern-item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px;
          background: #f8f9fa;
          border-radius: 4px;
          margin-bottom: 5px;
        }

        .pattern-rank {
          font-weight: bold;
          color: #007bff;
          min-width: 25px;
        }

        .pattern-name {
          flex: 1;
          font-weight: 500;
        }

        .pattern-success {
          color: #28a745;
          font-weight: bold;
        }

        .insights-list {
          max-height: 400px;
          overflow-y: auto;
        }

        .insight-item {
          border: 1px solid #e9ecef;
          border-radius: 4px;
          padding: 12px;
          margin-bottom: 10px;
          background: #fafafa;
        }

        .insight-header {
          display: flex;
          gap: 10px;
          align-items: center;
          margin-bottom: 8px;
        }

        .insight-severity {
          font-size: 12px;
          font-weight: bold;
          padding: 2px 6px;
          border-radius: 3px;
          background: rgba(0,0,0,0.1);
        }

        .insight-type {
          font-size: 12px;
          color: #666;
          text-transform: capitalize;
        }

        .insight-confidence {
          font-size: 12px;
          color: #007bff;
          margin-left: auto;
        }

        .insight-title {
          font-weight: bold;
          margin-bottom: 5px;
        }

        .insight-description {
          color: #666;
          margin-bottom: 8px;
        }

        .insight-recommendations {
          font-size: 14px;
          margin-bottom: 8px;
        }

        .insight-recommendations ul {
          margin: 5px 0 0 20px;
          padding: 0;
        }

        .insight-recommendations li {
          margin-bottom: 3px;
        }

        .insight-timestamp {
          font-size: 12px;
          color: #999;
          text-align: right;
        }

        .no-insights {
          text-align: center;
          color: #666;
          padding: 20px;
        }

        .loading {
          display: flex;
          justify-content: center;
          align-items: center;
          height: 200px;
        }

        .loading-spinner {
          font-size: 18px;
          color: #666;
        }

        .error {
          display: flex;
          justify-content: center;
          align-items: center;
          height: 200px;
        }

        .error-message {
          text-align: center;
          padding: 20px;
          background: #f8d7da;
          border: 1px solid #f5c6cb;
          border-radius: 4px;
          color: #721c24;
        }

        .error-message h3 {
          margin: 0 0 10px 0;
        }

        .error-message button {
          margin-top: 10px;
          padding: 8px 16px;
          background: #dc3545;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
        }

        .error-message button:hover {
          background: #c82333;
        }
      `}</style>
    </div>
  );
};

export default AutonomousMonitoringDashboard;