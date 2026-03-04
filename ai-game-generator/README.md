# AI Game Generator

A web-based platform that transforms natural language prompts into fully playable 2D browser games using AWS AI services.

## Project Foundation Complete ✅

This project has been set up with:

- **React TypeScript project with Vite build system**
- **Complete TypeScript interfaces** for all data models:
  - GamePrompt, GameSpecification, DetailedGameDesign
  - GameCode, TestResult, and session management models
  - AI agent interfaces and orchestration models
- **Project structure** with frontend/backend separation
- **AWS SDK configuration** for Bedrock integration

## Project Structure

```
ai-game-generator/
├── src/                    # Frontend React application
│   ├── components/         # React components
│   ├── config/            # AWS and app configuration
│   ├── services/          # API and WebSocket clients
│   ├── types/             # TypeScript interfaces and models
│   └── utils/             # Helper functions and constants
├── backend/               # Backend infrastructure code
├── public/                # Static assets
├── tests/                 # Test files
└── dist/                  # Built application

# Root level infrastructure (consolidated)
├── terraform/             # Infrastructure as Code (Terraform)
├── lambda/                # AWS Lambda functions
├── scripts/               # Deployment and utility scripts
├── glue-scripts/          # AWS Glue ETL scripts
├── sagemaker-models/      # ML model definitions
└── docs/                  # Documentation
```

## Key Features (Planned)

- **Multi-agent AI architecture** using AWS Bedrock and Nova models
- **Real-time game generation** from natural language prompts
- **Automated testing and debugging** with error recovery
- **Claude-like split interface** (chat + game canvas)
- **Serverless AWS backend** with Lambda and API Gateway

## Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

## Quick Start

### 1. Environment Setup
```bash
# Copy environment template
cp .env.example .env

# Edit .env with your AWS credentials (see AWS_DEPLOYMENT_GUIDE.md for details)
```

### 2. Complete AWS Deployment
Follow the **[AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md)** for step-by-step infrastructure setup.

### 3. Local Development
```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

## Documentation

- **[AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md)** - Complete infrastructure setup
- **[User Guide](../docs/USER_GUIDE.md)** - How to use the application
- **[System Admin Guide](../docs/SYSTEM_ADMIN_GUIDE.md)** - Operations and maintenance
- **[Documentation Index](../docs/README.md)** - All available documentation

## Project Status

- ✅ **Frontend**: React TypeScript application with Vite
- ✅ **Backend**: AWS serverless infrastructure
- ✅ **AI Integration**: Bedrock/Nova models with multi-agent architecture
- ✅ **Infrastructure**: Terraform IaC for all AWS resources
- ✅ **Deployment**: Automated deployment scripts and validation