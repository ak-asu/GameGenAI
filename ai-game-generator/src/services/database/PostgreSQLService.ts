import { Pool, type QueryResult } from 'pg';

interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl?: boolean;
}

interface AgentMemory {
  id?: string;
  agentId: string;
  sessionId: string;
  memoryType: 'conversation' | 'decision' | 'learning' | 'context';
  content: any;
  metadata?: any;
  createdAt?: Date;
  updatedAt?: Date;
}

interface UserData {
  id?: string;
  userId: string;
  gamePreferences: any;
  interactionHistory: any[];
  performanceMetrics: any;
  createdAt?: Date;
  updatedAt?: Date;
}

class PostgreSQLService {
  private pool: Pool;
  private isInitialized: boolean = false;

  constructor(config: DatabaseConfig) {
    this.pool = new Pool({
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.username,
      password: config.password,
      ssl: config.ssl ? { rejectUnauthorized: false } : false,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    this.pool.on('error', (err) => {
      console.error('PostgreSQL pool error:', err);
    });
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      await this.createTables();
      this.isInitialized = true;
      console.log('PostgreSQL service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize PostgreSQL service:', error);
      throw error;
    }
  }

  private async createTables(): Promise<void> {
    const client = await this.pool.connect();
    
    try {
      // Create agent_memory table
      await client.query(`
        CREATE TABLE IF NOT EXISTS agent_memory (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          agent_id VARCHAR(255) NOT NULL,
          session_id VARCHAR(255) NOT NULL,
          memory_type VARCHAR(50) NOT NULL,
          content JSONB NOT NULL,
          metadata JSONB,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create user_data table
      await client.query(`
        CREATE TABLE IF NOT EXISTS user_data (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id VARCHAR(255) UNIQUE NOT NULL,
          game_preferences JSONB NOT NULL DEFAULT '{}',
          interaction_history JSONB NOT NULL DEFAULT '[]',
          performance_metrics JSONB NOT NULL DEFAULT '{}',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create indexes for better performance
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_agent_memory_agent_id ON agent_memory(agent_id);
      `);
      
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_agent_memory_session_id ON agent_memory(session_id);
      `);
      
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_agent_memory_type ON agent_memory(memory_type);
      `);
      
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_user_data_user_id ON user_data(user_id);
      `);

      // Create trigger for updated_at
      await client.query(`
        CREATE OR REPLACE FUNCTION update_updated_at_column()
        RETURNS TRIGGER AS $$
        BEGIN
          NEW.updated_at = CURRENT_TIMESTAMP;
          RETURN NEW;
        END;
        $$ language 'plpgsql';
      `);

      await client.query(`
        DROP TRIGGER IF EXISTS update_agent_memory_updated_at ON agent_memory;
        CREATE TRIGGER update_agent_memory_updated_at
          BEFORE UPDATE ON agent_memory
          FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
      `);

      await client.query(`
        DROP TRIGGER IF EXISTS update_user_data_updated_at ON user_data;
        CREATE TRIGGER update_user_data_updated_at
          BEFORE UPDATE ON user_data
          FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
      `);

    } finally {
      client.release();
    }
  }

  // Agent Memory Operations
  async storeAgentMemory(memory: AgentMemory): Promise<string> {
    const client = await this.pool.connect();
    
    try {
      const query = `
        INSERT INTO agent_memory (agent_id, session_id, memory_type, content, metadata)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id
      `;
      
      const result = await client.query(query, [
        memory.agentId,
        memory.sessionId,
        memory.memoryType,
        JSON.stringify(memory.content),
        memory.metadata ? JSON.stringify(memory.metadata) : null
      ]);
      
      return result.rows[0].id;
    } finally {
      client.release();
    }
  }

  async getAgentMemory(agentId: string, sessionId?: string, memoryType?: string): Promise<AgentMemory[]> {
    const client = await this.pool.connect();
    
    try {
      let query = 'SELECT * FROM agent_memory WHERE agent_id = $1';
      const params: any[] = [agentId];
      
      if (sessionId) {
        query += ' AND session_id = $2';
        params.push(sessionId);
      }
      
      if (memoryType) {
        query += sessionId ? ' AND memory_type = $3' : ' AND memory_type = $2';
        params.push(memoryType);
      }
      
      query += ' ORDER BY created_at DESC';
      
      const result = await client.query(query, params);
      
      return result.rows.map(row => ({
        id: row.id,
        agentId: row.agent_id,
        sessionId: row.session_id,
        memoryType: row.memory_type,
        content: row.content,
        metadata: row.metadata,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }));
    } finally {
      client.release();
    }
  }

  async updateAgentMemory(id: string, content: any, metadata?: any): Promise<void> {
    const client = await this.pool.connect();
    
    try {
      const query = `
        UPDATE agent_memory 
        SET content = $2, metadata = $3
        WHERE id = $1
      `;
      
      await client.query(query, [
        id,
        JSON.stringify(content),
        metadata ? JSON.stringify(metadata) : null
      ]);
    } finally {
      client.release();
    }
  }

  async deleteAgentMemory(id: string): Promise<void> {
    const client = await this.pool.connect();
    
    try {
      await client.query('DELETE FROM agent_memory WHERE id = $1', [id]);
    } finally {
      client.release();
    }
  }

  // User Data Operations
  async storeUserData(userData: UserData): Promise<string> {
    const client = await this.pool.connect();
    
    try {
      const query = `
        INSERT INTO user_data (user_id, game_preferences, interaction_history, performance_metrics)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (user_id) DO UPDATE SET
          game_preferences = $2,
          interaction_history = $3,
          performance_metrics = $4
        RETURNING id
      `;
      
      const result = await client.query(query, [
        userData.userId,
        JSON.stringify(userData.gamePreferences),
        JSON.stringify(userData.interactionHistory),
        JSON.stringify(userData.performanceMetrics)
      ]);
      
      return result.rows[0].id;
    } finally {
      client.release();
    }
  }

  async getUserData(userId: string): Promise<UserData | null> {
    const client = await this.pool.connect();
    
    try {
      const result = await client.query('SELECT * FROM user_data WHERE user_id = $1', [userId]);
      
      if (result.rows.length === 0) return null;
      
      const row = result.rows[0];
      return {
        id: row.id,
        userId: row.user_id,
        gamePreferences: row.game_preferences,
        interactionHistory: row.interaction_history,
        performanceMetrics: row.performance_metrics,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      };
    } finally {
      client.release();
    }
  }

  async updateUserData(userId: string, updates: Partial<UserData>): Promise<void> {
    const client = await this.pool.connect();
    
    try {
      const setParts: string[] = [];
      const values: any[] = [userId];
      let paramIndex = 2;

      if (updates.gamePreferences !== undefined) {
        setParts.push(`game_preferences = $${paramIndex}`);
        values.push(JSON.stringify(updates.gamePreferences));
        paramIndex++;
      }

      if (updates.interactionHistory !== undefined) {
        setParts.push(`interaction_history = $${paramIndex}`);
        values.push(JSON.stringify(updates.interactionHistory));
        paramIndex++;
      }

      if (updates.performanceMetrics !== undefined) {
        setParts.push(`performance_metrics = $${paramIndex}`);
        values.push(JSON.stringify(updates.performanceMetrics));
        paramIndex++;
      }

      if (setParts.length === 0) return;

      const query = `UPDATE user_data SET ${setParts.join(', ')} WHERE user_id = $1`;
      await client.query(query, values);
    } finally {
      client.release();
    }
  }

  // Utility methods
  async executeQuery(query: string, params?: any[]): Promise<QueryResult> {
    const client = await this.pool.connect();
    
    try {
      return await client.query(query, params);
    } finally {
      client.release();
    }
  }

  async getConnectionStatus(): Promise<boolean> {
    try {
      const client = await this.pool.connect();
      await client.query('SELECT 1');
      client.release();
      return true;
    } catch (error) {
      console.error('Database connection failed:', error);
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export default PostgreSQLService;
export type { AgentMemory, UserData, DatabaseConfig };