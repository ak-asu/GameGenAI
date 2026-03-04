// Keyboard utilities for game control integration

export interface KeyboardEvent {
  key: string;
  code: string;
  type: 'keydown' | 'keyup';
  timestamp: number;
  preventDefault: () => void;
  stopPropagation: () => void;
}

export interface KeyBinding {
  key: string;
  action: string;
  description: string;
}

export interface GameControls {
  movement: {
    up: string[];
    down: string[];
    left: string[];
    right: string[];
  };
  actions: {
    primary: string[];
    secondary: string[];
    jump: string[];
    pause: string[];
  };
}

// Standard game key mappings
export const STANDARD_GAME_KEYS: GameControls = {
  movement: {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD']
  },
  actions: {
    primary: ['Space', 'Enter'],
    secondary: ['ShiftLeft', 'ShiftRight'],
    jump: ['Space'],
    pause: ['Escape', 'KeyP']
  }
};

// Game-specific key codes that should be prevented from default browser behavior
export const GAME_KEY_CODES = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'Space', 'Enter', 'Escape',
  'ShiftLeft', 'ShiftRight',
  'ControlLeft', 'ControlRight',
  'KeyP', 'KeyR', 'KeyT', 'KeyQ', 'KeyE'
];

export class KeyboardManager {
  private pressedKeys = new Set<string>();
  private keyBindings = new Map<string, string>();
  private eventListeners: Array<(event: KeyboardEvent) => void> = [];
  private isActive = false;
  private targetElement: HTMLElement | null = null;

  constructor(targetElement?: HTMLElement) {
    this.targetElement = targetElement || document.body;
    this.setupEventListeners();
  }

  /**
   * Activate keyboard management
   */
  activate(): void {
    if (this.isActive) return;
    
    this.isActive = true;
    this.attachEventListeners();
    console.log('Keyboard manager activated');
  }

  /**
   * Deactivate keyboard management
   */
  deactivate(): void {
    if (!this.isActive) return;
    
    this.isActive = false;
    this.detachEventListeners();
    this.pressedKeys.clear();
    console.log('Keyboard manager deactivated');
  }

  /**
   * Set key bindings for the current game
   */
  setKeyBindings(bindings: KeyBinding[]): void {
    this.keyBindings.clear();
    bindings.forEach(binding => {
      this.keyBindings.set(binding.key, binding.action);
    });
    console.log('Key bindings updated:', bindings);
  }

  /**
   * Check if a key is currently pressed
   */
  isKeyPressed(key: string): boolean {
    return this.pressedKeys.has(key);
  }

  /**
   * Check if any key in a group is pressed
   */
  isAnyKeyPressed(keys: string[]): boolean {
    return keys.some(key => this.pressedKeys.has(key));
  }

  /**
   * Get the action mapped to a key
   */
  getKeyAction(key: string): string | null {
    return this.keyBindings.get(key) || null;
  }

  /**
   * Get all currently pressed keys
   */
  getPressedKeys(): string[] {
    return Array.from(this.pressedKeys);
  }

  /**
   * Add event listener for keyboard events
   */
  addEventListener(listener: (event: KeyboardEvent) => void): void {
    this.eventListeners.push(listener);
  }

  /**
   * Remove event listener
   */
  removeEventListener(listener: (event: KeyboardEvent) => void): void {
    const index = this.eventListeners.indexOf(listener);
    if (index > -1) {
      this.eventListeners.splice(index, 1);
    }
  }

  /**
   * Focus the target element for keyboard events
   */
  focus(): void {
    if (this.targetElement) {
      this.targetElement.focus();
    }
  }

  /**
   * Generate control instructions based on current key bindings
   */
  generateControlInstructions(): string {
    const instructions: string[] = [];
    
    // Movement instructions
    const upKeys = this.getKeysForAction('up') || STANDARD_GAME_KEYS.movement.up;
    const downKeys = this.getKeysForAction('down') || STANDARD_GAME_KEYS.movement.down;
    const leftKeys = this.getKeysForAction('left') || STANDARD_GAME_KEYS.movement.left;
    const rightKeys = this.getKeysForAction('right') || STANDARD_GAME_KEYS.movement.right;
    
    if (upKeys.length > 0) {
      instructions.push(`${this.formatKeys(upKeys)} to move up`);
    }
    if (downKeys.length > 0) {
      instructions.push(`${this.formatKeys(downKeys)} to move down`);
    }
    if (leftKeys.length > 0) {
      instructions.push(`${this.formatKeys(leftKeys)} to move left`);
    }
    if (rightKeys.length > 0) {
      instructions.push(`${this.formatKeys(rightKeys)} to move right`);
    }

    // Action instructions
    const primaryKeys = this.getKeysForAction('primary') || STANDARD_GAME_KEYS.actions.primary;
    const jumpKeys = this.getKeysForAction('jump') || STANDARD_GAME_KEYS.actions.jump;
    
    if (primaryKeys.length > 0) {
      instructions.push(`${this.formatKeys(primaryKeys)} for primary action`);
    }
    if (jumpKeys.length > 0 && !this.arraysEqual(jumpKeys, primaryKeys)) {
      instructions.push(`${this.formatKeys(jumpKeys)} to jump`);
    }

    return instructions.join(', ');
  }

  // Private methods
  private setupEventListeners(): void {
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
  }

  private attachEventListeners(): void {
    if (this.targetElement) {
      this.targetElement.addEventListener('keydown', this.handleKeyDown);
      this.targetElement.addEventListener('keyup', this.handleKeyUp);
      this.targetElement.addEventListener('blur', this.handleBlur);
      
      // Make element focusable if it isn't already
      if (this.targetElement.tabIndex < 0) {
        this.targetElement.tabIndex = 0;
      }
    }
  }

  private detachEventListeners(): void {
    if (this.targetElement) {
      this.targetElement.removeEventListener('keydown', this.handleKeyDown);
      this.targetElement.removeEventListener('keyup', this.handleKeyUp);
      this.targetElement.removeEventListener('blur', this.handleBlur);
    }
  }

  private handleKeyDown = (event: Event): void => {
    const keyEvent = event as globalThis.KeyboardEvent;
    
    // Prevent default for game keys
    if (GAME_KEY_CODES.includes(keyEvent.code)) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
    }

    // Track pressed key
    this.pressedKeys.add(keyEvent.code);

    // Create custom event object
    const customEvent: KeyboardEvent = {
      key: keyEvent.key,
      code: keyEvent.code,
      type: 'keydown',
      timestamp: Date.now(),
      preventDefault: () => keyEvent.preventDefault(),
      stopPropagation: () => keyEvent.stopPropagation()
    };

    // Notify listeners
    this.eventListeners.forEach(listener => {
      try {
        listener(customEvent);
      } catch (error) {
        console.error('Keyboard event listener error:', error);
      }
    });
  };

  private handleKeyUp = (event: Event): void => {
    const keyEvent = event as globalThis.KeyboardEvent;
    
    // Prevent default for game keys
    if (GAME_KEY_CODES.includes(keyEvent.code)) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
    }

    // Remove from pressed keys
    this.pressedKeys.delete(keyEvent.code);

    // Create custom event object
    const customEvent: KeyboardEvent = {
      key: keyEvent.key,
      code: keyEvent.code,
      type: 'keyup',
      timestamp: Date.now(),
      preventDefault: () => keyEvent.preventDefault(),
      stopPropagation: () => keyEvent.stopPropagation()
    };

    // Notify listeners
    this.eventListeners.forEach(listener => {
      try {
        listener(customEvent);
      } catch (error) {
        console.error('Keyboard event listener error:', error);
      }
    });
  };

  private handleBlur = (): void => {
    // Clear all pressed keys when focus is lost
    this.pressedKeys.clear();
  };

  private getKeysForAction(action: string): string[] | null {
    const keys: string[] = [];
    this.keyBindings.forEach((mappedAction, key) => {
      if (mappedAction === action) {
        keys.push(key);
      }
    });
    return keys.length > 0 ? keys : null;
  }

  private formatKeys(keys: string[]): string {
    const formattedKeys = keys.map(key => this.formatKeyName(key));
    if (formattedKeys.length === 1) {
      return formattedKeys[0];
    }
    if (formattedKeys.length === 2) {
      return `${formattedKeys[0]} or ${formattedKeys[1]}`;
    }
    return `${formattedKeys.slice(0, -1).join(', ')}, or ${formattedKeys[formattedKeys.length - 1]}`;
  }

  private formatKeyName(key: string): string {
    const keyMap: Record<string, string> = {
      'ArrowUp': '↑',
      'ArrowDown': '↓',
      'ArrowLeft': '←',
      'ArrowRight': '→',
      'KeyW': 'W',
      'KeyA': 'A',
      'KeyS': 'S',
      'KeyD': 'D',
      'Space': 'Spacebar',
      'Enter': 'Enter',
      'Escape': 'Esc',
      'ShiftLeft': 'Shift',
      'ShiftRight': 'Shift',
      'ControlLeft': 'Ctrl',
      'ControlRight': 'Ctrl'
    };

    return keyMap[key] || key;
  }

  private arraysEqual(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((val, index) => val === b[index]);
  }

  // Cleanup
  destroy(): void {
    this.deactivate();
    this.eventListeners.length = 0;
    this.keyBindings.clear();
    this.pressedKeys.clear();
  }
}

// Utility functions
export function createKeyboardManager(targetElement?: HTMLElement): KeyboardManager {
  return new KeyboardManager(targetElement);
}

export function isGameKey(keyCode: string): boolean {
  return GAME_KEY_CODES.includes(keyCode);
}

export function getStandardKeyBindings(): KeyBinding[] {
  return [
    { key: 'ArrowUp', action: 'up', description: 'Move up' },
    { key: 'KeyW', action: 'up', description: 'Move up' },
    { key: 'ArrowDown', action: 'down', description: 'Move down' },
    { key: 'KeyS', action: 'down', description: 'Move down' },
    { key: 'ArrowLeft', action: 'left', description: 'Move left' },
    { key: 'KeyA', action: 'left', description: 'Move left' },
    { key: 'ArrowRight', action: 'right', description: 'Move right' },
    { key: 'KeyD', action: 'right', description: 'Move right' },
    { key: 'Space', action: 'primary', description: 'Primary action' },
    { key: 'Enter', action: 'primary', description: 'Primary action' },
    { key: 'Escape', action: 'pause', description: 'Pause game' }
  ];
}