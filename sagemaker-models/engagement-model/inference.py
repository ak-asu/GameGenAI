#!/usr/bin/env python3
"""
User Engagement Prediction Model Inference Script for SageMaker
This script provides a pre-built model for predicting user engagement with games
"""

import json
import logging
import os
from typing import Dict, List, Any

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class EngagementPredictor:
    """User engagement prediction model using feature-based analysis"""
    
    def __init__(self):
        self.feature_weights = {
            'game_complexity': 0.20,
            'interactivity': 0.25,
            'visual_appeal': 0.20,
            'audio_elements': 0.15,
            'game_mechanics': 0.20
        }
        
        self.user_history_weights = {
            'experience_level': 0.30,
            'genre_preference': 0.25,
            'play_patterns': 0.25,
            'skill_level': 0.20
        }
        
        # Game type engagement multipliers
        self.game_type_multipliers = {
            'platformer': 1.2,
            'shooter': 1.1,
            'puzzle': 1.0,
            'strategy': 1.3,
            'rpg': 1.4,
            'arcade': 1.0,
            'adventure': 1.2,
            'racing': 1.1,
            'sports': 0.9,
            'simulation': 1.1,
            'casual': 0.8,
            'action': 1.2
        }
    
    def assess_game_complexity(self, complexity: str) -> float:
        """Assess engagement based on game complexity"""
        complexity_scores = {
            'simple': 0.6,
            'medium': 0.8,
            'complex': 0.9
        }
        return complexity_scores.get(complexity.lower(), 0.7)
    
    def assess_interactivity(self, interactivity_score: int) -> float:
        """Assess engagement based on interactivity level (0-10)"""
        # Normalize to 0-1 scale with optimal range around 6-8
        normalized = min(interactivity_score / 10.0, 1.0)
        
        # Apply engagement curve (peak around 0.7-0.8)
        if normalized < 0.3:
            return normalized * 0.5  # Low interactivity is less engaging
        elif normalized <= 0.8:
            return 0.15 + (normalized * 0.85)  # Sweet spot
        else:
            return 1.0 - (normalized - 0.8) * 0.3  # Too much can be overwhelming
    
    def assess_visual_appeal(self, visual_elements: int) -> float:
        """Assess engagement based on visual elements count"""
        # Diminishing returns after certain point
        if visual_elements == 0:
            return 0.2
        elif visual_elements <= 3:
            return 0.4 + (visual_elements * 0.15)
        elif visual_elements <= 6:
            return 0.85 + ((visual_elements - 3) * 0.05)
        else:
            return 1.0
    
    def assess_audio_elements(self, audio_elements: int) -> float:
        """Assess engagement based on audio elements"""
        if audio_elements == 0:
            return 0.3
        elif audio_elements == 1:
            return 0.6
        elif audio_elements <= 3:
            return 0.8
        else:
            return 1.0
    
    def assess_game_mechanics(self, mechanics: List[str]) -> float:
        """Assess engagement based on game mechanics variety"""
        if not mechanics:
            return 0.3
        
        # Base score for having mechanics
        score = 0.4
        
        # Bonus for variety (diminishing returns)
        mechanic_count = len(mechanics)
        if mechanic_count <= 3:
            score += mechanic_count * 0.15
        else:
            score += 0.45 + ((mechanic_count - 3) * 0.05)
        
        # Bonus for engaging mechanics
        engaging_mechanics = {
            'scoring', 'levels', 'power-ups', 'enemies', 'obstacles',
            'collision', 'physics', 'ai', 'multiplayer', 'achievements',
            'progression', 'customization', 'exploration'
        }
        
        engaging_count = sum(1 for mechanic in mechanics if mechanic.lower() in engaging_mechanics)
        score += engaging_count * 0.05
        
        return min(score, 1.0)
    
    def assess_user_experience_level(self, previous_games: int, skill_level: str) -> float:
        """Assess user experience impact on engagement"""
        # Experience level scoring
        if previous_games == 0:
            experience_score = 0.5  # New users need simpler games
        elif previous_games <= 5:
            experience_score = 0.7
        elif previous_games <= 15:
            experience_score = 0.9
        else:
            experience_score = 1.0
        
        # Skill level adjustment
        skill_multipliers = {
            'beginner': 0.8,
            'intermediate': 1.0,
            'advanced': 1.2,
            'expert': 1.1  # Experts might want more challenge
        }
        
        skill_multiplier = skill_multipliers.get(skill_level.lower(), 1.0)
        return min(experience_score * skill_multiplier, 1.0)
    
    def assess_genre_preference(self, game_type: str, preferred_genres: List[str]) -> float:
        """Assess engagement based on genre preference match"""
        if not preferred_genres:
            return 0.7  # Neutral if no preferences known
        
        # Direct match
        if game_type.lower() in [genre.lower() for genre in preferred_genres]:
            return 1.0
        
        # Related genre matching
        genre_relationships = {
            'platformer': ['action', 'arcade', 'adventure'],
            'shooter': ['action', 'arcade'],
            'puzzle': ['strategy', 'casual'],
            'strategy': ['puzzle', 'simulation'],
            'rpg': ['adventure', 'strategy'],
            'racing': ['sports', 'arcade'],
            'adventure': ['rpg', 'platformer']
        }
        
        related_genres = genre_relationships.get(game_type.lower(), [])
        for preferred in preferred_genres:
            if preferred.lower() in related_genres:
                return 0.8
        
        return 0.5  # No match
    
    def assess_play_patterns(self, average_play_time: float) -> float:
        """Assess engagement based on historical play patterns"""
        # Convert seconds to minutes
        play_minutes = average_play_time / 60.0
        
        if play_minutes < 1:
            return 0.3  # Very short sessions indicate low engagement
        elif play_minutes < 5:
            return 0.6
        elif play_minutes < 15:
            return 0.9
        elif play_minutes < 30:
            return 1.0
        else:
            return 0.9  # Very long sessions might indicate addiction concerns
    
    def calculate_retention_probability(self, engagement_score: float, user_history: Dict[str, Any]) -> float:
        """Calculate probability of user returning to play again"""
        base_retention = engagement_score * 0.7  # Base retention from engagement
        
        # User history factors
        previous_games = user_history.get('previousGames', 0)
        average_play_time = user_history.get('averagePlayTime', 0)
        skill_level = user_history.get('skillLevel', 'beginner')
        
        # Experience bonus
        if previous_games > 10:
            base_retention += 0.1
        elif previous_games > 5:
            base_retention += 0.05
        
        # Play time bonus
        play_minutes = average_play_time / 60.0
        if play_minutes > 10:
            base_retention += 0.1
        elif play_minutes > 5:
            base_retention += 0.05
        
        # Skill level adjustment
        skill_adjustments = {
            'beginner': 0.0,
            'intermediate': 0.05,
            'advanced': 0.1,
            'expert': 0.05
        }
        base_retention += skill_adjustments.get(skill_level.lower(), 0.0)
        
        return min(max(base_retention, 0.1), 0.95)
    
    def generate_improvement_suggestions(self, game_features: Dict[str, Any], engagement_score: float) -> List[str]:
        """Generate suggestions to improve engagement"""
        suggestions = []
        
        # Low engagement areas
        if game_features.get('interactivity', 0) < 5:
            suggestions.append("Add more interactive elements like buttons, collectibles, or responsive controls")
        
        if game_features.get('audioElements', 0) == 0:
            suggestions.append("Include sound effects and background music to enhance immersion")
        
        if len(game_features.get('mechanics', [])) < 3:
            suggestions.append("Introduce more game mechanics like power-ups, enemies, or level progression")
        
        if game_features.get('visualElements', 0) < 3:
            suggestions.append("Enhance visual appeal with animations, particle effects, and varied graphics")
        
        # Complexity-based suggestions
        complexity = game_features.get('complexity', 'medium')
        if complexity == 'simple' and engagement_score < 0.7:
            suggestions.append("Consider adding progression systems, achievements, or unlockable content")
        elif complexity == 'complex' and engagement_score < 0.6:
            suggestions.append("Simplify some mechanics or add tutorial elements to improve accessibility")
        
        # Game type specific suggestions
        game_type = game_features.get('gameType', '').lower()
        if game_type == 'platformer' and 'jumping' not in game_features.get('mechanics', []):
            suggestions.append("Add varied jumping mechanics and platform types for better platformer experience")
        elif game_type == 'shooter' and 'enemies' not in game_features.get('mechanics', []):
            suggestions.append("Include diverse enemy types and weapon varieties")
        elif game_type == 'puzzle' and 'levels' not in game_features.get('mechanics', []):
            suggestions.append("Create multiple difficulty levels and puzzle variations")
        
        # General engagement boosters
        if engagement_score < 0.6:
            suggestions.append("Add competitive elements like leaderboards or time challenges")
            suggestions.append("Include feedback systems like score displays and achievement notifications")
        
        return suggestions[:5]  # Return top 5 suggestions
    
    def predict_engagement(self, game_features: Dict[str, Any], user_history: Dict[str, Any]) -> Dict[str, Any]:
        """Main engagement prediction method"""
        try:
            # Extract game features
            game_type = game_features.get('gameType', 'casual')
            complexity = game_features.get('complexity', 'medium')
            interactivity = game_features.get('interactivity', 5)
            visual_elements = game_features.get('visualElements', 2)
            audio_elements = game_features.get('audioElements', 0)
            mechanics = game_features.get('mechanics', [])
            
            # Calculate game feature scores
            game_scores = {
                'game_complexity': self.assess_game_complexity(complexity),
                'interactivity': self.assess_interactivity(interactivity),
                'visual_appeal': self.assess_visual_appeal(visual_elements),
                'audio_elements': self.assess_audio_elements(audio_elements),
                'game_mechanics': self.assess_game_mechanics(mechanics)
            }
            
            # Calculate weighted game engagement score
            game_engagement = sum(game_scores[key] * self.feature_weights[key] for key in game_scores)
            
            # Apply game type multiplier
            type_multiplier = self.game_type_multipliers.get(game_type.lower(), 1.0)
            game_engagement *= type_multiplier
            
            # Extract user history
            previous_games = user_history.get('previousGames', 0)
            average_play_time = user_history.get('averagePlayTime', 0)
            preferred_genres = user_history.get('preferredGenres', [])
            skill_level = user_history.get('skillLevel', 'beginner')
            
            # Calculate user history scores
            user_scores = {
                'experience_level': self.assess_user_experience_level(previous_games, skill_level),
                'genre_preference': self.assess_genre_preference(game_type, preferred_genres),
                'play_patterns': self.assess_play_patterns(average_play_time),
                'skill_level': 0.8 if skill_level.lower() in ['intermediate', 'advanced'] else 0.6
            }
            
            # Calculate weighted user engagement factor
            user_factor = sum(user_scores[key] * self.user_history_weights[key] for key in user_scores)
            
            # Combine game and user factors
            final_engagement = (game_engagement * 0.7) + (user_factor * 0.3)
            final_engagement = min(max(final_engagement, 0.1), 1.0)
            
            # Calculate retention probability
            retention_probability = self.calculate_retention_probability(final_engagement, user_history)
            
            # Generate improvement suggestions
            suggestions = self.generate_improvement_suggestions(game_features, final_engagement)
            
            return {
                'engagement_score': round(final_engagement, 3),
                'retention_probability': round(retention_probability, 3),
                'improvements': suggestions,
                'component_scores': {
                    'game_features': game_scores,
                    'user_factors': user_scores,
                    'game_engagement': round(game_engagement, 3),
                    'user_factor': round(user_factor, 3)
                },
                'metadata': {
                    'game_type': game_type,
                    'complexity': complexity,
                    'type_multiplier': type_multiplier,
                    'user_experience_level': 'experienced' if previous_games > 10 else 'new',
                    'timestamp': user_history.get('timestamp')
                }
            }
            
        except Exception as e:
            logger.error(f"Error in engagement prediction: {str(e)}")
            return {
                'engagement_score': 0.7,
                'retention_probability': 0.6,
                'improvements': ['Unable to generate personalized suggestions due to processing error'],
                'error': str(e)
            }

# Global model instance
model = EngagementPredictor()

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
        game_features = input_data.get('features', {})
        user_history = input_data.get('user_history', {})
        
        if not game_features:
            raise ValueError("No game features provided for engagement prediction")
            
        result = model.predict_engagement(game_features, user_history)
        return result
        
    except Exception as e:
        logger.error(f"Prediction error: {str(e)}")
        return {
            'engagement_score': 0.7,
            'retention_probability': 0.6,
            'improvements': [f'Error in prediction: {str(e)}']
        }

def output_fn(prediction, content_type):
    """Format the output"""
    if content_type == 'application/json':
        return json.dumps(prediction)
    else:
        raise ValueError(f"Unsupported content type: {content_type}")

# For local testing
if __name__ == "__main__":
    # Test the model with sample data
    test_features = {
        'gameType': 'platformer',
        'complexity': 'medium',
        'interactivity': 7,
        'visualElements': 4,
        'audioElements': 2,
        'mechanics': ['jumping', 'collision', 'scoring', 'enemies', 'power-ups']
    }
    
    test_user_history = {
        'previousGames': 8,
        'averagePlayTime': 420,  # 7 minutes
        'preferredGenres': ['platformer', 'action'],
        'skillLevel': 'intermediate'
    }
    
    test_input = {
        'features': test_features,
        'user_history': test_user_history
    }
    
    result = predict_fn(test_input, model)
    print(json.dumps(result, indent=2))