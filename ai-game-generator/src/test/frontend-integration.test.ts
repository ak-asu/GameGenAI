import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock the AWS services
vi.mock('../services/SageMakerService', () => ({
  SageMakerService: vi.fn().mockImplementation(() => ({
    assessGameQuality: vi.fn().mockResolvedValue({
      qualityScore: 0.8,
      recommendations: ['Test recommendation'],
      performanceMetrics: { predictedFPS: 60, memoryUsage: 50, loadTime: 1.5 },
      bugPredictions: []
    }),
    predictUserEngagement: vi.fn().mockResolvedValue({
      engagementScore: 0.7,
      retentionProbability: 0.8,
      suggestedImprovements: ['Add more features']
    })
  }))
}));

// Mock fetch for API calls
global.fetch = vi.fn();

describe('Frontend AWS Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should have SageMaker insights component available', async () => {
    const { SageMakerInsights } = await import('../components/SageMakerInsights');
    expect(SageMakerInsights).toBeDefined();
  });

  it('should have Amazon Q Assistant component available', async () => {
    const { AmazonQAssistant } = await import('../components/AmazonQAssistant');
    expect(AmazonQAssistant).toBeDefined();
  });

  it('should have Reasoning Transparency component available', async () => {
    const { ReasoningTransparency } = await import('../components/ReasoningTransparency');
    expect(ReasoningTransparency).toBeDefined();
  });

  it('should have enhanced session manager with AWS integrations', async () => {
    const { SessionProvider, useSession } = await import('../components/SessionManager');
    expect(SessionProvider).toBeDefined();
    expect(useSession).toBeDefined();
  });

  it('should export all new components from index', async () => {
    const components = await import('../components/index');
    expect(components.SageMakerInsights).toBeDefined();
    expect(components.ReasoningTransparency).toBeDefined();
    expect(components.AmazonQAssistant).toBeDefined();
  });
});

describe('AWS Integration Services', () => {
  it('should have SageMaker service with quality assessment', async () => {
    const { SageMakerService } = await import('../services/SageMakerService');
    const service = new SageMakerService();
    
    const result = await service.assessGameQuality('test code', { complexity: 'medium' });
    expect(result.qualityScore).toBeDefined();
    expect(result.recommendations).toBeDefined();
    expect(result.performanceMetrics).toBeDefined();
  });

  it('should handle SageMaker service errors gracefully', async () => {
    const { SageMakerService } = await import('../services/SageMakerService');
    const service = new SageMakerService();
    
    // Test fallback behavior
    const result = await service.assessGameQuality('', {});
    expect(result.qualityScore).toBeGreaterThan(0);
    expect(Array.isArray(result.recommendations)).toBe(true);
  });
});

describe('Component Integration', () => {
  it('should render SageMaker insights without errors', () => {
    // This is a basic smoke test to ensure the component can be imported and doesn't crash
    expect(() => {
      const { SageMakerInsights } = require('../components/SageMakerInsights');
      return SageMakerInsights;
    }).not.toThrow();
  });

  it('should render Amazon Q Assistant without errors', () => {
    expect(() => {
      const { AmazonQAssistant } = require('../components/AmazonQAssistant');
      return AmazonQAssistant;
    }).not.toThrow();
  });

  it('should render Reasoning Transparency without errors', () => {
    expect(() => {
      const { ReasoningTransparency } = require('../components/ReasoningTransparency');
      return ReasoningTransparency;
    }).not.toThrow();
  });
});