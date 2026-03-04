import React, { createContext, useContext, useReducer, useEffect, type ReactNode } from 'react';
import type { GameSession, GeneratedGame, ConversationMessage, UserPreferences, GameMetrics } from '../types';

// Enhanced session state interface with AWS integrations
interface SessionState {
  currentSession: GameSession | null;
  sessions: GameSession[];
  isLoading: boolean;
  error: string | null;
  awsIntegrations: {
    amazonQEnabled: boolean;
    sagemakerEnabled: boolean;
    reasoningEnabled: boolean;
    bedrockAgentId?: string;
    lastQInsight?: string;
    lastSagemakerAnalysis?: any;
    lastReasoningChain?: any;
  };
}

// Enhanced action types with AWS integrations
type SessionAction =
  | { type: 'LOAD_SESSIONS'; payload: GameSession[] }
  | { type: 'CREATE_SESSION'; payload: GameSession }
  | { type: 'UPDATE_SESSION'; payload: Partial<GameSession> }
  | { type: 'ADD_MESSAGE'; payload: ConversationMessage }
  | { type: 'ADD_GAME'; payload: GeneratedGame }
  | { type: 'SET_CURRENT_GAME'; payload: string }
  | { type: 'UPDATE_PREFERENCES'; payload: Partial<UserPreferences> }
  | { type: 'SET_LOADING'; payload: boolean }
  | { type: 'SET_ERROR'; payload: string | null }
  | { type: 'CLEAR_SESSION' }
  | { type: 'UPDATE_AWS_INTEGRATIONS'; payload: Partial<SessionState['awsIntegrations']> }
  | { type: 'SET_AMAZON_Q_INSIGHT'; payload: string }
  | { type: 'SET_SAGEMAKER_ANALYSIS'; payload: any }
  | { type: 'SET_REASONING_CHAIN'; payload: any }
  | { type: 'UPDATE_GAME_METRICS'; payload: { gameId: string; metrics: GameMetrics } };

// Initial state with AWS integrations
const initialState: SessionState = {
  currentSession: null,
  sessions: [],
  isLoading: false,
  error: null,
  awsIntegrations: {
    amazonQEnabled: true,
    sagemakerEnabled: true,
    reasoningEnabled: true,
    bedrockAgentId: undefined,
    lastQInsight: undefined,
    lastSagemakerAnalysis: undefined,
    lastReasoningChain: undefined,
  },
};

// Session reducer
function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'LOAD_SESSIONS':
      return {
        ...state,
        sessions: action.payload,
        currentSession: action.payload[0] || null,
        isLoading: false,
      };

    case 'CREATE_SESSION':
      return {
        ...state,
        currentSession: action.payload,
        sessions: [action.payload, ...state.sessions],
      };

    case 'UPDATE_SESSION':
      if (!state.currentSession) return state;
      
      const updatedSession = { ...state.currentSession, ...action.payload };
      return {
        ...state,
        currentSession: updatedSession,
        sessions: state.sessions.map(session =>
          session.sessionId === updatedSession.sessionId ? updatedSession : session
        ),
      };

    case 'ADD_MESSAGE':
      if (!state.currentSession) return state;
      
      const sessionWithMessage = {
        ...state.currentSession,
        conversation: [...state.currentSession.conversation, action.payload],
        lastActivity: new Date(),
      };
      
      return {
        ...state,
        currentSession: sessionWithMessage,
        sessions: state.sessions.map(session =>
          session.sessionId === sessionWithMessage.sessionId ? sessionWithMessage : session
        ),
      };

    case 'ADD_GAME':
      if (!state.currentSession) return state;
      
      const sessionWithGame = {
        ...state.currentSession,
        generatedGames: [...state.currentSession.generatedGames, action.payload],
        currentGame: action.payload.gameId,
        lastActivity: new Date(),
      };
      
      return {
        ...state,
        currentSession: sessionWithGame,
        sessions: state.sessions.map(session =>
          session.sessionId === sessionWithGame.sessionId ? sessionWithGame : session
        ),
      };

    case 'SET_CURRENT_GAME':
      if (!state.currentSession) return state;
      
      const sessionWithCurrentGame = {
        ...state.currentSession,
        currentGame: action.payload,
        lastActivity: new Date(),
      };
      
      return {
        ...state,
        currentSession: sessionWithCurrentGame,
        sessions: state.sessions.map(session =>
          session.sessionId === sessionWithCurrentGame.sessionId ? sessionWithCurrentGame : session
        ),
      };

    case 'UPDATE_PREFERENCES':
      if (!state.currentSession) return state;
      
      const sessionWithPreferences = {
        ...state.currentSession,
        preferences: { ...state.currentSession.preferences, ...action.payload },
        lastActivity: new Date(),
      };
      
      return {
        ...state,
        currentSession: sessionWithPreferences,
        sessions: state.sessions.map(session =>
          session.sessionId === sessionWithPreferences.sessionId ? sessionWithPreferences : session
        ),
      };

    case 'SET_LOADING':
      return { ...state, isLoading: action.payload };

    case 'SET_ERROR':
      return { ...state, error: action.payload, isLoading: false };

    case 'CLEAR_SESSION':
      return { ...state, currentSession: null };

    case 'UPDATE_AWS_INTEGRATIONS':
      return {
        ...state,
        awsIntegrations: { ...state.awsIntegrations, ...action.payload },
      };

    case 'SET_AMAZON_Q_INSIGHT':
      return {
        ...state,
        awsIntegrations: { ...state.awsIntegrations, lastQInsight: action.payload },
      };

    case 'SET_SAGEMAKER_ANALYSIS':
      return {
        ...state,
        awsIntegrations: { ...state.awsIntegrations, lastSagemakerAnalysis: action.payload },
      };

    case 'SET_REASONING_CHAIN':
      return {
        ...state,
        awsIntegrations: { ...state.awsIntegrations, lastReasoningChain: action.payload },
      };

    case 'UPDATE_GAME_METRICS':
      if (!state.currentSession) return state;
      
      const updatedGames = state.currentSession.generatedGames.map(game =>
        game.gameId === action.payload.gameId
          ? { ...game, metrics: action.payload.metrics }
          : game
      );
      
      const sessionWithMetrics = {
        ...state.currentSession,
        generatedGames: updatedGames,
        lastActivity: new Date(),
      };
      
      return {
        ...state,
        currentSession: sessionWithMetrics,
        sessions: state.sessions.map(session =>
          session.sessionId === sessionWithMetrics.sessionId ? sessionWithMetrics : session
        ),
      };

    default:
      return state;
  }
}

// Enhanced context with AWS integrations
interface SessionContextType {
  state: SessionState;
  createNewSession: () => void;
  addMessage: (message: ConversationMessage) => void;
  addGame: (game: GeneratedGame) => void;
  setCurrentGame: (gameId: string) => void;
  updatePreferences: (preferences: Partial<UserPreferences>) => void;
  loadSession: (sessionId: string) => void;
  clearCurrentSession: () => void;
  getCurrentGame: () => GeneratedGame | null;
  // AWS integration methods
  updateAwsIntegrations: (integrations: Partial<SessionState['awsIntegrations']>) => void;
  setAmazonQInsight: (insight: string) => void;
  setSagemakerAnalysis: (analysis: any) => void;
  setReasoningChain: (chain: any) => void;
  updateGameMetrics: (gameId: string, metrics: GameMetrics) => void;
  getAwsIntegrationStatus: () => SessionState['awsIntegrations'];
}

const SessionContext = createContext<SessionContextType | null>(null);

// Storage utilities
const STORAGE_KEY = 'ai-game-generator-sessions';

const saveToStorage = (sessions: GameSession[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (error) {
    console.error('Failed to save sessions to localStorage:', error);
  }
};

const loadFromStorage = (): GameSession[] => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const sessions = JSON.parse(stored);
      // Convert date strings back to Date objects
      return sessions.map((session: any) => ({
        ...session,
        createdAt: new Date(session.createdAt),
        lastActivity: new Date(session.lastActivity),
        conversation: session.conversation.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp),
        })),
      }));
    }
  } catch (error) {
    console.error('Failed to load sessions from localStorage:', error);
  }
  return [];
};

// Generate unique session ID
const generateSessionId = (): string => {
  return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Generate unique game ID
const generateGameId = (): string => {
  return `game_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Default user preferences
const defaultPreferences: UserPreferences = {
  theme: 'light',
  autoSave: true,
  showGameInfo: true,
  keyboardShortcuts: true,
};

// Provider component
interface SessionProviderProps {
  children: ReactNode;
}

export const SessionProvider: React.FC<SessionProviderProps> = ({ children }) => {
  const [state, dispatch] = useReducer(sessionReducer, initialState);

  // Load sessions from localStorage on mount
  useEffect(() => {
    dispatch({ type: 'SET_LOADING', payload: true });
    const savedSessions = loadFromStorage();
    
    if (savedSessions.length === 0) {
      // Create a new session if none exist
      const newSession: GameSession = {
        sessionId: generateSessionId(),
        conversation: [],
        generatedGames: [],
        preferences: defaultPreferences,
        createdAt: new Date(),
        lastActivity: new Date(),
      };
      dispatch({ type: 'CREATE_SESSION', payload: newSession });
    } else {
      dispatch({ type: 'LOAD_SESSIONS', payload: savedSessions });
    }
  }, []);

  // Save sessions to localStorage whenever sessions change
  useEffect(() => {
    if (state.sessions.length > 0) {
      saveToStorage(state.sessions);
    }
  }, [state.sessions]);

  const createNewSession = () => {
    const newSession: GameSession = {
      sessionId: generateSessionId(),
      conversation: [],
      generatedGames: [],
      preferences: defaultPreferences,
      createdAt: new Date(),
      lastActivity: new Date(),
    };
    
    dispatch({ type: 'CREATE_SESSION', payload: newSession });
  };

  const addMessage = (message: ConversationMessage) => {
    dispatch({ type: 'ADD_MESSAGE', payload: message });
  };

  const addGame = (game: GeneratedGame) => {
    const gameWithId = {
      ...game,
      gameId: generateGameId(),
    };
    dispatch({ type: 'ADD_GAME', payload: gameWithId });
  };

  const setCurrentGame = (gameId: string) => {
    dispatch({ type: 'SET_CURRENT_GAME', payload: gameId });
  };

  const updatePreferences = (preferences: Partial<UserPreferences>) => {
    dispatch({ type: 'UPDATE_PREFERENCES', payload: preferences });
  };

  const loadSession = (sessionId: string) => {
    const session = state.sessions.find(s => s.sessionId === sessionId);
    if (session) {
      dispatch({ type: 'UPDATE_SESSION', payload: session });
    }
  };

  const clearCurrentSession = () => {
    dispatch({ type: 'CLEAR_SESSION' });
  };

  const getCurrentGame = (): GeneratedGame | null => {
    if (!state.currentSession?.currentGame) return null;
    
    return state.currentSession.generatedGames.find(
      game => game.gameId === state.currentSession?.currentGame
    ) || null;
  };

  // AWS integration methods
  const updateAwsIntegrations = (integrations: Partial<SessionState['awsIntegrations']>) => {
    dispatch({ type: 'UPDATE_AWS_INTEGRATIONS', payload: integrations });
  };

  const setAmazonQInsight = (insight: string) => {
    dispatch({ type: 'SET_AMAZON_Q_INSIGHT', payload: insight });
  };

  const setSagemakerAnalysis = (analysis: any) => {
    dispatch({ type: 'SET_SAGEMAKER_ANALYSIS', payload: analysis });
  };

  const setReasoningChain = (chain: any) => {
    dispatch({ type: 'SET_REASONING_CHAIN', payload: chain });
  };

  const updateGameMetrics = (gameId: string, metrics: GameMetrics) => {
    dispatch({ type: 'UPDATE_GAME_METRICS', payload: { gameId, metrics } });
  };

  const getAwsIntegrationStatus = (): SessionState['awsIntegrations'] => {
    return state.awsIntegrations;
  };

  const contextValue: SessionContextType = {
    state,
    createNewSession,
    addMessage,
    addGame,
    setCurrentGame,
    updatePreferences,
    loadSession,
    clearCurrentSession,
    getCurrentGame,
    updateAwsIntegrations,
    setAmazonQInsight,
    setSagemakerAnalysis,
    setReasoningChain,
    updateGameMetrics,
    getAwsIntegrationStatus,
  };

  return (
    <SessionContext.Provider value={contextValue}>
      {children}
    </SessionContext.Provider>
  );
};

// Hook to use session context
export const useSession = (): SessionContextType => {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within a SessionProvider');
  }
  return context;
};

// Export the generateGameId function for use in other components
export { generateGameId };