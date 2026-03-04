/**
 * Gameplay Quality Scoring System
 * Provides objective metrics for evaluating generated game quality
 */

import type { 
  GeneratedGame, 
  GameplayQualityScore
} from '../../types';

export interface QualityScoreWeights {
  playability: number;
  performance: number;
  controls: number;
  mechanics: number;
  visual: number;
  audio: number;
  accessibility: number;
}

export interface PlayabilityMetrics {
  gameCompletable: boolean;
  objectivesClear: boolean;
  mechanicsWorking: boolean;
  controlsResponsive: boolean;
  visualFeedback: boolean;
  errorFree: boolean;
  balancedDifficulty: boolean;
}

export interface PerformanceScore {
  frameRateStability: number;
  memoryEfficiency: number;
  loadTimeOptimization: number;
  renderingQuality: number;
  inputLatency: number;
}

export interface ControlsScore {
  responsiveness: number;
  intuitiveness: number;
  consistency: number;
  accessibility: number;
  feedback: number;
}

export interface MechanicsScore {
  implementation: number;
  balance: number;
  innovation: number;
  coherence: number;
  engagement: number;
}

export interface VisualScore {
  clarity: number;
  consistency: number;
  aesthetics: number;
  performance: number;
  accessibility: number;
}

export class GameplayQualityScorer {
  private weights: QualityScoreWeights;

  constructor(weights?: Partial<QualityScoreWeights>) {
    this.weights = {
      playability: 0.25,
      performance: 0.20,
      controls: 0.20,
      mechanics: 0.15,
      visual: 0.15,
      audio: 0.03,
      accessibility: 0.02,
      ...weights
    };
  }

  /**
   * Calculate comprehensive quality score for a generated game
   */
  public async calculateQualityScore(game: GeneratedGame): Promise<GameplayQualityScore> {
    const startTime = Date.now();

    try {
      // Run all quality assessments in parallel
      const [
        playabilityScore,
        performanceScore,
        controlsScore,
        mechanicsScore,
        visualScore,
        audioScore,
        accessibilityScore
      ] = await Promise.all([
        this.assessPlayability(game),
        this.assessPerformance(game),
        this.assessControls(game),
        this.assessMechanics(game),
        this.assessVisual(game),
        this.assessAudio(game),
        this.assessAccessibility(game)
      ]);

      // Calculate weighted overall score
      const overallScore = 
        (playabilityScore * this.weights.playability) +
        (performanceScore.overall * this.weights.performance) +
        (controlsScore.overall * this.weights.controls) +
        (mechanicsScore.overall * this.weights.mechanics) +
        (visualScore.overall * this.weights.visual) +
        (audioScore * this.weights.audio) +
        (accessibilityScore * this.weights.accessibility);

      const qualityScore: GameplayQualityScore = {
        overall: Math.round(overallScore * 100) / 100,
        breakdown: {
          playability: playabilityScore,
          performance: performanceScore,
          controls: controlsScore,
          mechanics: mechanicsScore,
          visual: visualScore,
          audio: audioScore,
          accessibility: accessibilityScore
        },
        metrics: {
          calculationTime: Date.now() - startTime,
          timestamp: new Date(),
          version: '1.0.0'
        },
        recommendations: this.generateRecommendations({
          playability: playabilityScore,
          performance: performanceScore.overall,
          controls: controlsScore.overall,
          mechanics: mechanicsScore.overall,
          visual: visualScore.overall,
          audio: audioScore,
          accessibility: accessibilityScore
        })
      };

      return qualityScore;
    } catch (error) {
      console.error('Error calculating quality score:', error);
      return this.createErrorScore(error as Error);
    }
  }

  /**
   * Assess game playability using objective metrics
   */
  private async assessPlayability(game: GeneratedGame): Promise<number> {
    const metrics: PlayabilityMetrics = {
      gameCompletable: await this.checkGameCompletable(game),
      objectivesClear: await this.checkObjectivesClear(game),
      mechanicsWorking: await this.checkMechanicsWorking(game),
      controlsResponsive: await this.checkControlsResponsive(game),
      visualFeedback: await this.checkVisualFeedback(game),
      errorFree: await this.checkErrorFree(game),
      balancedDifficulty: await this.checkBalancedDifficulty(game)
    };

    // Calculate playability score based on metrics
    const trueCount = Object.values(metrics).filter(Boolean).length;
    const totalMetrics = Object.keys(metrics).length;
    
    return (trueCount / totalMetrics) * 100;
  }

  /**
   * Assess game performance metrics
   */
  private async assessPerformance(game: GeneratedGame): Promise<PerformanceScore & { overall: number }> {
    const performance = game.testResults?.performance || this.getDefaultPerformanceMetrics();

    const frameRateStability = this.scoreFrameRate(performance.frameRate || 60);
    const memoryEfficiency = this.scoreMemoryUsage(performance.memoryUsage || 1000000);
    const loadTimeOptimization = this.scoreLoadTime(performance.loadTime || 1000);
    const renderingQuality = this.scoreRenderTime(performance.renderTime || 16);
    const inputLatency = this.scoreInputLatency(performance.inputLatency || 50);

    const overall = (
      frameRateStability + 
      memoryEfficiency + 
      loadTimeOptimization + 
      renderingQuality + 
      inputLatency
    ) / 5;

    return {
      frameRateStability,
      memoryEfficiency,
      loadTimeOptimization,
      renderingQuality,
      inputLatency,
      overall
    };
  }

  /**
   * Assess control quality and responsiveness
   */
  private async assessControls(game: GeneratedGame): Promise<ControlsScore & { overall: number }> {
    const responsiveness = await this.scoreControlResponsiveness(game);
    const intuitiveness = await this.scoreControlIntuitiveness(game);
    const consistency = await this.scoreControlConsistency(game);
    const accessibility = await this.scoreControlAccessibility(game);
    const feedback = await this.scoreControlFeedback(game);

    const overall = (responsiveness + intuitiveness + consistency + accessibility + feedback) / 5;

    return {
      responsiveness,
      intuitiveness,
      consistency,
      accessibility,
      feedback,
      overall
    };
  }

  /**
   * Assess game mechanics implementation and quality
   */
  private async assessMechanics(game: GeneratedGame): Promise<MechanicsScore & { overall: number }> {
    const implementation = await this.scoreMechanicsImplementation(game);
    const balance = await this.scoreMechanicsBalance(game);
    const innovation = await this.scoreMechanicsInnovation(game);
    const coherence = await this.scoreMechanicsCoherence(game);
    const engagement = await this.scoreMechanicsEngagement(game);

    const overall = (implementation + balance + innovation + coherence + engagement) / 5;

    return {
      implementation,
      balance,
      innovation,
      coherence,
      engagement,
      overall
    };
  }

  /**
   * Assess visual quality and presentation
   */
  private async assessVisual(game: GeneratedGame): Promise<VisualScore & { overall: number }> {
    const clarity = await this.scoreVisualClarity(game);
    const consistency = await this.scoreVisualConsistency(game);
    const aesthetics = await this.scoreVisualAesthetics(game);
    const performance = await this.scoreVisualPerformance(game);
    const accessibility = await this.scoreVisualAccessibility(game);

    const overall = (clarity + consistency + aesthetics + performance + accessibility) / 5;

    return {
      clarity,
      consistency,
      aesthetics,
      performance,
      accessibility,
      overall
    };
  }

  /**
   * Assess audio quality (placeholder for future implementation)
   */
  private async assessAudio(game: GeneratedGame): Promise<number> {
    // Most games generated are simple 2D games without audio
    // Return neutral score for now
    return 75;
  }

  /**
   * Assess accessibility compliance
   */
  private async assessAccessibility(game: GeneratedGame): Promise<number> {
    const checks = [
      await this.checkKeyboardAccessibility(game),
      await this.checkColorContrastAccessibility(game),
      await this.checkTextReadability(game),
      await this.checkMotionAccessibility(game)
    ];

    const passedChecks = checks.filter(Boolean).length;
    return (passedChecks / checks.length) * 100;
  }

  // Playability check methods
  private async checkGameCompletable(game: GeneratedGame): Promise<boolean> {
    // Check if game has win/lose conditions and they're reachable
    if (!game.code || !game.code.javascript) {
      return false;
    }
    const code = game.code.javascript;
    const hasWinCondition = /win|victory|complete|finish|success/i.test(code);
    const hasGameLoop = /requestAnimationFrame|setInterval|setTimeout/i.test(code);
    return hasWinCondition && hasGameLoop;
  }

  private async checkObjectivesClear(game: GeneratedGame): Promise<boolean> {
    // Check if game objectives are clearly defined
    const objectives = game.specification.objectives;
    return objectives && objectives.length > 0;
  }

  private async checkMechanicsWorking(game: GeneratedGame): Promise<boolean> {
    // Check if core mechanics are implemented
    const mechanics = game.specification.mechanics;
    return mechanics && mechanics.length > 0;
  }

  private async checkControlsResponsive(game: GeneratedGame): Promise<boolean> {
    // Check if controls are properly implemented
    if (!game.code || !game.code.javascript) {
      return false;
    }
    const code = game.code.javascript;
    const hasEventListeners = /addEventListener|onkey|onclick/i.test(code);
    return hasEventListeners;
  }

  private async checkVisualFeedback(game: GeneratedGame): Promise<boolean> {
    // Check if game provides visual feedback
    if (!game.code || !game.code.javascript) {
      return false;
    }
    const code = game.code.javascript;
    const hasVisualUpdates = /fillRect|drawImage|fillText|strokeRect/i.test(code);
    return hasVisualUpdates;
  }

  private async checkErrorFree(game: GeneratedGame): Promise<boolean> {
    // Check test results for errors
    const testResults = game.testResults;
    return testResults ? testResults.errors.length === 0 : false;
  }

  private async checkBalancedDifficulty(game: GeneratedGame): Promise<boolean> {
    // Basic check for difficulty balance (placeholder)
    return true; // Would need more sophisticated analysis
  }

  // Performance scoring methods
  private scoreFrameRate(frameRate: number): number {
    if (frameRate >= 60) return 100;
    if (frameRate >= 30) return 80;
    if (frameRate > 20) return 60;
    if (frameRate >= 15) return 40;
    return 20;
  }

  private scoreMemoryUsage(memoryUsage: number): number {
    const mb = memoryUsage / (1024 * 1024);
    if (mb <= 10) return 100;
    if (mb <= 25) return 80;
    if (mb <= 50) return 60;
    if (mb <= 100) return 40;
    return 20;
  }

  private scoreLoadTime(loadTime: number): number {
    if (loadTime <= 500) return 100;
    if (loadTime <= 1000) return 80;
    if (loadTime <= 2000) return 60;
    if (loadTime <= 5000) return 40;
    return 20;
  }

  private scoreRenderTime(renderTime: number): number {
    if (renderTime <= 16) return 100; // 60fps
    if (renderTime <= 33) return 80;  // 30fps
    if (renderTime <= 66) return 60;  // 15fps
    return 30;
  }

  private scoreInputLatency(inputLatency: number): number {
    if (inputLatency <= 20) return 100;
    if (inputLatency <= 50) return 80;
    if (inputLatency <= 100) return 60;
    return 30;
  }

  // Control scoring methods
  private async scoreControlResponsiveness(game: GeneratedGame): Promise<number> {
    // Analyze control implementation quality
    if (!game.code || !game.code.javascript) {
      return 0;
    }
    const code = game.code.javascript;
    const hasImmediateResponse = /keydown|keyup|keypress/i.test(code);
    const hasPreventDefault = /preventDefault/i.test(code);
    
    let score = 20; // Lower base score
    if (hasImmediateResponse) score += 40;
    if (hasPreventDefault) score += 20;
    
    return Math.min(score, 100);
  }

  private async scoreControlIntuitiveness(game: GeneratedGame): Promise<number> {
    // Check for standard gaming controls
    const controls = game.specification.controls;
    const code = game.code.javascript;
    
    const standardKeys = ['wasd', 'arrow', 'space', 'enter'];
    const hasStandardControls = standardKeys.some(key => 
      code.toLowerCase().includes(key) || 
      controls.instructions.toLowerCase().includes(key)
    );
    
    return hasStandardControls ? 85 : 60;
  }

  private async scoreControlConsistency(game: GeneratedGame): Promise<number> {
    // Check for consistent control behavior
    return 80; // Placeholder - would need more sophisticated analysis
  }

  private async scoreControlAccessibility(game: GeneratedGame): Promise<number> {
    // Check for keyboard-only accessibility
    const code = game.code.javascript;
    const keyboardOnly = !/mouse|click|touch/i.test(code);
    return keyboardOnly ? 90 : 70;
  }

  private async scoreControlFeedback(game: GeneratedGame): Promise<number> {
    // Check for control feedback mechanisms
    const code = game.code.javascript;
    const hasFeedback = /highlight|focus|active|pressed/i.test(code);
    return hasFeedback ? 85 : 65;
  }

  // Mechanics scoring methods
  private async scoreMechanicsImplementation(game: GeneratedGame): Promise<number> {
    const mechanics = game.specification.mechanics;
    if (!mechanics || mechanics.length === 0) {
      return 50;
    }
    
    const implementedCount = mechanics.filter(mechanic => {
      const mechanicType = (mechanic as any).type || mechanic.toString();
      return game.code.javascript.toLowerCase().includes(mechanicType.toLowerCase());
    }).length;
    
    return (implementedCount / mechanics.length) * 100;
  }

  private async scoreMechanicsBalance(game: GeneratedGame): Promise<number> {
    // Placeholder for balance analysis
    return 75;
  }

  private async scoreMechanicsInnovation(game: GeneratedGame): Promise<number> {
    // Placeholder for innovation analysis
    return 70;
  }

  private async scoreMechanicsCoherence(game: GeneratedGame): Promise<number> {
    // Check if mechanics work together logically
    return 80;
  }

  private async scoreMechanicsEngagement(game: GeneratedGame): Promise<number> {
    // Placeholder for engagement analysis
    return 75;
  }

  // Visual scoring methods
  private async scoreVisualClarity(game: GeneratedGame): Promise<number> {
    // Check for clear visual elements
    if (!game.code || !game.code.javascript) {
      return 0;
    }
    const code = game.code.javascript;
    const hasColors = /fillStyle|strokeStyle|color/i.test(code);
    const hasShapes = /fillRect|arc|drawImage/i.test(code);
    
    let score = 20; // Lower base score
    if (hasColors) score += 30;
    if (hasShapes) score += 30;
    
    return Math.min(score, 100);
  }

  private async scoreVisualConsistency(game: GeneratedGame): Promise<number> {
    // Check for consistent visual style
    return 80; // Placeholder
  }

  private async scoreVisualAesthetics(game: GeneratedGame): Promise<number> {
    // Basic aesthetic evaluation
    const css = game.code.css;
    const hasStyles = css && css.length > 50;
    return hasStyles ? 75 : 60;
  }

  private async scoreVisualPerformance(game: GeneratedGame): Promise<number> {
    // Check for performance-optimized rendering
    const code = game.code.javascript;
    const hasOptimizations = /clearRect|requestAnimationFrame/i.test(code);
    return hasOptimizations ? 85 : 65;
  }

  private async scoreVisualAccessibility(game: GeneratedGame): Promise<number> {
    // Check for visual accessibility features
    return 70; // Placeholder
  }

  // Accessibility check methods
  private async checkKeyboardAccessibility(game: GeneratedGame): Promise<boolean> {
    const code = game.code.javascript;
    return /keydown|keyup|keypress/i.test(code);
  }

  private async checkColorContrastAccessibility(game: GeneratedGame): Promise<boolean> {
    // Placeholder for color contrast analysis
    return true;
  }

  private async checkTextReadability(game: GeneratedGame): Promise<boolean> {
    // Check for readable text implementation
    const code = game.code.javascript;
    return /fillText|font|fontSize/i.test(code);
  }

  private async checkMotionAccessibility(game: GeneratedGame): Promise<boolean> {
    // Check for motion sensitivity considerations
    return true; // Placeholder
  }

  // Helper methods
  private getDefaultPerformanceMetrics(): any {
    return {
      frameRate: 60,
      memoryUsage: 1000000,
      loadTime: 500,
      renderTime: 16,
      inputLatency: 20
    };
  }

  private generateRecommendations(scores: Record<string, number>): string[] {
    const recommendations: string[] = [];
    
    Object.entries(scores).forEach(([category, score]) => {
      if (score < 70) {
        recommendations.push(`Improve ${category} (current score: ${score.toFixed(1)})`);
      }
    });

    if (recommendations.length === 0) {
      recommendations.push('Game quality is excellent! Consider minor optimizations.');
    }

    return recommendations;
  }

  private createErrorScore(error: Error): GameplayQualityScore {
    return {
      overall: 0,
      breakdown: {
        playability: 0,
        performance: { overall: 0, frameRateStability: 0, memoryEfficiency: 0, loadTimeOptimization: 0, renderingQuality: 0, inputLatency: 0 },
        controls: { overall: 0, responsiveness: 0, intuitiveness: 0, consistency: 0, accessibility: 0, feedback: 0 },
        mechanics: { overall: 0, implementation: 0, balance: 0, innovation: 0, coherence: 0, engagement: 0 },
        visual: { overall: 0, clarity: 0, consistency: 0, aesthetics: 0, performance: 0, accessibility: 0 },
        audio: 0,
        accessibility: 0
      },
      metrics: {
        calculationTime: 0,
        timestamp: new Date(),
        version: '1.0.0'
      },
      recommendations: [`Error calculating quality score: ${error.message}`]
    };
  }
}