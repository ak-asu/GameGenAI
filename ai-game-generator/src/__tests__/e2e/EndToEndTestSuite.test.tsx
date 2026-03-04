import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../App';
import { BackendApiClient } from '../../services/BackendApiClient';
import { WebSocketClient } from '../../services/WebSocketClient';
import { RuntimeMonitorClient } from '../../services/RuntimeMonitorClient';

// Mock AWS services for testing
vi.mock('../../services/BackendApiClient', () => ({
  BackendApiClient: vi.fn(),
  getApiClient: vi.fn(() => ({
    generateGame: vi.fn(),
    generateRandomIdea: vi.fn(),
    submitClarification: vi.fn(),
    deployGame: vi.fn(),
    updateGameMetadata: vi.fn().mockResolvedValue({ success: true })
  }))
}));
vi.mock('../../services/WebSocketClient', () => ({
  WebSocketClient: vi.fn().mockImplementation(() => ({
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    send: vi.fn(),
    generateGame: vi.fn(),
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onMessage: vi.fn(),
    onError: vi.fn(),
    onProgress: vi.fn(),
    onAgentStatus: vi.fn(),
    connected: true,
    readyState: 1
  }))
}));
vi.mock('../../services/RuntimeMonitorClient');

describe('End-to-End Test Suite', () => {
  let mockApiClient: any;
  let mockWebSocketClient: any;
  let mockRuntimeMonitor: any;

  beforeAll(() => {
    // Setup global test environment
    mockApiClient = {
      generateGame: vi.fn(),
      generateRandomIdea: vi.fn(),
      submitClarification: vi.fn(),
      deployGame: vi.fn(),
      updateGameMetadata: vi.fn().mockResolvedValue({ success: true })
    };
    
    mockRuntimeMonitor = {
      initialize: vi.fn(),
      shutdown: vi.fn(),
      onError: vi.fn(),
      onErrorFixed: vi.fn(),
      onPerformanceData: vi.fn(),
      onPerformanceIssue: vi.fn(),
      startMonitoring: vi.fn(),
      reportError: vi.fn()
    };
  });

  beforeEach(() => {
    // Reset mocks before each test
    vi.clearAllMocks();
  });

  afterAll(() => {
    // Cleanup after all tests
    vi.restoreAllMocks();
  });

  describe('User Scenario 1: Simple Game Generation', () => {
    it('should generate a simple platformer game from natural language prompt', async () => {
      const user = userEvent.setup();
      
      // Mock successful API responses
      mockApiClient.generateGame.mockResolvedValue({
        gameId: 'test-game-1',
        code: {
          html: '<canvas id="gameCanvas"></canvas>',
          css: 'canvas { border: 1px solid black; }',
          javascript: 'console.log("Simple platformer game");',
          assets: [],
          metadata: {
            version: '1.0.0',
            generatedAt: new Date(),
            agentVersions: { promptAgent: '1.0', codeAgent: '1.0' }
          }
        },
        testResults: {
          passed: true,
          errors: [],
          performance: { frameRate: 60, memoryUsage: 50 },
          controlsValidation: [],
          playabilityScore: 85
        }
      });

      render(<App />);

      // User types a game prompt
      const chatInput = screen.getByPlaceholderText(/describe the game you want to create/i);
      await user.type(chatInput, 'Create a simple platformer game with a character that can jump and collect coins');
      
      // Submit the prompt
      const submitButton = screen.getByRole('button', { name: /generate game/i });
      await user.click(submitButton);

      // Wait for game generation
      await waitFor(() => {
        expect(screen.getByText(/game generated successfully/i)).toBeDefined();
      }, { timeout: 10000 });

      // Verify game canvas is displayed
      expect(screen.getByTestId('game-canvas')).toBeDefined();
      
      // Verify API was called correctly
      expect(mockApiClient.generateGame).toHaveBeenCalledWith(
        expect.objectContaining({
          userInput: 'Create a simple platformer game with a character that can jump and collect coins'
        })
      );
    });

    it('should handle clarifying questions during game generation', async () => {
      const user = userEvent.setup();
      
      // Mock clarification needed response
      mockApiClient.generateGame.mockResolvedValue({
        clarificationNeeded: true,
        questions: ['What should the character look like?', 'How many levels should the game have?']
      });

      render(<App />);

      const chatInput = screen.getByPlaceholderText(/describe the game you want to create/i);
      await user.type(chatInput, 'Make a game');
      
      const submitButton = screen.getByRole('button', { name: /generate game/i });
      await user.click(submitButton);

      // Wait for clarifying questions
      await waitFor(() => {
        expect(screen.getByText(/what should the character look like/i)).toBeInTheDocument();
      });

      // Answer clarifying questions
      const clarificationInput = screen.getByPlaceholderText(/your answer/i);
      await user.type(clarificationInput, 'A blue square character, 3 levels');
      
      const answerButton = screen.getByRole('button', { name: /submit answer/i });
      await user.click(answerButton);

      // Verify clarification handling
      expect(mockApiClient.submitClarification).toHaveBeenCalled();
    });
  });

  describe('User Scenario 2: Random Game Generation', () => {
    it('should generate random game ideas and allow selection', async () => {
      const user = userEvent.setup();
      
      mockApiClient.generateRandomIdea.mockResolvedValue({
        title: 'Space Asteroid Dodger',
        genre: 'arcade',
        description: 'Navigate through an asteroid field while collecting power-ups',
        mechanics: ['movement', 'collision-detection', 'scoring'],
        controls: ['arrow-keys', 'spacebar']
      });

      render(<App />);

      // Click random game button
      const randomButton = screen.getByRole('button', { name: /random game/i });
      await user.click(randomButton);

      // Wait for random idea
      await waitFor(() => {
        expect(screen.getByText(/space asteroid dodger/i)).toBeInTheDocument();
      });

      // Generate the random game
      const generateButton = screen.getByRole('button', { name: /generate this game/i });
      await user.click(generateButton);

      expect(mockApiClient.generateGame).toHaveBeenCalled();
    });
  });

  describe('User Scenario 3: Error Recovery and Monitoring', () => {
    it('should handle runtime errors and auto-fix them', async () => {
      const user = userEvent.setup();
      
      // Mock game with initial error
      mockApiClient.generateGame.mockResolvedValue({
        gameId: 'test-game-error',
        code: {
          html: '<canvas id="gameCanvas"></canvas>',
          css: '',
          javascript: 'throw new Error("Test runtime error");',
          assets: [],
          metadata: {
            version: '1.0.0',
            generatedAt: new Date(),
            agentVersions: {}
          }
        },
        testResults: {
          passed: false,
          errors: [{ type: 'runtime', message: 'Test runtime error' }],
          performance: { frameRate: 0, memoryUsage: 0 },
          controlsValidation: [],
          playabilityScore: 0
        }
      });

      // Mock auto-fix response
      mockRuntimeMonitor.reportError.mockResolvedValue({
        fixed: true,
        fixedCode: {
          html: '<canvas id="gameCanvas"></canvas>',
          css: '',
          javascript: 'console.log("Fixed game code");',
          assets: [],
          metadata: {
            version: '1.0.1',
            generatedAt: new Date(),
            agentVersions: {}
          }
        }
      });

      render(<App />);

      const chatInput = screen.getByPlaceholderText(/describe the game you want to create/i);
      await user.type(chatInput, 'Create a broken game for testing');
      
      const submitButton = screen.getByRole('button', { name: /generate game/i });
      await user.click(submitButton);

      // Wait for error detection and auto-fix
      await waitFor(() => {
        expect(screen.getByText(/error detected and fixed automatically/i)).toBeInTheDocument();
      }, { timeout: 15000 });

      expect(mockRuntimeMonitor.reportError).toHaveBeenCalled();
    });
  });

  describe('User Scenario 4: Session Management', () => {
    it('should maintain session state and game history', async () => {
      const user = userEvent.setup();
      
      render(<App />);

      // Generate first game
      const chatInput = screen.getByPlaceholderText(/describe the game you want to create/i);
      await user.type(chatInput, 'First game');
      
      let submitButton = screen.getByRole('button', { name: /generate game/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByTestId('game-canvas')).toBeInTheDocument();
      });

      // Generate second game
      await user.clear(chatInput);
      await user.type(chatInput, 'Second game');
      await user.click(submitButton);

      // Check game history
      const historyButton = screen.getByRole('button', { name: /game history/i });
      await user.click(historyButton);

      expect(screen.getByText(/first game/i)).toBeInTheDocument();
      expect(screen.getByText(/second game/i)).toBeInTheDocument();
    });
  });

  describe('User Scenario 5: Keyboard Controls Validation', () => {
    it('should validate and test keyboard controls in generated games', async () => {
      const user = userEvent.setup();
      
      mockApiClient.generateGame.mockResolvedValue({
        gameId: 'test-controls',
        code: {
          html: '<canvas id="gameCanvas"></canvas>',
          css: '',
          javascript: `
            document.addEventListener('keydown', (e) => {
              console.log('Key pressed:', e.key);
            });
          `,
          assets: [],
          metadata: {
            version: '1.0.0',
            generatedAt: new Date(),
            agentVersions: {}
          }
        },
        testResults: {
          passed: true,
          errors: [],
          performance: { frameRate: 60, memoryUsage: 30 },
          controlsValidation: [
            { key: 'ArrowUp', tested: true, working: true },
            { key: 'ArrowDown', tested: true, working: true },
            { key: 'Space', tested: true, working: true }
          ],
          playabilityScore: 90
        }
      });

      render(<App />);

      const chatInput = screen.getByPlaceholderText(/describe the game you want to create/i);
      await user.type(chatInput, 'Create a game with arrow key controls');
      
      const submitButton = screen.getByRole('button', { name: /generate game/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/controls validated successfully/i)).toBeInTheDocument();
      });

      // Test actual keyboard input
      const gameCanvas = screen.getByTestId('game-canvas');
      fireEvent.keyDown(gameCanvas, { key: 'ArrowUp' });
      fireEvent.keyDown(gameCanvas, { key: 'Space' });

      // Verify controls are working
      expect(screen.getByText(/arrow up: working/i)).toBeInTheDocument();
      expect(screen.getByText(/space: working/i)).toBeInTheDocument();
    });
  });

  describe('Performance and Quality Validation', () => {
    it('should validate game performance meets requirements', async () => {
      const user = userEvent.setup();
      
      mockApiClient.generateGame.mockResolvedValue({
        gameId: 'performance-test',
        code: {
          html: '<canvas id="gameCanvas"></canvas>',
          css: '',
          javascript: 'setInterval(() => { /* game loop */ }, 16);',
          assets: [],
          metadata: {
            version: '1.0.0',
            generatedAt: new Date(),
            agentVersions: {}
          }
        },
        testResults: {
          passed: true,
          errors: [],
          performance: { 
            frameRate: 60, 
            memoryUsage: 45,
            loadTime: 250,
            renderTime: 12
          },
          controlsValidation: [],
          playabilityScore: 88
        }
      });

      render(<App />);

      const chatInput = screen.getByPlaceholderText(/describe the game you want to create/i);
      await user.type(chatInput, 'Create a performance-optimized game');
      
      const submitButton = screen.getByRole('button', { name: /generate game/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/60 fps/i)).toBeInTheDocument();
        expect(screen.getByText(/load time: 250ms/i)).toBeInTheDocument();
      });

      // Verify performance metrics meet requirements
      const performanceDisplay = screen.getByTestId('performance-metrics');
      expect(performanceDisplay).toHaveTextContent('Frame Rate: 60 FPS');
      expect(performanceDisplay).toHaveTextContent('Memory Usage: 45 MB');
    });
  });
});