# Design Document

## Overview

The AI Game Generator is a web-based platform that leverages a multi-agent AI architecture to transform natural language prompts into fully playable 2D browser games. The system uses AWS Bedrock AgentCore for orchestration, Amazon Nova models for reasoning, and a suite of specialized agents that handle different aspects of game creation - from prompt interpretation to real-time error monitoring.

The platform follows a client-server architecture with a React-based frontend providing a Claude-like split interface (chat on left, game canvas on right) and a serverless AWS backend orchestrating multiple AI agents through a sophisticated pipeline.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    User[User Interface] --> API[API Gateway]
    API --> Orchestrator[Agent Orchestrator<br/>AWS AgentCore]
    
    Orchestrator --> PA[Prompt Agent]
    Orchestrator --> GDA[Game Design Agent]
    Orchestrator --> CGA[Code Generation Agent]
    Orchestrator --> TDA[Test/Debug Agent]
    Orchestrator --> RMA[Runtime Monitor Agent]
    Orchestrator --> IGA[Idea Generation Agent]
    
    PA --> Bedrock[Amazon Bedrock<br/>Nova Models]
    GDA --> Bedrock
    CGA --> Bedrock
    TDA --> Bedrock
    RMA --> Bedrock
    IGA --> Bedrock
    
    CGA --> S3[S3 Storage<br/>Game Assets]
    TDA --> Sandbox[Headless Browser<br/>Testing Environment]
    RMA --> CloudWatch[CloudWatch<br/>Monitoring]
    
    Orchestrator --> Memory[AgentCore Memory<br/>Session State]
```

### Agent Pipeline Flow

```mermaid
sequenceDiagram
    participant User
    participant UI as Frontend UI
    participant Orch as Agent Orchestrator
    participant PA as Prompt Agent
    participant GDA as Game Design Agent
    participant CGA as Code Generation Agent
    participant TDA as Test/Debug Agent
    participant RMA as Runtime Monitor
    
    User->>UI: Submit game prompt
    UI->>Orch: Process game request
    Orch->>PA: Parse and clarify prompt
    PA->>User: Ask clarifying questions (if needed)
    User->>PA: Provide additional details
    PA->>Orch: Return structured game spec
    Orch->>GDA: Generate detailed game design
    GDA->>Orch: Return game mechanics & structure
    Orch->>CGA: Generate HTML5/JS code
    CGA->>Orch: Return initial game code
    Orch->>TDA: Test and validate game
    TDA->>TDA: Run automated tests
    TDA->>CGA: Report bugs (if any)
    CGA->>TDA: Return fixed code
    TDA->>Orch: Confirm game is ready
    Orch->>UI: Return playable game
    UI->>User: Display game in canvas
    RMA->>RMA: Monitor gameplay for errors
    RMA->>CGA: Auto-fix runtime issues
```

## Components and Interfaces

### Frontend Components

#### ChatInterface
- **Purpose**: Handles user input and conversation flow
- **Technology**: React with WebSocket connection for real-time updates
- **Key Features**:
  - Natural language input processing
  - Conversation history management
  - Real-time agent status updates
  - Clarifying question handling

#### GameCanvas
- **Purpose**: Displays and runs generated games
- **Technology**: HTML5 Canvas with dynamic script injection
- **Key Features**:
  - Sandboxed game execution environment
  - Keyboard event handling
  - Real-time game state monitoring
  - Error boundary protection

#### SessionManager
- **Purpose**: Manages user sessions and game history
- **Technology**: React Context with localStorage persistence
- **Key Features**:
  - Session state management
  - Game version history
  - User preference storage
  - Cross-session continuity

### Backend Services

#### Agent Orchestrator (AWS AgentCore)
- **Purpose**: Coordinates all AI agents and manages workflow
- **Technology**: AWS AgentCore with Strands Agents SDK
- **Key Features**:
  - Agent lifecycle management
  - Workflow orchestration
  - Session isolation
  - Error handling and recovery

#### API Gateway Layer
- **Purpose**: Handles HTTP requests and WebSocket connections
- **Technology**: AWS API Gateway with Lambda integration
- **Key Features**:
  - Request routing
  - Authentication and rate limiting
  - WebSocket management for real-time updates
  - CORS handling

### AI Agent Components

#### Prompt Agent
- **Model**: Amazon Nova Pro via Bedrock
- **Tools**: 
  - Natural language processing
  - Context extraction
  - Clarification dialogue management
- **Interface**: 
  ```typescript
  interface PromptAgent {
    parsePrompt(input: string): GamePrompt
    clarifyRequirements(prompt: GamePrompt): ConversationFlow
    extractGameSpec(conversation: ConversationFlow): GameSpecification
  }
  ```

#### Game Design Agent
- **Model**: Amazon Nova Pro via Bedrock
- **Tools**:
  - Game template retrieval (RAG)
  - Mechanics planning
  - Asset specification
- **Interface**:
  ```typescript
  interface GameDesignAgent {
    expandConcept(spec: GameSpecification): DetailedGameDesign
    generateRandomIdea(): GameSpecification
    optimizeForSimplicity(design: DetailedGameDesign): DetailedGameDesign
  }
  ```

#### Code Generation Agent
- **Model**: Amazon Nova Pro via Bedrock (fine-tuned on game code)
- **Tools**:
  - Code generation
  - Template system
  - Asset integration
- **Interface**:
  ```typescript
  interface CodeGenerationAgent {
    generateGame(design: DetailedGameDesign): GameCode
    fixBugs(code: GameCode, errors: TestResult[]): GameCode
    optimizePerformance(code: GameCode): GameCode
  }
  ```

#### Test/Debug Agent
- **Model**: Amazon Nova Lite via Bedrock
- **Tools**:
  - Headless browser automation
  - Automated testing framework
  - Error detection and reporting
- **Interface**:
  ```typescript
  interface TestDebugAgent {
    runTests(code: GameCode): TestResult
    simulateGameplay(code: GameCode): PlaytestResult
    validateControls(code: GameCode): ControlValidation
  }
  ```

#### Runtime Monitor Agent
- **Model**: Amazon Nova Lite via Bedrock
- **Tools**:
  - Real-time error monitoring
  - Performance tracking
  - Auto-fix capabilities
- **Interface**:
  ```typescript
  interface RuntimeMonitorAgent {
    monitorGameplay(sessionId: string): void
    detectErrors(errorLog: ErrorEvent[]): ErrorAnalysis
    generateFix(error: ErrorAnalysis): CodePatch
  }
  ```

## Data Models

### Core Data Structures

```typescript
interface GamePrompt {
  userInput: string
  extractedElements: {
    gameType?: string
    mechanics?: string[]
    aesthetics?: string
    controls?: string[]
    rules?: string[]
  }
  clarificationNeeded: boolean
}

interface GameSpecification {
  title: string
  genre: string
  mechanics: GameMechanic[]
  controls: ControlScheme
  aesthetics: AestheticStyle
  objectives: GameObjective[]
  constraints: TechnicalConstraint[]
}

interface DetailedGameDesign {
  specification: GameSpecification
  architecture: {
    gameLoop: GameLoopStructure
    entities: EntityDefinition[]
    systems: GameSystem[]
    assets: AssetRequirement[]
  }
  implementation: {
    canvasSize: { width: number, height: number }
    frameRate: number
    keyBindings: KeyBinding[]
    gameStates: GameState[]
  }
}

interface GameCode {
  html: string
  css: string
  javascript: string
  assets: AssetFile[]
  metadata: {
    version: string
    generatedAt: Date
    agentVersions: Record<string, string>
  }
}

interface TestResult {
  passed: boolean
  errors: GameError[]
  performance: PerformanceMetrics
  controlsValidation: ControlTest[]
  playabilityScore: number
}
```

### Session Management

```typescript
interface GameSession {
  sessionId: string
  userId?: string
  conversation: ConversationMessage[]
  generatedGames: GeneratedGame[]
  currentGame?: string
  preferences: UserPreferences
  createdAt: Date
  lastActivity: Date
}

interface GeneratedGame {
  gameId: string
  prompt: string
  specification: GameSpecification
  design: DetailedGameDesign
  code: GameCode
  testResults: TestResult
  playTime: number
  errorCount: number
  status: 'active' | 'archived' | 'error'
}
```

## Error Handling

### Error Categories and Responses

#### Syntax Errors
- **Detection**: Static code analysis during generation
- **Response**: Automatic retry with corrected prompt
- **Fallback**: Template-based code generation

#### Runtime Errors
- **Detection**: Real-time monitoring during gameplay
- **Response**: Hot-patch deployment without game interruption
- **Fallback**: Game state preservation and reload

#### Logic Errors
- **Detection**: Automated gameplay simulation
- **Response**: Iterative debugging with Test Agent
- **Fallback**: Simplified game mechanics

#### Performance Issues
- **Detection**: Frame rate monitoring and resource usage tracking
- **Response**: Code optimization and asset compression
- **Fallback**: Reduced visual complexity

### Error Recovery Pipeline

```mermaid
graph TD
    Error[Error Detected] --> Classify[Classify Error Type]
    Classify --> Syntax[Syntax Error]
    Classify --> Runtime[Runtime Error]
    Classify --> Logic[Logic Error]
    Classify --> Performance[Performance Issue]
    
    Syntax --> AutoFix[Automatic Code Fix]
    Runtime --> HotPatch[Hot Patch Deployment]
    Logic --> Redesign[Game Logic Redesign]
    Performance --> Optimize[Performance Optimization]
    
    AutoFix --> Validate[Validate Fix]
    HotPatch --> Validate
    Redesign --> Validate
    Optimize --> Validate
    
    Validate --> Success[Deploy Fixed Version]
    Validate --> Retry[Retry with Different Approach]
    Retry --> Fallback[Use Fallback Strategy]
```

## Testing Strategy

### Automated Testing Layers

#### Unit Testing
- **Scope**: Individual game functions and components
- **Tools**: Jest-like testing framework in headless browser
- **Coverage**: Input handling, collision detection, scoring logic

#### Integration Testing
- **Scope**: Game systems working together
- **Tools**: Puppeteer-based browser automation
- **Coverage**: Game loop, state transitions, user interactions

#### Gameplay Testing
- **Scope**: End-to-end game experience
- **Tools**: Automated player simulation
- **Coverage**: Win/lose conditions, control responsiveness, performance

#### Stress Testing
- **Scope**: Performance under various conditions
- **Tools**: Load testing with multiple concurrent games
- **Coverage**: Memory usage, frame rate stability, error recovery

### Quality Assurance Metrics

```typescript
interface QualityMetrics {
  codeQuality: {
    syntaxErrorRate: number
    codeComplexity: number
    performanceScore: number
  }
  gameplayQuality: {
    playabilityScore: number
    controlResponsiveness: number
    objectiveClarity: number
  }
  userExperience: {
    generationTime: number
    errorFrequency: number
    sessionSatisfaction: number
  }
}
```

### Continuous Monitoring

- **Real-time Performance**: CloudWatch dashboards tracking generation time, error rates, and user engagement
- **Agent Performance**: Individual agent success rates and response times
- **Game Quality**: Automated scoring of generated games based on playability metrics
- **User Feedback**: Implicit feedback through gameplay duration and explicit rating system