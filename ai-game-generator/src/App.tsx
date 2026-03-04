import { useState, useCallback, useEffect, useRef } from 'react';
import './App.css';
import { ChatInterface, GameCanvas, SessionProvider, useSession, ErrorBoundary, LoadingIndicator } from './components';
// Amazon Q Assistant is now integrated in ChatInterface
import { ReasoningTransparency } from './components/ReasoningTransparency';
import { WebSocketClient, type GameGenerationProgress } from './services/WebSocketClient';
import { getApiClient } from './services/BackendApiClient';
import { type RuntimeError, type PerformanceAlert } from './services/RuntimeMonitorClient';
import type { ConversationMessage, GameCode, GeneratedGame, GameMetrics, UserInteraction } from './types';

// Main app component wrapped with session provider
function AppContent() {
  const { 
    state, 
    addMessage, 
    addGame, 
    getCurrentGame,
    setAmazonQInsight,
    setSagemakerAnalysis,
    setReasoningChain,
    getAwsIntegrationStatus
  } = useSession();
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<GameGenerationProgress | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected' | 'error'>('disconnected');
  const [gameMetrics, setGameMetrics] = useState<GameMetrics | null>(null);
  const [currentErrors, setCurrentErrors] = useState<string[]>([]);
  const [userHistory, setUserHistory] = useState<UserInteraction[]>([]);
  
  // Service instances
  const wsClientRef = useRef<WebSocketClient | null>(null);
  const apiClientRef = useRef(getApiClient());

  // Initialize WebSocket connection
  useEffect(() => {
    if (!state.currentSession) return;

    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:3001/ws';
    const wsClient = new WebSocketClient({
      url: wsUrl,
      sessionId: state.currentSession.sessionId,
      reconnectAttempts: 5,
      reconnectDelay: 1000,
      heartbeatInterval: 30000
    });

    // Set up WebSocket event handlers
    wsClient.onConnect(() => {
      console.log('WebSocket connected');
      setConnectionStatus('connected');
    });

    wsClient.onDisconnect(() => {
      console.log('WebSocket disconnected');
      setConnectionStatus('disconnected');
    });

    wsClient.onError((error) => {
      console.error('WebSocket error:', error);
      setConnectionStatus('error');
    });

    wsClient.onProgress((progressData) => {
      setProgress(progressData);
    });

    wsClient.onAgentStatus((agentStatus) => {
      console.log('Agent status update:', agentStatus);
    });

    wsClient.onMessage((message) => {
      handleWebSocketMessage(message);
    });

    // Connect to WebSocket
    setConnectionStatus('connecting');
    wsClient.connect().catch((error) => {
      console.error('Failed to connect to WebSocket:', error);
      setConnectionStatus('error');
    });

    wsClientRef.current = wsClient;

    return () => {
      wsClient.disconnect();
      wsClientRef.current = null;
    };
  }, [state.currentSession?.sessionId]);

  const handleWebSocketMessage = useCallback((message: any) => {
    switch (message.action) {
      case 'gameGenerated':
        // Game generation completed
        const generatedGame: GeneratedGame = message.data;
        addGame(generatedGame);
        
        const successMessage: ConversationMessage = {
          id: `msg_${Date.now()}_success`,
          role: 'assistant',
          content: `Great! I've generated your game: "${generatedGame.specification.title}". You can play it in the game panel on the right. Use ${generatedGame.specification.controls.instructions} to control your character.`,
          timestamp: new Date(),
        };
        
        addMessage(successMessage);
        setIsProcessing(false);
        setProgress(null);
        break;

      case 'clarificationRequired':
        // Agent needs clarification
        const clarificationMessage: ConversationMessage = {
          id: `msg_${Date.now()}_clarification`,
          role: 'assistant',
          content: message.data.question,
          timestamp: new Date(),
          metadata: {
            type: 'clarification',
            context: message.data.context
          }
        };
        
        addMessage(clarificationMessage);
        setIsProcessing(false);
        setProgress(null);
        break;

      case 'gameError':
        // Error during game generation
        const errorMessage: ConversationMessage = {
          id: `msg_${Date.now()}_error`,
          role: 'assistant',
          content: `I encountered an error while generating your game: ${message.data.error}. Let me try a different approach.`,
          timestamp: new Date(),
        };
        
        addMessage(errorMessage);
        setIsProcessing(false);
        setProgress(null);
        break;

      case 'hotPatch':
        // Hot patch available for current game
        console.log('Hot patch received:', message.data);
        // In a real implementation, this could automatically apply the patch
        // or show a notification to the user
        break;

      default:
        console.log('Unknown WebSocket message:', message);
    }
  }, [addMessage, addGame]);

  const handleSendMessage = useCallback(async (message: string) => {
    if (!state.currentSession) return;

    // Add user message to conversation
    const userMessage: ConversationMessage = {
      id: `msg_${Date.now()}_user`,
      role: 'user',
      content: message,
      timestamp: new Date(),
    };
    
    addMessage(userMessage);
    setIsProcessing(true);

    try {
      if (wsClientRef.current && connectionStatus === 'connected') {
        // Use WebSocket for real-time communication
        wsClientRef.current.generateGame(message);
      } else {
        // Fallback to HTTP API
        const response = await apiClientRef.current.generateGame({
          prompt: message,
          sessionId: state.currentSession.sessionId,
          preferences: {
            genre: state.currentSession.preferences.preferredGenres?.[0],
            difficulty: state.currentSession.preferences.difficultyLevel,
            visualStyle: state.currentSession.preferences.visualStyle
          }
        });

        if (response.success && response.data) {
          // Backend returns { gameId, status, message } for async processing
          const processingMessage: ConversationMessage = {
            id: `msg_${Date.now()}_processing`,
            role: 'assistant',
            content: response.data.message || 'Game generation started. Please wait while I create your game...',
            timestamp: new Date(),
          };
          
          addMessage(processingMessage);
          
          // The actual game will be received via WebSocket when completed
        } else {
          throw new Error(response.error || 'Failed to generate game');
        }
      }
    } catch (error) {
      const errorMessage: ConversationMessage = {
        id: `msg_${Date.now()}_error`,
        role: 'assistant',
        content: 'Sorry, there was an error processing your request. Please try again.',
        timestamp: new Date(),
      };
      
      addMessage(errorMessage);
      setIsProcessing(false);
      setProgress(null);
    }
  }, [addMessage, addGame, state.currentSession, connectionStatus]);

  const handleGameError = useCallback((error: Error) => {
    console.error('Game error:', error);
    
    // Update current errors for Amazon Q context
    setCurrentErrors(prev => [...prev.slice(-4), error.message]);
    
    const currentGame = getCurrentGame();
    if (currentGame && wsClientRef.current) {
      // Report error to runtime monitor via WebSocket
      wsClientRef.current.reportRuntimeError({
        gameId: currentGame.gameId,
        sessionId: state.currentSession?.sessionId || '',
        error: {
          message: error.message,
          stack: error.stack,
          timestamp: Date.now()
        }
      });
    }
  }, [getCurrentGame, state.currentSession]);

  const handleGameLoad = useCallback(() => {
    console.log('Game loaded successfully');
    
    const currentGame = getCurrentGame();
    if (currentGame) {
      // Update game metadata
      apiClientRef.current.updateGameMetadata(currentGame.gameId, {
        lastPlayed: new Date(),
        status: 'active'
      }).catch(error => {
        console.error('Failed to update game metadata:', error);
      });
    }
  }, [getCurrentGame]);

  const handleRuntimeError = useCallback((error: RuntimeError) => {
    console.warn('Runtime error detected:', error);
    
    // Update current errors for Amazon Q context
    setCurrentErrors(prev => [...prev.slice(-4), error.message]);
    
    // Show user-friendly error message
    const errorMessage: ConversationMessage = {
      id: `msg_${Date.now()}_runtime_error`,
      role: 'assistant',
      content: `I detected an issue with the game and I'm working on fixing it automatically. The game should continue running normally.`,
      timestamp: new Date(),
    };
    
    addMessage(errorMessage);
  }, [addMessage]);

  const handlePerformanceAlert = useCallback((alert: PerformanceAlert) => {
    console.warn('Performance alert:', alert);
    
    // Update game metrics for Amazon Q context
    setGameMetrics(prev => ({
      ...prev,
      fps: alert.type === 'fps_drop' ? alert.value : prev?.fps || 60,
      memoryUsage: alert.type === 'memory_leak' ? alert.value : prev?.memoryUsage || 0,
      loadTime: prev?.loadTime || 0
    }));
    
    // Only show performance alerts for severe issues
    if (alert.type === 'memory_leak' || (alert.type === 'fps_drop' && alert.value < 15)) {
      const alertMessage: ConversationMessage = {
        id: `msg_${Date.now()}_performance_alert`,
        role: 'assistant',
        content: `I noticed the game is running slowly. I'm optimizing it automatically to improve performance.`,
        timestamp: new Date(),
      };
      
      addMessage(alertMessage);
    }
  }, [addMessage]);

  const currentGame = getCurrentGame();
  const currentGameCode: GameCode | undefined = currentGame?.code;
  const awsIntegrations = getAwsIntegrationStatus();

  // WebSocket URL for runtime monitoring
  const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:3001/ws';

  // Amazon Q Assistant handlers
  const handleAmazonQSuggestion = useCallback((suggestions: Array<{text: string; category: string; confidence: number}>) => {
    console.log('Amazon Q suggestions received:', suggestions);
    
    // Track user interaction
    const interaction: UserInteraction = {
      action: 'amazon_q_suggestion',
      description: `Received ${suggestions.length} suggestions`,
      timestamp: new Date(),
      metadata: { suggestions }
    };
    setUserHistory(prev => [...prev.slice(-9), interaction]);
  }, []);

  const handleAmazonQInsight = useCallback((insight: string) => {
    console.log('Amazon Q insight generated:', insight);
    
    // Store insight in session
    setAmazonQInsight(insight);
    
    // Track user interaction
    const interaction: UserInteraction = {
      action: 'amazon_q_insight',
      description: 'Generated insight from Amazon Q',
      timestamp: new Date(),
      metadata: { insight }
    };
    setUserHistory(prev => [...prev.slice(-9), interaction]);
  }, [setAmazonQInsight]);

  // SageMaker insights handler
  const handleSageMakerInsight = useCallback((insights: any) => {
    console.log('SageMaker insights received:', insights);
    
    // Store analysis in session
    setSagemakerAnalysis(insights);
    
    // Track user interaction
    const interaction: UserInteraction = {
      action: 'sagemaker_analysis',
      description: 'Generated SageMaker quality analysis',
      timestamp: new Date(),
      metadata: { insights }
    };
    setUserHistory(prev => [...prev.slice(-9), interaction]);
  }, [setSagemakerAnalysis]);

  // Reasoning transparency handler
  const handleReasoningUpdate = useCallback((reasoning: any) => {
    console.log('Reasoning chain updated:', reasoning);
    
    // Store reasoning chain in session
    setReasoningChain(reasoning);
    
    // Track user interaction
    const interaction: UserInteraction = {
      action: 'reasoning_chain',
      description: 'Generated reasoning chain',
      timestamp: new Date(),
      metadata: { reasoning }
    };
    setUserHistory(prev => [...prev.slice(-9), interaction]);
  }, [setReasoningChain]);

  // Build Amazon Q context
  const amazonQContext = {
    gameCode: currentGameCode?.html || '',
    gameMetrics: gameMetrics || undefined,
    gameType: currentGame?.specification?.genre || undefined,
    currentErrors: currentErrors.length > 0 ? currentErrors : undefined,
    userHistory: userHistory.length > 0 ? userHistory : undefined,
    sessionId: state.currentSession?.sessionId || 'unknown'
  };

  return (
    <ErrorBoundary>
      <div className="app">
        <div className="app-layout">
          <div className="chat-panel">
            <ChatInterface
              messages={state.currentSession?.conversation || []}
              onSendMessage={handleSendMessage}
              isProcessing={isProcessing}
              agentStatus={connectionStatus === 'connected' ? 'Connected to AI agents' : 'Connecting...'}
              amazonQContext={awsIntegrations.amazonQEnabled ? amazonQContext : undefined}
              onAmazonQSuggestion={handleAmazonQSuggestion}
              onAmazonQInsight={handleAmazonQInsight}
            />
            
            {/* Reasoning Transparency */}
            {awsIntegrations.reasoningEnabled && (
              <ReasoningTransparency
                sessionId={state.currentSession?.sessionId}
                gameId={currentGame?.gameId}
                onReasoningUpdate={handleReasoningUpdate}
                isVisible={!!currentGame}
                className="reasoning-panel"
              />
            )}
            
            {/* Loading indicator overlay */}
            {isProcessing && (
              <div className="loading-overlay">
                <LoadingIndicator
                  isLoading={isProcessing}
                  progress={progress || undefined}
                  showAgentStatus={true}
                />
              </div>
            )}
          </div>
          
          <div className="game-panel">
            <GameCanvas
              gameCode={currentGameCode}
              sessionId={state.currentSession?.sessionId}
              gameId={currentGame?.gameId}
              websocketUrl={wsUrl}
              onError={handleGameError}
              onGameLoad={handleGameLoad}
              onRuntimeError={handleRuntimeError}
              onPerformanceAlert={handlePerformanceAlert}
              showSageMakerInsights={awsIntegrations.sagemakerEnabled}
              onSageMakerInsight={handleSageMakerInsight}
            />
          </div>
        </div>

        {/* Connection status indicator */}
        <div className={`connection-status ${connectionStatus}`}>
          <div className="status-indicator" />
          <span className="status-text">
            {connectionStatus === 'connected' && 'Connected'}
            {connectionStatus === 'connecting' && 'Connecting...'}
            {connectionStatus === 'disconnected' && 'Disconnected'}
            {connectionStatus === 'error' && 'Connection Error'}
          </span>
        </div>
      </div>
    </ErrorBoundary>
  );
}

// Main App component with session provider
function App() {
  return (
    <ErrorBoundary>
      <SessionProvider>
        <AppContent />
      </SessionProvider>
    </ErrorBoundary>
  );
}

export default App;
