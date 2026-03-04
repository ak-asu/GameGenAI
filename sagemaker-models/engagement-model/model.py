#!/usr/bin/env python3
"""
Dummy model file for SageMaker compatibility
This file ensures the model directory structure is valid
"""

# This is a placeholder model file to satisfy SageMaker's model loading requirements
# The actual logic is in inference.py

MODEL_VERSION = "1.0.0"
MODEL_TYPE = "rule_based_engagement_prediction"

def get_model_info():
    return {
        "version": MODEL_VERSION,
        "type": MODEL_TYPE,
        "description": "User engagement prediction using feature-based analysis"
    }