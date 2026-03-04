/**
 * Service for integrating with AWS Glue data processing pipeline
 * Handles game data transformation and analytics
 */

export interface GameDataRecord {
  gameId: string;
  prompt: string;
  generatedCode: string;
  qualityScore: number;
  playTime: number;
  errorCount: number;
  userRating: number;
  createdAt: string;
  gameMetrics?: {
    fps: number;
    memoryUsage: number;
    loadTime: number;
    renderTime?: number;
    inputLatency?: number;
  };
}

export interface JobStatus {
  jobRunId: string;
  jobName: string;
  status: 'STARTING' | 'RUNNING' | 'STOPPING' | 'STOPPED' | 'SUCCEEDED' | 'FAILED' | 'TIMEOUT';
  startedOn?: string;
  completedOn?: string;
  executionTime?: number;
  errorMessage?: string;
}

export interface ProcessedDataInfo {
  bucket: string;
  totalFiles: number;
  totalSize: number;
  fileTypes: {
    parquet: number;
    summaryStats: number;
    qualityReports: number;
    other: number;
  };
  lastProcessed: number | null;
}

export class GlueDataService {
  private baseUrl: string;

  constructor(baseUrl: string = '/api/glue') {
    this.baseUrl = baseUrl;
  }

  /**
   * Upload game data for processing
   */
  async uploadGameData(gameData: GameDataRecord[], batchId?: string): Promise<{
    message: string;
    s3Location: string;
    recordCount: number;
    fileName: string;
  }> {
    const response = await fetch(`${this.baseUrl}/data/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        gameData,
        batchId
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to upload game data: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Start data processing job
   */
  async startDataProcessingJob(jobArgs?: Record<string, string>): Promise<{
    jobRunId: string;
    jobName: string;
    status: string;
    message: string;
  }> {
    const response = await fetch(`${this.baseUrl}/jobs/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        arguments: jobArgs
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to start data processing job: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Get job status
   */
  async getJobStatus(jobRunId: string, jobName: string = 'game-data-processor'): Promise<JobStatus> {
    const response = await fetch(`${this.baseUrl}/jobs/status?jobName=${jobName}&jobRunId=${jobRunId}`);

    if (!response.ok) {
      throw new Error(`Failed to get job status: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Get job execution history
   */
  async getJobHistory(jobName: string = 'game-data-processor', maxResults: number = 10): Promise<{
    jobName: string;
    totalRuns: number;
    jobRuns: Array<{
      jobRunId: string;
      status: string;
      startedOn?: string;
      completedOn?: string;
      executionTime?: number;
      errorMessage?: string;
    }>;
  }> {
    const response = await fetch(`${this.baseUrl}/jobs/history?jobName=${jobName}&maxResults=${maxResults}`);

    if (!response.ok) {
      throw new Error(`Failed to get job history: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Get processed data information
   */
  async getProcessedDataInfo(prefix: string = 'processed/', maxKeys: number = 100): Promise<ProcessedDataInfo> {
    const response = await fetch(`${this.baseUrl}/data/processed?prefix=${prefix}&maxKeys=${maxKeys}`);

    if (!response.ok) {
      throw new Error(`Failed to get processed data info: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Monitor job until completion
   */
  async monitorJob(jobRunId: string, jobName: string = 'game-data-processor', 
                   onStatusUpdate?: (status: JobStatus) => void): Promise<JobStatus> {
    const pollInterval = 10000; // 10 seconds
    const maxAttempts = 180; // 30 minutes max
    let attempts = 0;

    return new Promise((resolve, reject) => {
      const poll = async () => {
        try {
          attempts++;
          const status = await this.getJobStatus(jobRunId, jobName);
          
          if (onStatusUpdate) {
            onStatusUpdate(status);
          }

          if (status.status === 'SUCCEEDED') {
            resolve(status);
            return;
          }

          if (status.status === 'FAILED' || status.status === 'TIMEOUT' || status.status === 'STOPPED') {
            reject(new Error(`Job ${status.status}: ${status.errorMessage || 'Unknown error'}`));
            return;
          }

          if (attempts >= maxAttempts) {
            reject(new Error('Job monitoring timeout'));
            return;
          }

          // Continue polling
          setTimeout(poll, pollInterval);
        } catch (error) {
          reject(error);
        }
      };

      poll();
    });
  }

  /**
   * Process game data end-to-end
   */
  async processGameData(gameData: GameDataRecord[], batchId?: string): Promise<{
    uploadResult: any;
    jobResult: JobStatus;
    processedDataInfo: ProcessedDataInfo;
  }> {
    // Step 1: Upload data
    const uploadResult = await this.uploadGameData(gameData, batchId);
    console.log('Data uploaded:', uploadResult);

    // Step 2: Start processing job
    const jobStart = await this.startDataProcessingJob();
    console.log('Job started:', jobStart);

    // Step 3: Monitor job completion
    const jobResult = await this.monitorJob(jobStart.jobRunId, jobStart.jobName, (status) => {
      console.log('Job status update:', status.status);
    });

    // Step 4: Get processed data info
    const processedDataInfo = await this.getProcessedDataInfo();

    return {
      uploadResult,
      jobResult,
      processedDataInfo
    };
  }

  /**
   * Create sample game data for testing
   */
  createSampleGameData(): GameDataRecord[] {
    return [
      {
        gameId: `game-${Date.now()}-1`,
        prompt: "Create a simple pong game with two paddles and a bouncing ball",
        generatedCode: "<!DOCTYPE html><html><head><title>Pong Game</title></head><body><canvas id='gameCanvas' width='800' height='400'></canvas><script>/* Pong game code */</script></body></html>",
        qualityScore: 0.85,
        playTime: 120.5,
        errorCount: 0,
        userRating: 4.2,
        createdAt: new Date().toISOString(),
        gameMetrics: {
          fps: 58.5,
          memoryUsage: 45.2,
          loadTime: 1.8,
          renderTime: 16.2,
          inputLatency: 8.5
        }
      },
      {
        gameId: `game-${Date.now()}-2`,
        prompt: "Make a snake game where the snake grows when eating food",
        generatedCode: "<!DOCTYPE html><html><head><title>Snake Game</title></head><body><canvas id='gameCanvas' width='400' height='400'></canvas><script>/* Snake game code */</script></body></html>",
        qualityScore: 0.92,
        playTime: 245.8,
        errorCount: 1,
        userRating: 4.7,
        createdAt: new Date().toISOString(),
        gameMetrics: {
          fps: 60.0,
          memoryUsage: 38.7,
          loadTime: 1.2,
          renderTime: 15.8,
          inputLatency: 7.2
        }
      },
      {
        gameId: `game-${Date.now()}-3`,
        prompt: "Create a space shooter game with enemies and bullets",
        generatedCode: "<!DOCTYPE html><html><head><title>Space Shooter</title></head><body><canvas id='gameCanvas' width='800' height='600'></canvas><script>/* Space shooter code */</script></body></html>",
        qualityScore: 0.88,
        playTime: 198.4,
        errorCount: 1,
        userRating: 4.5,
        createdAt: new Date().toISOString(),
        gameMetrics: {
          fps: 59.8,
          memoryUsage: 41.6,
          loadTime: 1.5,
          renderTime: 16.7,
          inputLatency: 9.1
        }
      }
    ];
  }
}