// Application constants

export const GAME_CONSTANTS = {
  MAX_CANVAS_WIDTH: 800,
  MAX_CANVAS_HEIGHT: 600,
  DEFAULT_FRAME_RATE: 60,
  MAX_GENERATION_TIME: 60000, // 60 seconds
} as const;

export const KEYBOARD_KEYS = {
  ARROW_UP: 'ArrowUp',
  ARROW_DOWN: 'ArrowDown',
  ARROW_LEFT: 'ArrowLeft',
  ARROW_RIGHT: 'ArrowRight',
  W: 'KeyW',
  A: 'KeyA',
  S: 'KeyS',
  D: 'KeyD',
  SPACE: 'Space',
  ENTER: 'Enter',
  ESCAPE: 'Escape',
} as const;

export const GAME_GENRES = [
  'platformer',
  'shooter',
  'puzzle',
  'maze',
  'racing',
  'arcade',
  'adventure',
  'strategy',
] as const;

export const ERROR_TYPES = {
  SYNTAX: 'syntax',
  RUNTIME: 'runtime',
  LOGIC: 'logic',
  PERFORMANCE: 'performance',
} as const;