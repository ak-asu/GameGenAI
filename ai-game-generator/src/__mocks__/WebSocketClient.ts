import { vi } from 'vitest';

export class WebSocketClient {
  private config: any;
  
  constructor(config: any) {
    this.config = config;
    // Use config to avoid unused variable warning
    console.debug('WebSocketClient mock initialized with config:', this.config);
  }

  connect = vi.fn().mockResolvedValue(undefined);
  disconnect = vi.fn();
  send = vi.fn();
  generateGame = vi.fn();
  sendClarification = vi.fn();
  generateRandomGame = vi.fn();
  reportRuntimeError = vi.fn();
  requestGameFix = vi.fn();
  onConnect = vi.fn();
  onDisconnect = vi.fn();
  onMessage = vi.fn();
  onError = vi.fn();
  onProgress = vi.fn();
  onAgentStatus = vi.fn();
  
  get connected() {
    return false;
  }
  
  get readyState() {
    return 3; // WebSocket.CLOSED
  }
}

export default WebSocketClient;