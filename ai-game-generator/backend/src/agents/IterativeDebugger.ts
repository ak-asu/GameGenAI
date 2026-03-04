import { TestDebugAgent } from './TestDebugAgent';
import { GameCode, TestResult, GameError, ErrorAnalysis, CodePatch } from './types';

export interface DebugSession {
  sessionId: string;
  gameCode: GameCode;
  iterations: DebugIteration[];
  maxIterations: number;
  currentIteration: number;
  status: 'running' | 'completed' | 'failed' | 'max_iterations_reached';
  finalResult?: TestResult;
}

export interface DebugIteration {
  iteration: number;
  testResult: TestResult;
  errorAnalyses: ErrorAnalysis[];
  patches: CodePatch[];
  patchedCode?: GameCode;
  timestamp: Date;
}

export interface CodeGenerationAgent {
  fixBugs(code: GameCode, errors: TestResult[]): Promise<GameCode>;
}

export class IterativeDebugger {
  private testAgent: TestDebugAgent;
  private maxIterations: number;
  private debugSessions: Map<string, DebugSession> = new Map();

  constructor(testAgent: TestDebugAgent, maxIterations: number = 5) {
    this.testAgent = testAgent;
    this.maxIterations = maxIterations;
  }

  async startDebugSession(
    sessionId: string,
    initialGameCode: GameCode,
    codeGenerationAgent: CodeGenerationAgent
  ): Promise<DebugSession> {
    const session: DebugSession = {
      sessionId,
      gameCode: initialGameCode,
      iterations: [],
      maxIterations: this.maxIterations,
      currentIteration: 0,
      status: 'running'
    };

    this.debugSessions.set(sessionId, session);

    try {
      await this.runDebugLoop(session, codeGenerationAgent);
    } catch (error) {
      console.error(`Debug session ${sessionId} failed:`, error);
      session.status = 'failed';
    }

    return session;
  }

  private async runDebugLoop(
    session: DebugSession,
    codeGenerationAgent: CodeGenerationAgent
  ): Promise<void> {
    let currentCode = session.gameCode;

    while (session.currentIteration < session.maxIterations && session.status === 'running') {
      session.currentIteration++;
      
      console.log(`Debug iteration ${session.currentIteration} for session ${session.sessionId}`);

      // Run tests on current code
      const testResult = await this.testAgent.runTests(currentCode);
      
      // Analyze errors
      const errorAnalyses = await this.testAgent.detectErrors(testResult.errors);
      
      // Generate patches for critical and high severity errors
      const criticalErrors = testResult.errors.filter(
        e => e.severity === 'critical' || e.severity === 'high'
      );
      
      const patches: CodePatch[] = [];
      for (const error of criticalErrors) {
        const errorPatches = await this.testAgent.generateFix(error, currentCode);
        patches.push(...errorPatches);
      }

      // Create iteration record
      const iteration: DebugIteration = {
        iteration: session.currentIteration,
        testResult,
        errorAnalyses,
        patches,
        timestamp: new Date()
      };

      // Check if we're done (no critical errors)
      if (criticalErrors.length === 0) {
        session.status = 'completed';
        session.finalResult = testResult;
        iteration.patchedCode = currentCode;
        session.iterations.push(iteration);
        break;
      }

      // Apply patches or use code generation agent for fixes
      let patchedCode: GameCode;
      
      if (patches.length > 0) {
        patchedCode = this.applyPatches(currentCode, patches);
      } else {
        // Fallback to code generation agent
        patchedCode = await codeGenerationAgent.fixBugs(currentCode, [testResult]);
      }

      iteration.patchedCode = patchedCode;
      session.iterations.push(iteration);

      // Update current code for next iteration
      currentCode = patchedCode;
      session.gameCode = patchedCode;

      // Check for improvement
      if (!this.hasImproved(session)) {
        console.log(`No improvement detected in session ${session.sessionId}, stopping`);
        session.status = 'completed';
        session.finalResult = testResult;
        break;
      }
    }

    // Check if we hit max iterations
    if (session.currentIteration >= session.maxIterations && session.status === 'running') {
      session.status = 'max_iterations_reached';
      session.finalResult = session.iterations[session.iterations.length - 1]?.testResult;
    }
  }

  private applyPatches(gameCode: GameCode, patches: CodePatch[]): GameCode {
    let patchedCode = { ...gameCode };

    // Sort patches by location (reverse order to avoid offset issues)
    const sortedPatches = patches.sort((a, b) => b.location.startLine - a.location.startLine);

    for (const patch of sortedPatches) {
      try {
        patchedCode = this.applySinglePatch(patchedCode, patch);
      } catch (error) {
        console.error('Failed to apply patch:', patch, error);
      }
    }

    return patchedCode;
  }

  private applySinglePatch(gameCode: GameCode, patch: CodePatch): GameCode {
    const result = { ...gameCode };

    // Determine which file to patch based on the patch content
    let targetContent = '';
    let targetFile = 'javascript';

    if (patch.originalCode.includes('<') && patch.originalCode.includes('>')) {
      targetContent = gameCode.html;
      targetFile = 'html';
    } else if (patch.originalCode.includes('{') && patch.originalCode.includes('}') && 
               (patch.originalCode.includes(':') || patch.originalCode.includes('px'))) {
      targetContent = gameCode.css;
      targetFile = 'css';
    } else {
      targetContent = gameCode.javascript;
      targetFile = 'javascript';
    }

    const lines = targetContent.split('\n');

    switch (patch.type) {
      case 'replace':
        // Replace lines from startLine to endLine
        const beforeLines = lines.slice(0, patch.location.startLine - 1);
        const afterLines = lines.slice(patch.location.endLine);
        const newLines = patch.newCode.split('\n');
        const patchedLines = [...beforeLines, ...newLines, ...afterLines];
        
        if (targetFile === 'html') {
          result.html = patchedLines.join('\n');
        } else if (targetFile === 'css') {
          result.css = patchedLines.join('\n');
        } else {
          result.javascript = patchedLines.join('\n');
        }
        break;

      case 'insert':
        // Insert new code at specified line
        const insertBeforeLines = lines.slice(0, patch.location.startLine - 1);
        const insertAfterLines = lines.slice(patch.location.startLine - 1);
        const insertNewLines = patch.newCode.split('\n');
        const insertedLines = [...insertBeforeLines, ...insertNewLines, ...insertAfterLines];
        
        if (targetFile === 'html') {
          result.html = insertedLines.join('\n');
        } else if (targetFile === 'css') {
          result.css = insertedLines.join('\n');
        } else {
          result.javascript = insertedLines.join('\n');
        }
        break;

      case 'delete':
        // Delete lines from startLine to endLine
        const deleteBeforeLines = lines.slice(0, patch.location.startLine - 1);
        const deleteAfterLines = lines.slice(patch.location.endLine);
        const deletedLines = [...deleteBeforeLines, ...deleteAfterLines];
        
        if (targetFile === 'html') {
          result.html = deletedLines.join('\n');
        } else if (targetFile === 'css') {
          result.css = deletedLines.join('\n');
        } else {
          result.javascript = deletedLines.join('\n');
        }
        break;
    }

    return result;
  }

  private hasImproved(session: DebugSession): boolean {
    if (session.iterations.length < 2) {
      return true; // First iteration, assume improvement
    }

    const currentIteration = session.iterations[session.iterations.length - 1];
    const previousIteration = session.iterations[session.iterations.length - 2];

    // Compare playability scores
    const currentScore = currentIteration.testResult.playabilityScore;
    const previousScore = previousIteration.testResult.playabilityScore;

    // Compare error counts
    const currentCriticalErrors = currentIteration.testResult.errors.filter(
      e => e.severity === 'critical' || e.severity === 'high'
    ).length;
    const previousCriticalErrors = previousIteration.testResult.errors.filter(
      e => e.severity === 'critical' || e.severity === 'high'
    ).length;

    // Improvement if score increased or critical errors decreased
    return currentScore > previousScore || currentCriticalErrors < previousCriticalErrors;
  }

  getDebugSession(sessionId: string): DebugSession | undefined {
    return this.debugSessions.get(sessionId);
  }

  getAllDebugSessions(): DebugSession[] {
    return Array.from(this.debugSessions.values());
  }

  async cleanupSession(sessionId: string): Promise<void> {
    this.debugSessions.delete(sessionId);
  }

  async generateDebugReport(sessionId: string): Promise<DebugReport> {
    const session = this.debugSessions.get(sessionId);
    if (!session) {
      throw new Error(`Debug session ${sessionId} not found`);
    }

    const report: DebugReport = {
      sessionId,
      status: session.status,
      totalIterations: session.iterations.length,
      maxIterations: session.maxIterations,
      startTime: session.iterations[0]?.timestamp,
      endTime: session.iterations[session.iterations.length - 1]?.timestamp,
      initialScore: session.iterations[0]?.testResult.playabilityScore || 0,
      finalScore: session.finalResult?.playabilityScore || 0,
      totalErrors: {
        initial: session.iterations[0]?.testResult.errors.length || 0,
        final: session.finalResult?.errors.length || 0
      },
      criticalErrors: {
        initial: session.iterations[0]?.testResult.errors.filter(e => e.severity === 'critical').length || 0,
        final: session.finalResult?.errors.filter(e => e.severity === 'critical').length || 0
      },
      improvements: this.calculateImprovements(session),
      iterations: session.iterations.map(iter => ({
        iteration: iter.iteration,
        score: iter.testResult.playabilityScore,
        errorCount: iter.testResult.errors.length,
        criticalErrorCount: iter.testResult.errors.filter(e => e.severity === 'critical').length,
        patchesApplied: iter.patches.length,
        timestamp: iter.timestamp
      }))
    };

    return report;
  }

  private calculateImprovements(session: DebugSession): DebugImprovement[] {
    const improvements: DebugImprovement[] = [];

    for (let i = 1; i < session.iterations.length; i++) {
      const current = session.iterations[i];
      const previous = session.iterations[i - 1];

      const scoreImprovement = current.testResult.playabilityScore - previous.testResult.playabilityScore;
      const errorReduction = previous.testResult.errors.length - current.testResult.errors.length;

      if (scoreImprovement > 0 || errorReduction > 0) {
        improvements.push({
          iteration: current.iteration,
          scoreImprovement,
          errorReduction,
          fixesApplied: current.patches.map(p => p.description)
        });
      }
    }

    return improvements;
  }
}

export interface DebugReport {
  sessionId: string;
  status: string;
  totalIterations: number;
  maxIterations: number;
  startTime?: Date;
  endTime?: Date;
  initialScore: number;
  finalScore: number;
  totalErrors: {
    initial: number;
    final: number;
  };
  criticalErrors: {
    initial: number;
    final: number;
  };
  improvements: DebugImprovement[];
  iterations: IterationSummary[];
}

export interface DebugImprovement {
  iteration: number;
  scoreImprovement: number;
  errorReduction: number;
  fixesApplied: string[];
}

export interface IterationSummary {
  iteration: number;
  score: number;
  errorCount: number;
  criticalErrorCount: number;
  patchesApplied: number;
  timestamp: Date;
}