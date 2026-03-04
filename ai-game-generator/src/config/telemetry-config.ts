import { initializeTelemetry, AWSTelemetryConfig } from '../services/AWSTelemetryConfig';

// Initialize telemetry configuration for the frontend
const telemetryConfig = {
  serviceName: 'ai-game-generator-frontend',
  environment: import.meta.env.VITE_ENVIRONMENT || 'development',
  region: import.meta.env.VITE_AWS_REGION || 'us-east-1',
  enableXRayTracing: import.meta.env.VITE_ENABLE_XRAY === 'true',
  enableCloudWatchMetrics: import.meta.env.VITE_ENABLE_CLOUDWATCH === 'true',
  enableDetailedLogging: import.meta.env.VITE_ENABLE_DETAILED_LOGGING === 'true',
  customDimensions: {
    application: 'ai-game-generator',
    component: 'frontend',
    version: '2.0.0'
  },
  metricNamespace: 'AIGameGenerator/Frontend',
  samplingRate: parseFloat(import.meta.env.VITE_TELEMETRY_SAMPLING_RATE || '0.1')
};

let telemetry: AWSTelemetryConfig | null = null;

// Initialize telemetry if AWS credentials are available
try {
  if (import.meta.env.VITE_AWS_ACCESS_KEY_ID && import.meta.env.VITE_AWS_SECRET_ACCESS_KEY) {
    telemetry = initializeTelemetry(telemetryConfig);
    console.log('AWS Telemetry initialized for frontend');
  } else {
    console.log('AWS credentials not found, telemetry disabled');
  }
} catch (error) {
  console.warn('Failed to initialize telemetry:', error instanceof Error ? error.message : 'Unknown error');
}

export { telemetry };
export default telemetryConfig;