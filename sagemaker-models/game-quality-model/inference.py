#!/usr/bin/env python3
"""
Game Quality Assessment Model Inference Script for SageMaker
This script provides a pre-built model for assessing game code quality
"""

import json
import logging
import os
import re
from typing import Dict, List, Any

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class GameQualityAssessment:
    """Game quality assessment model using rule-based analysis"""
    
    def __init__(self):
        self.quality_weights = {
            'code_structure': 0.25,
            'game_features': 0.30,
            'performance_indicators': 0.20,
            'error_handling': 0.15,
            'code_quality': 0.10
        }
        
    def assess_code_structure(self, code: str) -> float:
        """Assess code structure and organization"""
        score = 0.5  # Base score
        
        # Function/class organization
        if 'function' in code or '=>' in code:
            score += 0.2
        if 'class' in code:
            score += 0.2
        if re.search(r'const\s+\w+\s*=', code) or re.search(r'let\s+\w+\s*=', code):
            score += 0.1
            
        return min(score, 1.0)
    
    def assess_game_features(self, code: str) -> float:
        """Assess game-specific features and mechanics"""
        features = []
        code_lower = code.lower()
        
        # Core game features
        if 'canvas' in code_lower:
            features.append('rendering')
        if 'requestanimationframe' in code_lower:
            features.append('animation')
        if 'addeventlistener' in code_lower:
            features.append('input')
        if 'collision' in code_lower:
            features.append('collision')
        if 'score' in code_lower:
            features.append('scoring')
        if 'level' in code_lower:
            features.append('progression')
        if 'sound' in code_lower or 'audio' in code_lower:
            features.append('audio')
        if 'sprite' in code_lower or 'image' in code_lower:
            features.append('graphics')
        if 'physics' in code_lower:
            features.append('physics')
        if 'ai' in code_lower or 'enemy' in code_lower:
            features.append('ai')
            
        # Score based on feature count
        feature_score = min(len(features) * 0.1, 1.0)
        return feature_score
    
    def assess_performance_indicators(self, code: str) -> float:
        """Assess performance-related code patterns"""
        score = 0.6  # Base score
        
        # Good performance patterns
        if 'requestAnimationFrame' in code:
            score += 0.2
        if 'clearRect' in code:
            score += 0.1
        if 'beginPath' in code:
            score += 0.1
            
        # Performance concerns
        nested_loops = len(re.findall(r'for\s*\([^)]*\)\s*{[^}]*for\s*\(', code))
        if nested_loops > 0:
            score -= nested_loops * 0.1
            
        # Excessive DOM queries
        dom_queries = len(re.findall(r'getElementById|querySelector', code))
        if dom_queries > 5:
            score -= 0.1
            
        return max(min(score, 1.0), 0.0)
    
    def assess_error_handling(self, code: str) -> float:
        """Assess error handling and robustness"""
        score = 0.3  # Base score
        
        if 'try' in code and 'catch' in code:
            score += 0.4
        if 'null' in code or 'undefined' in code:
            score += 0.2
        if '!=' in code or '!==' in code:
            score += 0.1
            
        return min(score, 1.0)
    
    def assess_code_quality(self, code: str) -> float:
        """Assess general code quality indicators"""
        score = 0.5  # Base score
        
        # Good practices
        if '//' in code or '/*' in code:  # Comments
            score += 0.2
        if not 'console.log' in code:  # No debug logs
            score += 0.1
        if 'const' in code or 'let' in code:  # Modern JS
            score += 0.2
            
        return min(score, 1.0)
    
    def generate_recommendations(self, code: str, scores: Dict[str, float]) -> List[str]:
        """Generate improvement recommendations based on assessment"""
        recommendations = []
        code_lower = code.lower()
        
        if scores['code_structure'] < 0.6:
            recommendations.append("Organize code into functions or classes for better structure")
            
        if scores['game_features'] < 0.5:
            recommendations.append("Add more game mechanics like collision detection, scoring, or audio")
            
        if scores['performance_indicators'] < 0.6:
            recommendations.append("Optimize rendering performance with requestAnimationFrame and efficient drawing")
            
        if scores['error_handling'] < 0.5:
            recommendations.append("Add error handling with try-catch blocks and null checks")
            
        if scores['code_quality'] < 0.6:
            recommendations.append("Improve code quality with comments and modern JavaScript practices")
            
        # Specific recommendations
        if 'requestanimationframe' not in code_lower:
            recommendations.append("Use requestAnimationFrame for smooth animations")
            
        if 'collision' not in code_lower and 'canvas' in code_lower:
            recommendations.append("Consider adding collision detection for interactive gameplay")
            
        if 'sound' not in code_lower and 'audio' not in code_lower:
            recommendations.append("Add sound effects to enhance user experience")
            
        return recommendations[:5]  # Return top 5 recommendations
    
    def predict_performance_metrics(self, code: str) -> Dict[str, float]:
        """Predict performance metrics based on code analysis"""
        code_complexity = len(code) / 1000
        loop_count = len(re.findall(r'for\s*\(|while\s*\(', code))
        dom_operations = len(re.findall(r'getElementById|querySelector|createElement', code))
        
        predicted_fps = max(30, min(60, 60 - (code_complexity * 5) - (loop_count * 3) - (dom_operations * 2)))
        memory_usage = min(100, max(10, 20 + (code_complexity * 10) + (loop_count * 2) + (dom_operations * 3)))
        load_time = max(0.5, 1 + (code_complexity * 0.5) + (len(code) / 10000))
        
        return {
            'predicted_fps': round(predicted_fps, 1),
            'memory_usage': round(memory_usage, 1),
            'load_time': round(load_time, 2)
        }
    
    def detect_bugs(self, code: str) -> List[Dict[str, Any]]:
        """Detect potential bugs in the code"""
        bugs = []
        
        # Runtime error risks
        if 'getElementById' in code and 'null' not in code:
            bugs.append({
                'type': 'runtime',
                'confidence': 0.7,
                'location': 'DOM element access',
                'suggestion': 'Add null checks for DOM elements'
            })
            
        # Memory leak risks
        if 'setInterval' in code and 'clearInterval' not in code:
            bugs.append({
                'type': 'performance',
                'confidence': 0.8,
                'location': 'Timer management',
                'suggestion': 'Clear intervals to prevent memory leaks'
            })
            
        # Performance issues
        if re.search(r'for\s*\([^)]*\)\s*{[^}]*for\s*\(', code):
            bugs.append({
                'type': 'performance',
                'confidence': 0.6,
                'location': 'Nested loops',
                'suggestion': 'Optimize nested loops for better performance'
            })
            
        # Security concerns
        if 'eval(' in code:
            bugs.append({
                'type': 'security',
                'confidence': 0.9,
                'location': 'Code evaluation',
                'suggestion': 'Avoid using eval() for security reasons'
            })
            
        return bugs
    
    def assess_quality(self, code: str, metrics: Dict[str, Any]) -> Dict[str, Any]:
        """Main quality assessment method"""
        try:
            # Calculate individual scores
            scores = {
                'code_structure': self.assess_code_structure(code),
                'game_features': self.assess_game_features(code),
                'performance_indicators': self.assess_performance_indicators(code),
                'error_handling': self.assess_error_handling(code),
                'code_quality': self.assess_code_quality(code)
            }
            
            # Calculate weighted overall score
            overall_score = sum(scores[key] * self.quality_weights[key] for key in scores)
            
            # Generate recommendations and predictions
            recommendations = self.generate_recommendations(code, scores)
            performance_metrics = self.predict_performance_metrics(code)
            bug_predictions = self.detect_bugs(code)
            
            return {
                'quality_score': round(overall_score, 3),
                'component_scores': scores,
                'recommendations': recommendations,
                'performance_metrics': performance_metrics,
                'bug_predictions': bug_predictions,
                'metadata': {
                    'code_length': len(code),
                    'complexity': metrics.get('complexity', 'medium'),
                    'timestamp': metrics.get('timestamp'),
                    'features_detected': len(re.findall(r'canvas|animation|collision|score|level|sound|audio', code.lower()))
                }
            }
            
        except Exception as e:
            logger.error(f"Error in quality assessment: {str(e)}")
            return {
                'quality_score': 0.5,
                'recommendations': ['Unable to assess code quality due to processing error'],
                'performance_metrics': {'predicted_fps': 60, 'memory_usage': 50, 'load_time': 2.0},
                'bug_predictions': [],
                'error': str(e)
            }

# Global model instance
model = GameQualityAssessment()

def model_fn(model_dir):
    """Load the model (no-op for rule-based model)"""
    return model

def input_fn(request_body, request_content_type):
    """Parse input data"""
    if request_content_type == 'application/json':
        input_data = json.loads(request_body)
        return input_data
    else:
        raise ValueError(f"Unsupported content type: {request_content_type}")

def predict_fn(input_data, model):
    """Make prediction using the model"""
    try:
        code = input_data.get('code', '')
        metrics = input_data.get('metrics', {})
        
        if not code:
            raise ValueError("No code provided for assessment")
            
        result = model.assess_quality(code, metrics)
        return result
        
    except Exception as e:
        logger.error(f"Prediction error: {str(e)}")
        return {
            'quality_score': 0.5,
            'recommendations': [f'Error in assessment: {str(e)}'],
            'performance_metrics': {'predicted_fps': 60, 'memory_usage': 50, 'load_time': 2.0},
            'bug_predictions': []
        }

def output_fn(prediction, content_type):
    """Format the output"""
    if content_type == 'application/json':
        return json.dumps(prediction)
    else:
        raise ValueError(f"Unsupported content type: {content_type}")

# For local testing
if __name__ == "__main__":
    # Test the model with sample code
    test_code = """
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    
    function gameLoop() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // Game logic here
        requestAnimationFrame(gameLoop);
    }
    
    gameLoop();
    """
    
    test_input = {
        'code': test_code,
        'metrics': {
            'complexity': 'medium',
            'timestamp': '2024-01-01T00:00:00Z'
        }
    }
    
    result = predict_fn(test_input, model)
    print(json.dumps(result, indent=2))