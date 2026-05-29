# GameGenAI

**Describe a game in plain English. Play it in seconds.**

GameGenAI is a full-stack web platform that converts a natural language prompt into a fully playable 2D browser game using a coordinated pipeline of AWS AI agents. A chat interface accepts the prompt; the game appears in a live canvas next to it.

---

## Overview

Users describe the game they want ("make a space shooter where asteroids split in two") and a five-stage AI pipeline handles the rest: parsing intent, architecting the design, writing HTML5/Canvas/JavaScript, running automated tests, and deploying runtime monitoring — all without human intervention. Errors detected after the game loads trigger hot-patch attempts from a Runtime Monitor Agent before the user ever sees a crash.

The system is aimed at developers, students, and hobbyists who want playable game prototypes quickly, and at engineers interested in agentic AI systems on AWS.

---

## Preview

**Type a prompt and hit send**

![Prompt entered with active send button](docs/screenshots/app-typing-prompt.png)

**Amazon Q Assistant — contextual quick-help panel**

![Amazon Q expanded with quick-help actions](docs/screenshots/app-amazon-q.png)

> The game canvas (right panel) populates with a fully playable HTML5 game once the AWS backend pipeline completes. Screenshots above show the frontend running locally without AWS credentials — the canvas fills when the backend is deployed.

---

## Highlights

- **Prompt → playable game in one step.** The full pipeline — intent parsing, game design, code generation, testing, monitoring setup — runs autonomously from a single natural-language input.
- **Five-agent pipeline with iterative self-debugging.** An `IterativeDebugger` loops the Test/Debug Agent and Code Generation Agent up to five times, applying targeted patches until tests pass or a fallback strategy takes over.
- **Hot-patch runtime recovery.** A dedicated `RuntimeMonitorAgent` (powered by Amazon Nova Lite) watches the live game for JS errors, frame-rate drops, and memory leaks, and attempts on-the-fly code patches without a full restart.
- **Real-time WebSocket progress.** Each agent step streams a progress message to the frontend. The UI shows which stage is running and falls back to HTTP polling if the socket is unavailable.
- **Reasoning transparency.** A `ReasoningTransparency` panel surfaces the agent's chain-of-thought for each generation, making the decision process inspectable.
- **Infrastructure as code.** The entire AWS backend — Lambda functions, API Gateway (REST + WebSocket), DynamoDB, S3, CloudWatch — is defined with AWS CDK and deployable with a single command.

---

## Use Cases

| Use Case | User | Outcome |
|---|---|---|
| Rapid game prototyping | Indie developer / student | Playable prototype from a concept description in under 2 minutes |
| Game design exploration | Designer | Compare multiple game mechanics without writing code |
| Learning AI agent patterns | Engineer | Working reference for multi-agent orchestration on AWS Bedrock |
| AWS services demo / hackathon | Technical presenter | Live end-to-end demo of Bedrock, Lambda, CDK, and WebSockets |

---

## Features

### Game Generation
- Natural language prompt → complete HTML5/Canvas/JavaScript game
- Supports platformers, top-down shooters, puzzle games, racing games, and classic arcade mechanics
- Clarification dialogue when the prompt is ambiguous

### Agent Pipeline
- **Prompt Agent** — parses intent, extracts genre/mechanics/controls/rules
- **Game Design Agent** — expands spec into a full technical design (entity list, game loop, key bindings, canvas dimensions)
- **Code Generation Agent** — produces self-contained HTML/CSS/JS; up to 5 retry-and-fix iterations via `IterativeDebugger`
- **Test/Debug Agent** — runs syntax checks, simulates gameplay via Puppeteer, scores playability
- **Runtime Monitor Agent** — watches the live game for JS exceptions, FPS drops (<30), and memory leaks (>100 MB); generates and applies code patches

### Frontend
- Split-panel UI: conversation on the left, sandboxed game canvas on the right
- Live WebSocket connection status indicator; HTTP fallback
- `ReasoningTransparency` panel showing the agent's reasoning chain
- Amazon Q integration for contextual code suggestions
- SageMaker quality score display for generated games
- Session persistence via React Context + localStorage
- `ErrorBoundary` wrapping every panel; graceful degradation on generation failure

### Observability
- Structured CloudWatch logging per agent step
- CloudWatch custom metrics (step duration, workflow errors, retry counts)
- AWS X-Ray tracing via Lambda Powertools
- `AutonomousMonitoringDashboard` and `DataProcessingDashboard` components

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend framework | React 19 + TypeScript 5.8 | UI components and session state |
| Build tool | Vite 7 | Dev server and production build |
| Backend infrastructure | AWS CDK 2 (TypeScript) | Infrastructure as code |
| Serverless compute | AWS Lambda | Agent execution (one function per agent type) |
| AI models | Amazon Bedrock — Nova Pro v1 / Nova Lite v1 | Prompt parsing, design, code generation, monitoring |
| API layer | AWS API Gateway (REST + WebSocket) | HTTP endpoints and real-time agent progress |
| Session storage | Amazon DynamoDB (on-demand) | Persistent session state and agent outputs |
| Asset storage | Amazon S3 (versioned) | Game HTML artifacts |
| ML quality scoring | Amazon SageMaker Runtime | Post-generation game quality assessment |
| Data pipeline | AWS Glue | ETL and analytics jobs |
| Observability | Amazon CloudWatch + AWS X-Ray | Logs, metrics, traces |
| AI assistant | Amazon Q Business | Contextual suggestions in the chat UI |
| Browser automation (tests) | Puppeteer | Headless game testing inside Lambda |
| Testing (unit/integration) | Vitest + Testing Library | Frontend and backend unit tests |

---

## Architecture

### High-Level System

```mermaid
graph TB
    User[Browser UI] -->|WebSocket / HTTP| APIGW[API Gateway]
    APIGW -->|invoke| Orch[Agent Orchestrator Lambda]

    Orch --> PA[Prompt Agent]
    Orch --> GDA[Game Design Agent]
    Orch --> CGA[Code Generation Agent]
    Orch --> TDA[Test / Debug Agent]
    Orch --> RMA[Runtime Monitor Agent]

    PA & GDA & CGA --> Bedrock[Amazon Bedrock\nNova Pro v1]
    TDA & RMA --> BedrockLite[Amazon Bedrock\nNova Lite v1]

    TDA --> Puppeteer[Headless Browser\nPuppeteer]
    Orch --> DDB[(DynamoDB\nSessions)]
    CGA --> S3[(S3\nGame Assets)]
    RMA --> APIGW
    Orch --> CW[CloudWatch\nLogs + Metrics]
```

### Agent Pipeline (request lifecycle)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Frontend
    participant O as Orchestrator
    participant PA as Prompt Agent
    participant GDA as Design Agent
    participant CGA as Code Agent
    participant TDA as Test Agent
    participant RMA as Monitor Agent

    U->>UI: "make a space shooter"
    UI->>O: generateGame(prompt, sessionId)
    O-->>UI: progress: "Analyzing prompt..."
    O->>PA: parse prompt
    PA-->>O: GamePrompt (structured)
    O-->>UI: progress: "Generating design..."
    O->>GDA: expand spec
    GDA-->>O: DetailedGameDesign
    O-->>UI: progress: "Generating code..."
    O->>CGA: generate HTML5/JS
    CGA-->>O: GameCode v1
    O-->>UI: progress: "Testing..."
    O->>TDA: run tests (up to 5 iterations)
    TDA-->>CGA: bug report → fix → retest
    TDA-->>O: TestResult (passed)
    O-->>UI: gameGenerated (playable)
    O->>RMA: start live monitoring
    RMA-->>UI: hot-patch on runtime error
```

### Error Recovery

```mermaid
graph LR
    E[Error Detected] --> C{Classify}
    C -->|syntax| AF[Auto-fix + retry]
    C -->|runtime| HP[Hot-patch via RMA]
    C -->|logic| RD[Redesign via TDA loop]
    C -->|performance| OPT[Optimize code]
    AF & HP & RD & OPT --> V{Validate}
    V -->|pass| D[Deploy fixed game]
    V -->|fail| FB[Fallback strategy]
```

---

## How It Works

1. **Prompt analysis** — The Prompt Agent calls Amazon Nova Pro to extract game type, mechanics, controls, aesthetics, and rules. It asks clarifying questions when the input is underspecified.
2. **Game design** — The Design Agent expands the structured prompt into a complete technical design: entity list, game-loop spec, canvas size, frame rate, key bindings, and game-state transitions.
3. **Code generation** — The Code Generation Agent generates a single self-contained HTML file with inline CSS and JavaScript. Temperature is set low (0.2) to prioritize correctness over creativity.
4. **Iterative testing** — The `IterativeDebugger` drives a test→analyze→patch loop (up to 5 iterations). The Test Agent uses Puppeteer for headless execution and produces a playability score.
5. **Live delivery** — Once tests pass, the Orchestrator sends the game via WebSocket (`gameGenerated` action) and the frontend renders it in a sandboxed `<iframe>`/canvas.
6. **Runtime monitoring** — The Runtime Monitor Agent listens for JS errors and performance alerts from the live game. When thresholds are exceeded, it generates a code patch and delivers it as a `hotPatch` WebSocket message.

---

## Setup

### Prerequisites

- Node.js 18+
- AWS CLI configured with permissions for Bedrock, Lambda, DynamoDB, S3, API Gateway, SageMaker, CloudWatch
- AWS CDK 2 (`npm install -g aws-cdk`)

### 1. Clone and install

```bash
git clone <repo-url>
cd GameGenAI-main
```

### 2. Configure environment (frontend)

```bash
cd ai-game-generator
cp .env.example .env
```

Edit `.env`:

```env
AWS_REGION=us-east-1
NOVA_PRO_MODEL_ID=amazon.nova-pro-v1:0
NOVA_LITE_MODEL_ID=amazon.nova-lite-v1:0
VITE_API_BASE_URL=https://<your-api-gateway-url>/api
VITE_WS_URL=wss://<your-websocket-url>
S3_BUCKET_NAME=ai-game-generator-assets
```

### 3. Deploy backend infrastructure

```bash
cd ai-game-generator/backend
npm install
npm run build        # compile TypeScript + copy Lambda assets
npm run deploy       # cdk deploy --all
```

### 4. Run the frontend locally

```bash
cd ai-game-generator
npm install
npm run dev
```

Open `http://localhost:5173`.

### 5. Run tests

```bash
# Frontend unit tests
npm test

# Backend unit tests
cd backend && npm test

# Full integration suite (requires AWS credentials)
npm run test:integration
```

### Build for production

```bash
npm run build        # outputs to dist/
```

---

## Usage

1. Open the app. A session is created automatically.
2. Type a game description in the chat panel, e.g.:

   > *"A side-scrolling platformer where a robot collects gears and avoids electric hazards. Arrow keys to move, Space to jump."*

3. Watch the agent progress bar advance through: Analyzing → Designing → Coding → Testing → Ready.
4. The game appears in the right panel. Click to focus it and use the controls described by the assistant.
5. If the game misbehaves at runtime, the monitor agent attempts an automatic fix; the assistant notifies you in chat.

---

## Key Decisions

| Decision | Rationale | Tradeoff |
|---|---|---|
| Five sequential agents instead of one large prompt | Each agent is optimized for a single task, enabling targeted retries and independent fallback strategies | Higher latency; more moving parts to debug |
| Amazon Nova Pro for generation, Nova Lite for monitoring | Nova Lite is cheaper and faster for lightweight classification tasks (error type, patch application) | Two model integrations to maintain |
| WebSocket + HTTP fallback | Real-time progress is essential UX; HTTP fallback prevents hard failure in restricted networks | Added complexity in `WebSocketClient` |
| AWS CDK (not Terraform) | CDK keeps infrastructure and Lambda code in the same TypeScript repo, enabling type-safe references | CDK bootstrap required; less Terraform ecosystem tooling |
| DynamoDB on-demand billing | Session volume is unpredictable; no capacity planning needed | Potentially higher cost at sustained high throughput |
| Self-contained single-file game output | Games can be embedded in any `<iframe>` without external dependencies | Limits what libraries the code agent can use |
| Iterative debug loop (max 5 passes) | Bounds cost and latency while giving the model multiple chances to self-correct | Complex games may still fail after 5 passes |

---

## Innovation / Notable Work

**Agentic self-healing loop.** The `IterativeDebugger` class drives a full test-analyze-patch cycle purely through model calls — no hand-authored fix rules. The Code Generation Agent receives structured `ErrorAnalysis` objects and produces targeted `CodePatch` objects, keeping fixes surgical rather than regenerating the whole file.

**Runtime hot-patching.** The Runtime Monitor Agent runs a continuous monitoring session after game delivery. When a JS exception crosses threshold, it invokes Nova Lite to generate a minimal patch, then delivers it over the same WebSocket connection that delivered the original game — without a full reload.

**Reasoning transparency.** Unlike most AI generation tools, GameGenAI exposes the agent's reasoning chain to the user via the `ReasoningTransparency` component. This is backed by `DynamoDBDecisionStorage` and `MultiAgentArbitration` services, making the generation auditable.

**Full IaC backend.** Every AWS resource — Lambdas, API Gateway routes and stages, DynamoDB table (with PITR), S3 bucket (versioned), IAM roles with least-privilege Bedrock policies — is expressed as a CDK stack, deployable from a single `cdk deploy --all`.

---

## Potential Metrics to Track

| Metric | Why It Matters |
|---|---|
| First-playable-game latency (p50/p95) | Core product promise; directly measures pipeline efficiency |
| Debug iterations per game (average) | Indicates code-generation quality; high average signals model tuning opportunity |
| Hot-patch success rate | Measures Runtime Monitor Agent effectiveness |
| Test pass rate on first iteration | Tracks improvement in code agent output quality over time |
| WebSocket vs. HTTP fallback ratio | Signals infrastructure reliability |

---

## Quality

- **TypeScript strict mode** across frontend and backend (`tsconfig` with strict flags)
- **ESLint** with `eslint-plugin-react-hooks` and `eslint-plugin-react-refresh`
- **Vitest** test suites: unit tests, AWS integration tests (Bedrock, SageMaker, DynamoDB), stress tests, regression suite
- **Lambda Powertools** (`@aws-lambda-powertools/logger`, `metrics`, `tracer`) for structured logging, custom CloudWatch metrics, and X-Ray tracing
- **Error boundaries** at every major UI surface; graceful degradation on agent failure
- **DynamoDB point-in-time recovery** enabled on the sessions table

---

## Roadmap / Ideas

- **Streaming code output** — stream token-by-token code generation into the canvas so users see the game being "drawn" in real time
- **Game version history** — expose the session's `generatedGames` array in the UI so users can replay and compare previous versions
- **Multiplayer scaffolding** — add a WebSocket relay option to the code agent's prompt template, enabling simple two-player games
- **Fine-tuned code model** — collect successful game code from S3 to fine-tune Nova or a smaller model specifically on HTML5/Canvas game patterns
- **Prompt gallery** — a browsable library of working prompts with preview thumbnails, lowering the barrier for new users

---

## About

GameGenAI was built to explore what an end-to-end AI pipeline looks like when each stage is a purpose-built agent rather than a single monolithic prompt. The domain (browser games) was chosen because the output is immediately verifiable — you can play it — making it a strong testbed for measuring agentic code-generation quality and self-correction capability.
