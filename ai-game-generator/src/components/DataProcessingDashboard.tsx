/**
 * Dashboard component for monitoring AWS Glue data processing
 */

import React, { useState, useEffect } from 'react';
import { GlueDataService, type JobStatus, type ProcessedDataInfo } from '../services/GlueDataService';

interface DataProcessingDashboardProps {
  glueService: GlueDataService;
}

export const DataProcessingDashboard: React.FC<DataProcessingDashboardProps> = ({ glueService }) => {
  const [jobHistory, setJobHistory] = useState<any[]>([]);
  const [processedDataInfo, setProcessedDataInfo] = useState<ProcessedDataInfo | null>(null);
  const [currentJob, setCurrentJob] = useState<JobStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    setLoading(true);
    setError(null);

    try {
      const [history, dataInfo] = await Promise.all([
        glueService.getJobHistory(),
        glueService.getProcessedDataInfo()
      ]);

      setJobHistory(history.jobRuns);
      setProcessedDataInfo(dataInfo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  const startDataProcessing = async () => {
    setLoading(true);
    setError(null);

    try {
      // Create sample data
      const sampleData = glueService.createSampleGameData();
      
      // Upload and process data
      const result = await glueService.processGameData(sampleData, `batch-${Date.now()}`);
      
      setCurrentJob(result.jobResult);
      await loadDashboardData(); // Refresh dashboard
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start data processing');
    } finally {
      setLoading(false);
    }
  };

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleString();
  };

  const getStatusColor = (status: string): string => {
    switch (status) {
      case 'SUCCEEDED': return 'text-green-600';
      case 'FAILED': return 'text-red-600';
      case 'RUNNING': return 'text-blue-600';
      case 'STARTING': return 'text-yellow-600';
      default: return 'text-gray-600';
    }
  };

  if (loading && !jobHistory.length) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-2">Loading dashboard...</span>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Data Processing Dashboard</h1>
        <p className="text-gray-600">Monitor AWS Glue data processing jobs and analytics</p>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Error</h3>
              <div className="mt-2 text-sm text-red-700">{error}</div>
            </div>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="mb-6 flex space-x-4">
        <button
          onClick={startDataProcessing}
          disabled={loading}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white px-4 py-2 rounded-md font-medium"
        >
          {loading ? 'Processing...' : 'Start Data Processing'}
        </button>
        <button
          onClick={loadDashboardData}
          disabled={loading}
          className="bg-gray-600 hover:bg-gray-700 disabled:bg-gray-300 text-white px-4 py-2 rounded-md font-medium"
        >
          Refresh Dashboard
        </button>
      </div>

      {/* Current Job Status */}
      {currentJob && (
        <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-md">
          <h3 className="text-lg font-medium text-blue-900 mb-2">Current Job</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="font-medium">Job ID:</span>
              <div className="text-blue-700">{currentJob.jobRunId}</div>
            </div>
            <div>
              <span className="font-medium">Status:</span>
              <div className={getStatusColor(currentJob.status)}>{currentJob.status}</div>
            </div>
            <div>
              <span className="font-medium">Started:</span>
              <div>{currentJob.startedOn ? formatDate(currentJob.startedOn) : 'N/A'}</div>
            </div>
            <div>
              <span className="font-medium">Duration:</span>
              <div>{currentJob.executionTime ? `${currentJob.executionTime}s` : 'N/A'}</div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Processed Data Overview */}
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Processed Data Overview</h2>
          {processedDataInfo ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-gray-50 p-3 rounded">
                  <div className="text-2xl font-bold text-blue-600">{processedDataInfo.totalFiles}</div>
                  <div className="text-sm text-gray-600">Total Files</div>
                </div>
                <div className="bg-gray-50 p-3 rounded">
                  <div className="text-2xl font-bold text-green-600">{formatBytes(processedDataInfo.totalSize)}</div>
                  <div className="text-sm text-gray-600">Total Size</div>
                </div>
              </div>
              
              <div className="space-y-2">
                <h4 className="font-medium text-gray-900">File Types</h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="flex justify-between">
                    <span>Parquet Files:</span>
                    <span className="font-medium">{processedDataInfo.fileTypes.parquet}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Summary Stats:</span>
                    <span className="font-medium">{processedDataInfo.fileTypes.summaryStats}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Quality Reports:</span>
                    <span className="font-medium">{processedDataInfo.fileTypes.qualityReports}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Other Files:</span>
                    <span className="font-medium">{processedDataInfo.fileTypes.other}</span>
                  </div>
                </div>
              </div>

              {processedDataInfo.lastProcessed && (
                <div className="text-sm text-gray-600">
                  Last processed: {formatDate(new Date(processedDataInfo.lastProcessed).toISOString())}
                </div>
              )}
            </div>
          ) : (
            <div className="text-gray-500">No processed data available</div>
          )}
        </div>

        {/* Job History */}
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Recent Job History</h2>
          {jobHistory.length > 0 ? (
            <div className="space-y-3">
              {jobHistory.slice(0, 5).map((job, index) => (
                <div key={index} className="border border-gray-200 rounded p-3">
                  <div className="flex justify-between items-start mb-2">
                    <div className="text-sm font-medium text-gray-900">
                      {job.jobRunId}
                    </div>
                    <div className={`text-sm font-medium ${getStatusColor(job.status)}`}>
                      {job.status}
                    </div>
                  </div>
                  <div className="text-xs text-gray-600 space-y-1">
                    {job.startedOn && (
                      <div>Started: {formatDate(job.startedOn)}</div>
                    )}
                    {job.completedOn && (
                      <div>Completed: {formatDate(job.completedOn)}</div>
                    )}
                    {job.executionTime && (
                      <div>Duration: {job.executionTime}s</div>
                    )}
                    {job.errorMessage && (
                      <div className="text-red-600">Error: {job.errorMessage}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-gray-500">No job history available</div>
          )}
        </div>
      </div>

      {/* Instructions */}
      <div className="mt-6 p-4 bg-gray-50 rounded-md">
        <h3 className="text-lg font-medium text-gray-900 mb-2">How to Use</h3>
        <ul className="text-sm text-gray-600 space-y-1">
          <li>• Click "Start Data Processing" to process sample game data</li>
          <li>• Monitor job progress in the Current Job section</li>
          <li>• View processed data statistics and file information</li>
          <li>• Check recent job history for troubleshooting</li>
          <li>• Use "Refresh Dashboard" to update all information</li>
        </ul>
      </div>
    </div>
  );
};