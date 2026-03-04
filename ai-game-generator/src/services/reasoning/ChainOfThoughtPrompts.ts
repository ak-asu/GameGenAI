// Chain-of-Thought Prompting Templates for Transparent Reasoning
// Requirement 11.1: Implement chain-of-thought prompting templates for transparent reasoning

export interface ChainOfThoughtStep {
  step: number;
  question: string;
  reasoning: string;
  conclusion: string;
  confidence: number;
}

export interface ChainOfThoughtResult {
  prompt: string;
  steps: ChainOfThoughtStep[];
  finalAnswer: any;
  overallConfidence: number;
  reasoningPath: string;
}

export class ChainOfThoughtPrompts {
  /**
   * Game Design Chain-of-Thought Template
   */
  static gameDesignTemplate(userPrompt: string): string {
    return `
You are an expert game designer. Use step-by-step reasoning to create a game design.

User Request: "${userPrompt}"

Please think through this step by step:

Step 1: Understanding the Request
- What type of game is the user asking for?
- What are the key requirements or constraints?
- What genre or style seems most appropriate?

Step 2: Core Mechanics Analysis
- What would be the primary game mechanic?
- How would the player interact with the game?
- What makes this game engaging and fun?

Step 3: Technical Feasibility
- Can this be implemented as a 2D browser game?
- What technical challenges might arise?
- How complex should the implementation be?

Step 4: Design Decisions
- What specific features should be included?
- What should be simplified or omitted?
- How can we ensure good user experience?

Step 5: Final Design
- Summarize the complete game design
- Explain why this design addresses the user's request
- Rate your confidence in this design (1-10)

Please provide your reasoning for each step, then give the final game design.
    `;
  }

  /**
   * Code Generation Chain-of-Thought Template
   */
  static codeGenerationTemplate(gameDesign: string): string {
    return `
You are an expert game developer. Use step-by-step reasoning to generate game code.

Game Design: "${gameDesign}"

Please think through this step by step:

Step 1: Architecture Planning
- What HTML structure is needed?
- What CSS styling will be required?
- How should the JavaScript be organized?

Step 2: Core Systems Design
- What are the main game objects/entities?
- How will the game loop be structured?
- What event handlers are needed?

Step 3: Implementation Strategy
- What should be implemented first?
- How can we ensure good performance?
- What error handling is needed?

Step 4: Code Quality Considerations
- How can we make the code maintainable?
- What best practices should be followed?
- How can we optimize for browser compatibility?

Step 5: Final Implementation
- Generate the complete, working code
- Explain key implementation decisions
- Rate your confidence in the code quality (1-10)

Please provide your reasoning for each step, then generate the complete HTML/CSS/JavaScript code.
    `;
  }

  /**
   * Error Analysis Chain-of-Thought Template
   */
  static errorAnalysisTemplate(error: string, context: string): string {
    return `
You are an expert debugger. Use step-by-step reasoning to analyze and fix this error.

Error: "${error}"
Context: "${context}"

Please think through this step by step:

Step 1: Error Classification
- What type of error is this (syntax, runtime, logic, performance)?
- How severe is this error?
- What systems are likely affected?

Step 2: Root Cause Analysis
- What is the most likely cause of this error?
- What conditions led to this error occurring?
- Are there any related issues to consider?

Step 3: Impact Assessment
- How does this error affect the user experience?
- What functionality is broken or degraded?
- Is this error blocking or can the system continue?

Step 4: Solution Strategy
- What are the possible ways to fix this error?
- Which solution is most appropriate and why?
- What are the risks of each approach?

Step 5: Implementation Plan
- Provide the specific fix or workaround
- Explain how to prevent similar errors
- Rate your confidence in this solution (1-10)

Please provide your reasoning for each step, then give the recommended solution.
    `;
  }

  /**
   * Quality Assessment Chain-of-Thought Template
   */
  static qualityAssessmentTemplate(gameCode: string, metrics: any): string {
    return `
You are an expert quality assessor. Use step-by-step reasoning to evaluate this game.

Game Code Length: ${gameCode.length} characters
Metrics: ${JSON.stringify(metrics, null, 2)}

Please think through this step by step:

Step 1: Code Quality Analysis
- Is the code well-structured and readable?
- Are there any obvious bugs or issues?
- Does it follow best practices?

Step 2: Functionality Assessment
- Does the game appear to be complete?
- Are all core features implemented?
- How robust is the implementation?

Step 3: Performance Evaluation
- Will this game run smoothly in browsers?
- Are there any performance bottlenecks?
- Is the code optimized appropriately?

Step 4: User Experience Review
- Is the game engaging and fun to play?
- Are the controls intuitive?
- Is the visual design appealing?

Step 5: Overall Quality Score
- Combine all factors into an overall score (0-1)
- Identify the top 3 areas for improvement
- Rate your confidence in this assessment (1-10)

Please provide your reasoning for each step, then give the quality score and recommendations.
    `;
  }

  /**
   * Decision Arbitration Chain-of-Thought Template
   */
  static decisionArbitrationTemplate(options: any[], criteria: string[], context: string): string {
    return `
You are an expert decision maker. Use step-by-step reasoning to choose the best option.

Options: ${JSON.stringify(options, null, 2)}
Criteria: ${criteria.join(', ')}
Context: "${context}"

Please think through this step by step:

Step 1: Criteria Analysis
- Which criteria are most important for this decision?
- How should each criterion be weighted?
- Are there any conflicting requirements?

Step 2: Option Evaluation
- How does each option perform against each criterion?
- What are the strengths and weaknesses of each option?
- Are there any deal-breakers or must-haves?

Step 3: Trade-off Analysis
- What trade-offs are involved in each choice?
- Which compromises are acceptable?
- How do the options compare overall?

Step 4: Risk Assessment
- What are the risks associated with each option?
- Which option has the best risk/reward ratio?
- How can risks be mitigated?

Step 5: Final Decision
- Which option is the best choice and why?
- What makes this option superior to the alternatives?
- Rate your confidence in this decision (1-10)

Please provide your reasoning for each step, then recommend the best option.
    `;
  }

  /**
   * Process a chain-of-thought response and extract structured reasoning
   */
  static parseChainOfThoughtResponse(response: string): ChainOfThoughtResult {
    const steps: ChainOfThoughtStep[] = [];
    const lines = response.split('\n');
    let currentStep: Partial<ChainOfThoughtStep> = {};
    let stepNumber = 0;
    let finalAnswer = '';
    let overallConfidence = 0.8; // Default confidence

    for (const line of lines) {
      const trimmed = line.trim();
      
      // Detect step headers
      const stepMatch = trimmed.match(/^Step (\d+):/);
      if (stepMatch) {
        // Save previous step if it exists
        if (currentStep.step) {
          steps.push(currentStep as ChainOfThoughtStep);
        }
        
        stepNumber = parseInt(stepMatch[1]);
        currentStep = {
          step: stepNumber,
          question: trimmed.replace(/^Step \d+:\s*/, ''),
          reasoning: '',
          conclusion: '',
          confidence: 0.8
        };
        continue;
      }

      // Extract confidence ratings
      const confidenceMatch = trimmed.match(/confidence.*?(\d+(?:\.\d+)?)/i);
      if (confidenceMatch) {
        const confidence = parseFloat(confidenceMatch[1]);
        overallConfidence = confidence > 10 ? confidence / 10 : confidence;
        if (currentStep.step) {
          currentStep.confidence = overallConfidence;
        }
      }

      // Accumulate reasoning text
      if (currentStep.step && trimmed && !trimmed.startsWith('Step')) {
        if (trimmed.toLowerCase().includes('final') || 
            trimmed.toLowerCase().includes('conclusion') ||
            trimmed.toLowerCase().includes('answer')) {
          currentStep.conclusion += trimmed + ' ';
          finalAnswer += trimmed + ' ';
        } else {
          currentStep.reasoning += trimmed + ' ';
        }
      }
    }

    // Add the last step
    if (currentStep.step) {
      steps.push(currentStep as ChainOfThoughtStep);
    }

    // Generate reasoning path summary
    const reasoningPath = steps
      .map(step => `${step.step}. ${step.question}: ${step.conclusion.substring(0, 100)}...`)
      .join(' → ');

    return {
      prompt: response.substring(0, 200) + '...',
      steps,
      finalAnswer: finalAnswer.trim() || response.substring(response.length - 200),
      overallConfidence,
      reasoningPath
    };
  }

  /**
   * Generate a transparency explanation from chain-of-thought result
   */
  static generateTransparencyExplanation(result: ChainOfThoughtResult): string {
    let explanation = `Decision-Making Process:\n\n`;
    
    result.steps.forEach((step) => {
      explanation += `Step ${step.step}: ${step.question}\n`;
      explanation += `Reasoning: ${step.reasoning.trim()}\n`;
      explanation += `Conclusion: ${step.conclusion.trim()}\n`;
      explanation += `Confidence: ${(step.confidence * 100).toFixed(1)}%\n\n`;
    });

    explanation += `Final Decision: ${result.finalAnswer}\n`;
    explanation += `Overall Confidence: ${(result.overallConfidence * 100).toFixed(1)}%\n`;
    explanation += `Reasoning Path: ${result.reasoningPath}\n`;

    return explanation;
  }

  /**
   * Create a custom chain-of-thought template
   */
  static createCustomTemplate(
    domain: string,
    steps: string[],
    context: string
  ): string {
    let template = `You are an expert in ${domain}. Use step-by-step reasoning to solve this problem.\n\n`;
    template += `Context: "${context}"\n\n`;
    template += `Please think through this step by step:\n\n`;

    steps.forEach((step, index) => {
      template += `Step ${index + 1}: ${step}\n`;
    });

    template += `\nStep ${steps.length + 1}: Final Decision\n`;
    template += `- Provide your final answer or recommendation\n`;
    template += `- Explain why this is the best solution\n`;
    template += `- Rate your confidence in this decision (1-10)\n\n`;
    template += `Please provide your reasoning for each step, then give your final recommendation.`;

    return template;
  }
}

export default ChainOfThoughtPrompts;