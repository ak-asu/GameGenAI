import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { bedrockRuntimeClient, BEDROCK_MODELS } from '../../config/aws-config';
import type { 
  PromptAgent as IPromptAgent, 
  BaseAgent 
} from '../../types/agent-models';
import type { 
  GamePrompt, 
  GameSpecification,
  GameMechanic,
  ControlScheme,
  AestheticStyle,
  GameObjective,
  TechnicalConstraint
} from '../../types/game-models';
import type { ConversationFlow } from '../../types/session-models';

export class PromptAgent implements IPromptAgent {
  public readonly agentId: string;
  public readonly version: string;
  public readonly model: string;
  public status: BaseAgent['status'] = 'idle';

  private client: BedrockRuntimeClient;

  constructor(agentId: string = 'prompt-agent-001') {
    this.agentId = agentId;
    this.version = '1.0.0';
    this.model = BEDROCK_MODELS.NOVA_PRO;
    this.client = bedrockRuntimeClient;
  }

  async parsePrompt(input: string): Promise<GamePrompt> {
    this.status = 'processing';
    
    try {
      const systemPrompt = `You are a game prompt parser. Extract game elements from user input and determine if clarification is needed.

Analyze the input and extract:
- gameType: The type/genre of game (e.g., "platformer", "shooter", "puzzle")
- mechanics: Core gameplay mechanics (e.g., ["jumping", "shooting", "collecting"])
- aesthetics: Visual style or theme (e.g., "retro pixel art", "space theme")
- controls: Input methods mentioned (e.g., ["arrow keys", "spacebar"])
- rules: Game rules or objectives (e.g., ["avoid enemies", "collect coins"])

Determine if clarification is needed based on:
- Missing essential game elements
- Vague or ambiguous descriptions
- Incomplete mechanics or objectives

Respond with a JSON object matching this structure:
{
  "extractedElements": {
    "gameType": "string or undefined",
    "mechanics": ["array of strings or undefined"],
    "aesthetics": "string or undefined", 
    "controls": ["array of strings or undefined"],
    "rules": ["array of strings or undefined"]
  },
  "clarificationNeeded": boolean
}`;

      const userPrompt = `Parse this game prompt: "${input}"`;

      const response = await this.invokeModel(systemPrompt, userPrompt);
      const parsed = JSON.parse(response);

      const gamePrompt: GamePrompt = {
        userInput: input,
        extractedElements: parsed.extractedElements,
        clarificationNeeded: parsed.clarificationNeeded
      };

      this.status = 'idle';
      return gamePrompt;
    } catch (error) {
      this.status = 'error';
      console.error('Error parsing prompt:', error);
      
      // Fallback parsing
      return {
        userInput: input,
        extractedElements: this.fallbackParse(input),
        clarificationNeeded: true
      };
    }
  }

  async clarifyRequirements(prompt: GamePrompt): Promise<ConversationFlow> {
    this.status = 'processing';

    try {
      const systemPrompt = `You are a game design assistant helping clarify game requirements. Based on the extracted elements, generate specific questions to fill gaps.

Current extracted elements:
- Game Type: ${prompt.extractedElements.gameType || 'Not specified'}
- Mechanics: ${prompt.extractedElements.mechanics?.join(', ') || 'Not specified'}
- Aesthetics: ${prompt.extractedElements.aesthetics || 'Not specified'}
- Controls: ${prompt.extractedElements.controls?.join(', ') || 'Not specified'}
- Rules: ${prompt.extractedElements.rules?.join(', ') || 'Not specified'}

Generate 1-3 specific questions to clarify missing or vague elements. Focus on:
1. Core gameplay mechanics if unclear
2. Win/lose conditions if missing
3. Visual style if not specified
4. Control scheme if ambiguous

Respond with JSON:
{
  "questions": ["array of specific questions"],
  "priority": "high|medium|low",
  "missingElements": ["array of missing element types"]
}`;

      const userPrompt = `Original prompt: "${prompt.userInput}"`;

      const response = await this.invokeModel(systemPrompt, userPrompt);
      const parsed = JSON.parse(response);

      const conversationFlow: ConversationFlow = {
        sessionId: `session-${Date.now()}`,
        messages: [
          {
            id: `msg-${Date.now()}`,
            role: 'user',
            content: prompt.userInput,
            timestamp: new Date()
          },
          {
            id: `msg-${Date.now() + 1}`,
            role: 'assistant',
            content: parsed.questions.join('\n\n'),
            timestamp: new Date(),
            metadata: {
              type: 'clarification',
              priority: parsed.priority,
              missingElements: parsed.missingElements
            }
          }
        ],
        context: {
          currentPrompt: prompt,
          clarificationStage: 'initial',
          extractedElements: prompt.extractedElements
        },
        status: 'awaiting_response'
      };

      this.status = 'idle';
      return conversationFlow;
    } catch (error) {
      this.status = 'error';
      console.error('Error generating clarification:', error);
      throw new Error('Failed to generate clarification questions');
    }
  }

  async extractGameSpec(conversation: ConversationFlow): Promise<GameSpecification> {
    this.status = 'processing';

    try {
      const systemPrompt = `You are a game specification generator. Based on the conversation history, create a complete game specification.

Generate a comprehensive game specification with:
1. Title: Creative game name
2. Genre: Specific game genre
3. Mechanics: Detailed gameplay mechanics with implementation hints
4. Controls: Complete control scheme with key bindings
5. Aesthetics: Visual style with color palette and theme
6. Objectives: Clear win/lose conditions and scoring
7. Constraints: Technical limitations for 2D browser games

Respond with JSON matching this structure:
{
  "title": "string",
  "genre": "string",
  "mechanics": [
    {
      "name": "string",
      "description": "string", 
      "implementation": "string"
    }
  ],
  "controls": {
    "primary": [
      {
        "key": "string",
        "action": "string",
        "description": "string"
      }
    ],
    "instructions": "string"
  },
  "aesthetics": {
    "theme": "string",
    "colorPalette": ["array of hex colors"],
    "visualStyle": "pixel|geometric|minimal|retro",
    "animations": boolean
  },
  "objectives": [
    {
      "type": "score|survival|collection|puzzle|race",
      "description": "string",
      "winCondition": "string",
      "loseCondition": "string"
    }
  ],
  "constraints": [
    {
      "maxCanvasSize": {"width": number, "height": number},
      "maxFrameRate": number,
      "browserCompatibility": ["array of browsers"],
      "performanceTarget": "string"
    }
  ]
}`;

      const conversationHistory = conversation.messages
        .map(msg => `${msg.role}: ${msg.content}`)
        .join('\n');

      const userPrompt = `Conversation history:\n${conversationHistory}\n\nGenerate complete game specification.`;

      const response = await this.invokeModel(systemPrompt, userPrompt);
      const parsed = JSON.parse(response);

      // Transform the parsed response to match our interfaces
      const gameSpec: GameSpecification = {
        title: parsed.title,
        genre: parsed.genre,
        mechanics: parsed.mechanics as GameMechanic[],
        controls: parsed.controls as ControlScheme,
        aesthetics: parsed.aesthetics as AestheticStyle,
        objectives: parsed.objectives as GameObjective[],
        constraints: parsed.constraints as TechnicalConstraint[]
      };

      this.status = 'idle';
      return gameSpec;
    } catch (error) {
      this.status = 'error';
      console.error('Error extracting game specification:', error);
      throw new Error('Failed to extract game specification');
    }
  }

  /**
   * Updates conversation flow with new user response and maintains context
   */
  async updateConversationFlow(
    conversation: ConversationFlow, 
    userResponse: string
  ): Promise<ConversationFlow> {
    const newMessage = {
      id: `msg-${Date.now()}`,
      role: 'user' as const,
      content: userResponse,
      timestamp: new Date()
    };

    const updatedConversation: ConversationFlow = {
      ...conversation,
      messages: [...conversation.messages, newMessage],
      context: {
        ...conversation.context,
        clarificationStage: 'follow_up'
      }
    };

    // Check if we have enough information to proceed
    const hasEnoughInfo = await this.assessCompleteness(updatedConversation);
    
    if (hasEnoughInfo) {
      updatedConversation.status = 'completed';
    } else {
      // Generate follow-up questions if needed
      const followUp = await this.clarifyRequirements({
        userInput: userResponse,
        extractedElements: conversation.context.extractedElements || {},
        clarificationNeeded: true
      });
      
      updatedConversation.messages.push(...followUp.messages.slice(1));
      updatedConversation.status = 'awaiting_response';
    }

    return updatedConversation;
  }

  /**
   * Assesses if the conversation has enough information to generate a complete game spec
   */
  private async assessCompleteness(conversation: ConversationFlow): Promise<boolean> {
    try {
      const systemPrompt = `Assess if this conversation contains enough information to create a complete game specification.

Required elements:
- Game type/genre
- Core mechanics
- Control scheme
- Basic objectives/rules

Respond with JSON: {"complete": boolean, "missingElements": ["array of missing elements"]}`;

      const conversationHistory = conversation.messages
        .map(msg => `${msg.role}: ${msg.content}`)
        .join('\n');

      const response = await this.invokeModel(systemPrompt, conversationHistory);
      const parsed = JSON.parse(response);
      
      return parsed.complete;
    } catch (error) {
      console.error('Error assessing conversation completeness:', error);
      // Default to requiring more information if assessment fails
      return false;
    }
  }

  private async invokeModel(systemPrompt: string, userPrompt: string): Promise<string> {
    const command = new InvokeModelCommand({
      modelId: this.model,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user', 
            content: userPrompt
          }
        ],
        max_tokens: 4000,
        temperature: 0.7,
        top_p: 0.9
      })
    });

    const response = await this.client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    return responseBody.content[0].text;
  }

  private fallbackParse(input: string): GamePrompt['extractedElements'] {
    const lowerInput = input.toLowerCase();
    
    // Simple keyword-based extraction as fallback
    const gameTypes = ['platformer', 'shooter', 'puzzle', 'maze', 'racing', 'arcade'];
    const mechanics = ['jump', 'shoot', 'collect', 'avoid', 'move', 'run'];
    const controls = ['arrow keys', 'arrow key', 'wasd', 'spacebar', 'mouse'];
    
    const extractedGameType = gameTypes.find(type => lowerInput.includes(type));
    const extractedMechanics = mechanics.filter(mechanic => lowerInput.includes(mechanic));
    const extractedControls = controls.filter(control => lowerInput.includes(control));
    
    return {
      gameType: extractedGameType,
      mechanics: extractedMechanics.length > 0 ? extractedMechanics : undefined,
      aesthetics: undefined,
      controls: extractedControls.length > 0 ? extractedControls : undefined,
      rules: undefined
    };
  }
}