export interface ValidationRule {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  allowedValues?: string[];
  customValidator?: (value: any) => boolean | string;
}

export interface ValidationSchema {
  [key: string]: ValidationRule;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string[]>;
  sanitized: Record<string, any>;
}

export class InputValidator {
  private static readonly HTML_ENTITIES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;',
    '/': '&#x2F;',
  };

  private static readonly SQL_INJECTION_PATTERNS = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|SCRIPT)\b)/gi,
    /(--|\/\*|\*\/)/g,
    /(\bOR\b|\bAND\b).*?[=<>]/gi,
    /\b(INFORMATION_SCHEMA|SYSOBJECTS|SYSCOLUMNS)\b/gi,
    /('.*'|".*").*(\bOR\b|\bAND\b)/gi,
    /\b\d+\s*=\s*\d+/gi,
  ];

  private static readonly XSS_PATTERNS = [
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
    /javascript:/gi,
    /on\w+\s*=/gi,
    /<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi,
    /<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi,
    /<form\b[^<]*(?:(?!<\/form>)<[^<]*)*<\/form>/gi,
  ];

  private static readonly PROMPT_INJECTION_PATTERNS = [
    /ignore\s+(previous|all)\s+(instructions?|prompts?)/gi,
    /forget\s+(everything|all|previous)/gi,
    /system\s*:\s*/gi,
    /assistant\s*:\s*/gi,
    /human\s*:\s*/gi,
    /\[INST\]/gi,
    /\[\/INST\]/gi,
    /<\|.*?\|>/gi,
    /###\s*(instruction|system|user|assistant)/gi,
    /act\s+as\s+(a\s+)?different/gi,
    /new\s+instruction/gi,
    /override.*?(safety|rules|measures)/gi,
  ];

  /**
   * Validate input against schema
   */
  static validate(input: Record<string, any>, schema: ValidationSchema): ValidationResult {
    const errors: Record<string, string[]> = {};
    const sanitized: Record<string, any> = {};

    for (const [field, rule] of Object.entries(schema)) {
      const value = input[field];
      const fieldErrors: string[] = [];

      // Check required
      if (rule.required && (value === undefined || value === null || value === '' || (typeof value === 'string' && value.trim() === ''))) {
        fieldErrors.push(`${field} is required`);
        continue;
      }

      // Skip validation if field is not required and empty
      if (!rule.required && (value === undefined || value === null || value === '' || (typeof value === 'string' && value.trim() === ''))) {
        sanitized[field] = value;
        continue;
      }

      // Convert to string for validation
      const stringValue = String(value);

      // Check length constraints
      if (rule.minLength !== undefined && stringValue.length < rule.minLength) {
        fieldErrors.push(`${field} must be at least ${rule.minLength} characters long`);
      }

      if (rule.maxLength !== undefined && stringValue.length > rule.maxLength) {
        fieldErrors.push(`${field} must be no more than ${rule.maxLength} characters long`);
      }

      // Check pattern
      if (rule.pattern && !rule.pattern.test(stringValue)) {
        fieldErrors.push(`${field} format is invalid`);
      }

      // Check allowed values
      if (rule.allowedValues && !rule.allowedValues.includes(stringValue)) {
        fieldErrors.push(`${field} must be one of: ${rule.allowedValues.join(', ')}`);
      }

      // Custom validation
      if (rule.customValidator) {
        const customResult = rule.customValidator(value);
        if (customResult !== true) {
          fieldErrors.push(typeof customResult === 'string' ? customResult : `${field} is invalid`);
        }
      }

      if (fieldErrors.length > 0) {
        errors[field] = fieldErrors;
      } else {
        // Sanitize the value
        sanitized[field] = this.sanitizeInput(stringValue);
      }
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized,
    };
  }

  /**
   * Sanitize user input
   */
  static sanitizeInput(input: string): string {
    if (typeof input !== 'string') {
      return String(input);
    }

    let sanitized = input;

    // Remove null bytes
    sanitized = sanitized.replace(/\0/g, '');

    // Normalize whitespace
    sanitized = sanitized.replace(/\s+/g, ' ').trim();

    // HTML encode dangerous characters
    sanitized = this.escapeHtml(sanitized);

    return sanitized;
  }

  /**
   * Escape HTML entities
   */
  static escapeHtml(input: string): string {
    return input.replace(/[&<>"'\/]/g, (char) => this.HTML_ENTITIES[char] || char);
  }

  /**
   * Check for SQL injection patterns
   */
  static detectSqlInjection(input: string): boolean {
    return this.SQL_INJECTION_PATTERNS.some(pattern => pattern.test(input));
  }

  /**
   * Check for XSS patterns
   */
  static detectXss(input: string): boolean {
    return this.XSS_PATTERNS.some(pattern => pattern.test(input));
  }

  /**
   * Check for prompt injection patterns
   */
  static detectPromptInjection(input: string): boolean {
    return this.PROMPT_INJECTION_PATTERNS.some(pattern => pattern.test(input));
  }

  /**
   * Comprehensive security check
   */
  static securityCheck(input: string): {
    safe: boolean;
    threats: string[];
    sanitized: string;
  } {
    const threats: string[] = [];
    
    if (this.detectSqlInjection(input)) {
      threats.push('SQL Injection');
    }
    
    if (this.detectXss(input)) {
      threats.push('XSS');
    }
    
    if (this.detectPromptInjection(input)) {
      threats.push('Prompt Injection');
    }

    return {
      safe: threats.length === 0,
      threats,
      sanitized: this.sanitizeInput(input),
    };
  }

  /**
   * Validate game prompt specifically
   */
  static validateGamePrompt(prompt: string): ValidationResult {
    const schema: ValidationSchema = {
      prompt: {
        required: true,
        minLength: 10,
        maxLength: 2000,
        customValidator: (value: string) => {
          const securityCheck = this.securityCheck(value);
          if (!securityCheck.safe) {
            return `Security threat detected: ${securityCheck.threats.join(', ')}`;
          }
          return true;
        },
      },
    };

    return this.validate({ prompt }, schema);
  }

  /**
   * Validate session data
   */
  static validateSessionData(data: any): ValidationResult {
    const schema: ValidationSchema = {
      sessionId: {
        required: true,
        pattern: /^[a-f0-9-]{36}$/i, // UUID format
      },
      userId: {
        required: false,
        pattern: /^[a-zA-Z0-9_-]{3,50}$/,
      },
      gameId: {
        required: false,
        pattern: /^[a-f0-9-]{36}$/i, // UUID format
      },
    };

    return this.validate(data, schema);
  }

  /**
   * Validate API request parameters
   */
  static validateApiRequest(params: any): ValidationResult {
    const schema: ValidationSchema = {
      action: {
        required: true,
        allowedValues: ['generate', 'test', 'save', 'load', 'delete', 'list'],
      },
      gameType: {
        required: false,
        allowedValues: ['platformer', 'shooter', 'puzzle', 'maze', 'arcade', 'rpg', 'strategy'],
      },
      difficulty: {
        required: false,
        allowedValues: ['easy', 'medium', 'hard'],
      },
    };

    return this.validate(params, schema);
  }

  /**
   * Validate file upload
   */
  static validateFileUpload(file: File): {
    valid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];
    const maxSize = 5 * 1024 * 1024; // 5MB
    const allowedTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

    if (file.size > maxSize) {
      errors.push('File size exceeds 5MB limit');
    }

    if (!allowedTypes.includes(file.type)) {
      errors.push('File type not allowed. Only PNG, JPEG, GIF, and WebP are supported');
    }

    // Check for suspicious file names
    const suspiciousPatterns = [
      /\.(exe|bat|cmd|scr|pif|com|dll|vbs|js|jar|php|asp|jsp)$/i,
      /[<>:"|?*]/,
      /^\./,
    ];

    if (suspiciousPatterns.some(pattern => pattern.test(file.name))) {
      errors.push('Suspicious file name detected');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Rate limit key generator for different input types
   */
  static generateRateLimitKey(type: string, identifier: string, input?: string): string {
    const baseKey = `${type}:${identifier}`;
    
    if (input && type === 'prompt') {
      // Include hash of prompt to detect repeated identical prompts
      const hash = this.simpleHash(input);
      return `${baseKey}:${hash}`;
    }
    
    return baseKey;
  }

  /**
   * Simple hash function for rate limiting
   */
  private static simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }
}

// Pre-defined validation schemas
export const VALIDATION_SCHEMAS = {
  GAME_PROMPT: {
    prompt: {
      required: true,
      minLength: 10,
      maxLength: 2000,
      customValidator: (value: string) => {
        const securityCheck = InputValidator.securityCheck(value);
        return securityCheck.safe || `Security threat: ${securityCheck.threats.join(', ')}`;
      },
    },
  },

  USER_SESSION: {
    sessionId: {
      required: true,
      pattern: /^[a-f0-9-]{36}$/i,
    },
    userId: {
      required: false,
      pattern: /^[a-zA-Z0-9_-]{3,50}$/,
    },
  },

  GAME_METADATA: {
    title: {
      required: true,
      minLength: 1,
      maxLength: 100,
    },
    description: {
      required: false,
      maxLength: 500,
    },
    tags: {
      required: false,
      customValidator: (value: any) => {
        if (!Array.isArray(value)) return 'Tags must be an array';
        if (value.length > 10) return 'Maximum 10 tags allowed';
        return value.every(tag => typeof tag === 'string' && tag.length <= 20) || 'Invalid tag format';
      },
    },
  },
} as const;