# AI Game Generator Documentation

This directory contains essential documentation for the AI Game Generator project.

## Quick Start

1. **[AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md)** - Complete step-by-step guide to deploy all AWS services
2. **[User Guide](USER_GUIDE.md)** - How to use the AI Game Generator application
3. **[System Admin Guide](SYSTEM_ADMIN_GUIDE.md)** - Operations, monitoring, and maintenance

## Documentation Overview

### Essential Documents

| Document | Purpose | Audience |
|----------|---------|----------|
| [AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md) | Complete AWS setup and deployment | DevOps, Developers |
| [User Guide](USER_GUIDE.md) | Application usage instructions | End Users |
| [System Admin Guide](SYSTEM_ADMIN_GUIDE.md) | Operations and maintenance | System Administrators |
| [Deployment Status](DEPLOYMENT_STATUS.md) | Current deployment status and metrics | Technical Team |
| [Game Development Guidelines](game-development-guidelines.md) | Best practices for game creation | Developers |
| [Game Templates Reference](game-templates-reference.md) | Available game templates and examples | Users, Developers |

## Getting Started

### For New Users
Start with the [User Guide](USER_GUIDE.md) to learn how to create games with natural language prompts.

### For Developers/DevOps
Follow the [AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md) for complete infrastructure setup.

### For System Administrators
Refer to the [System Admin Guide](SYSTEM_ADMIN_GUIDE.md) for operational procedures.

## Architecture Overview

The AI Game Generator uses a multi-agent architecture on AWS:

```
Frontend (React) → API Gateway → Lambda Functions → Bedrock/SageMaker
                                      ↓
                              DynamoDB + S3 Storage
```

### Key AWS Services
- **Amazon Bedrock**: AI model hosting (Nova Pro/Lite)
- **AWS Lambda**: Serverless agent orchestration
- **DynamoDB**: Session and game storage
- **SageMaker**: ML model endpoints
- **API Gateway**: REST API endpoints
- **S3**: Asset storage and frontend hosting

## Support

- **Technical Issues**: Check the [System Admin Guide](SYSTEM_ADMIN_GUIDE.md) troubleshooting section
- **Usage Questions**: Refer to the [User Guide](USER_GUIDE.md) FAQ
- **Deployment Issues**: Follow the [AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md) troubleshooting section

## Contributing

When updating documentation:
1. Keep the [AWS Deployment Guide](../AWS_DEPLOYMENT_GUIDE.md) as the single source of truth for deployment
2. Update relevant sections in user or admin guides
3. Maintain consistency across all documents
4. Test all deployment steps before updating guides

## Document Status

- ✅ **AWS Deployment Guide**: Complete and tested
- ✅ **User Guide**: Complete with examples
- ✅ **System Admin Guide**: Complete with procedures
- ✅ **Deployment Status**: Current as of latest deployment
- ✅ **Game Guidelines**: Complete with best practices
- ✅ **Templates Reference**: Complete with examples