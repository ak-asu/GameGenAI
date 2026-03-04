// src/services/CacheService.js
import { DynamoDBClient, GetItemCommand, PutItemCommand, QueryCommand, DeleteItemCommand } from "@aws-sdk/client-dynamodb";
import { marshall, unmarshall } from "@aws-sdk/util-dynamodb";

class CacheService {
    constructor() {
        this.client = new DynamoDBClient({ region: process.env.AWS_REGION });
        this.tableName = process.env.CACHE_TABLE_NAME || 'ai-game-generator-cache';
        this.defaultTTL = 3600; // 1 hour in seconds
    }

    // Generate cache key based on prompt and model parameters
    generateCacheKey(prompt, modelType, parameters = {}) {
        const keyData = {
            prompt: prompt.trim().toLowerCase(),
            modelType,
            ...parameters
        };
        
        // Create a hash of the key data for consistent caching
        const keyString = JSON.stringify(keyData);
        return Buffer.from(keyString).toString('base64').substring(0, 50);
    }

    // Cache AI model responses with TTL
    async cacheResponse(cacheKey, response, ttlSeconds = this.defaultTTL) {
        try {
            const expirationTime = Math.floor(Date.now() / 1000) + ttlSeconds;
            
            const item = marshall({
                cacheKey,
                response: JSON.stringify(response),
                createdAt: new Date().toISOString(),
                expiresAt: expirationTime,
                hitCount: 0
            });

            const command = new PutItemCommand({
                TableName: this.tableName,
                Item: item
            });

            await this.client.send(command);
            console.log(`Cached response for key: ${cacheKey}`);
        } catch (error) {
            console.error('Cache write error:', error);
            // Don't throw - caching failures shouldn't break the main flow
        }
    }

    // Retrieve cached response if available and not expired
    async getCachedResponse(cacheKey) {
        try {
            const command = new GetItemCommand({
                TableName: this.tableName,
                Key: marshall({ cacheKey })
            });

            const result = await this.client.send(command);
            
            if (!result.Item) {
                return null;
            }

            const item = unmarshall(result.Item);
            const currentTime = Math.floor(Date.now() / 1000);
            
            // Check if cache entry has expired
            if (item.expiresAt && item.expiresAt < currentTime) {
                console.log(`Cache expired for key: ${cacheKey}`);
                return null;
            }

            // Increment hit count for analytics
            await this.incrementHitCount(cacheKey);
            
            console.log(`Cache hit for key: ${cacheKey}`);
            return JSON.parse(item.response);
        } catch (error) {
            console.error('Cache read error:', error);
            return null; // Return null on error to allow fallback to API call
        }
    }

    // Increment hit count for cache analytics
    async incrementHitCount(cacheKey) {
        try {
            const command = new PutItemCommand({
                TableName: this.tableName,
                Key: marshall({ cacheKey }),
                UpdateExpression: 'ADD hitCount :inc',
                ExpressionAttributeValues: marshall({ ':inc': 1 })
            });

            await this.client.send(command);
        } catch (error) {
            console.error('Hit count update error:', error);
        }
    }

    // Advanced caching strategies for AI model responses
    async cacheWithStrategy(cacheKey, response, strategy = 'default') {
        const strategies = {
            'default': { ttl: 3600, priority: 'normal' },
            'frequent': { ttl: 7200, priority: 'high' }, // 2 hours for frequently accessed
            'expensive': { ttl: 14400, priority: 'critical' }, // 4 hours for expensive operations
            'temporary': { ttl: 900, priority: 'low' }, // 15 minutes for temporary results
            'persistent': { ttl: 86400, priority: 'critical' } // 24 hours for persistent data
        };

        const config = strategies[strategy] || strategies['default'];
        
        try {
            const expirationTime = Math.floor(Date.now() / 1000) + config.ttl;
            
            const item = marshall({
                cacheKey,
                response: JSON.stringify(response),
                createdAt: new Date().toISOString(),
                expiresAt: expirationTime,
                hitCount: 0,
                strategy: strategy,
                priority: config.priority,
                responseSize: JSON.stringify(response).length,
                lastAccessed: new Date().toISOString()
            });

            const command = new PutItemCommand({
                TableName: this.tableName,
                Item: item
            });

            await this.client.send(command);
            console.log(`Cached response with ${strategy} strategy for key: ${cacheKey}`);
        } catch (error) {
            console.error('Strategic cache write error:', error);
        }
    }

    // Intelligent cache warming for frequently used prompts
    async warmCache(commonPrompts) {
        const warmingResults = [];
        
        for (const promptConfig of commonPrompts) {
            try {
                const cacheKey = this.generateCacheKey(
                    promptConfig.prompt, 
                    promptConfig.modelType, 
                    promptConfig.parameters
                );
                
                // Check if already cached
                const existing = await this.getCachedResponse(cacheKey);
                if (!existing) {
                    // Pre-generate and cache the response
                    // This would typically call the actual AI service
                    const preGeneratedResponse = await this.preGenerateResponse(promptConfig);
                    await this.cacheWithStrategy(cacheKey, preGeneratedResponse, 'frequent');
                    warmingResults.push({ prompt: promptConfig.prompt, status: 'warmed' });
                } else {
                    warmingResults.push({ prompt: promptConfig.prompt, status: 'already_cached' });
                }
            } catch (error) {
                console.error(`Cache warming failed for prompt: ${promptConfig.prompt}`, error);
                warmingResults.push({ prompt: promptConfig.prompt, status: 'failed', error: error.message });
            }
        }
        
        return warmingResults;
    }

    // Pre-generate response for cache warming (placeholder - would integrate with actual AI service)
    async preGenerateResponse(promptConfig) {
        // This is a placeholder - in real implementation, this would call the AI service
        return {
            text: `Pre-generated response for: ${promptConfig.prompt}`,
            modelId: promptConfig.modelType,
            preGenerated: true,
            timestamp: new Date().toISOString()
        };
    }

    // Cache eviction based on priority and usage patterns
    async evictLowPriorityCache(maxEntries = 1000) {
        try {
            // Query cache entries sorted by priority and last accessed
            const command = new QueryCommand({
                TableName: this.tableName,
                IndexName: 'PriorityIndex', // Assuming we have a GSI on priority
                ScanIndexForward: true, // Ascending order (low priority first)
                Limit: maxEntries
            });

            const result = await this.client.send(command);
            const itemsToEvict = result.Items?.map(item => unmarshall(item)) || [];
            
            // Evict low priority items that haven't been accessed recently
            const evictionResults = [];
            for (const item of itemsToEvict) {
                const lastAccessed = new Date(item.lastAccessed);
                const hoursSinceAccess = (Date.now() - lastAccessed.getTime()) / (1000 * 60 * 60);
                
                if (item.priority === 'low' && hoursSinceAccess > 24) {
                    // Evict this item
                    await this.evictCacheEntry(item.cacheKey);
                    evictionResults.push({ key: item.cacheKey, reason: 'low_priority_old' });
                }
            }
            
            return evictionResults;
        } catch (error) {
            console.error('Cache eviction error:', error);
            return [];
        }
    }

    // Evict specific cache entry
    async evictCacheEntry(cacheKey) {
        try {
            const command = new DeleteItemCommand({
                TableName: this.tableName,
                Key: marshall({ cacheKey })
            });

            await this.client.send(command);
            console.log(`Evicted cache entry: ${cacheKey}`);
        } catch (error) {
            console.error('Cache entry eviction error:', error);
        }
    }

    // Get cache statistics for monitoring
    async getCacheStats() {
        try {
            const command = new QueryCommand({
                TableName: this.tableName,
                IndexName: 'CreatedAtIndex', // Assuming we have a GSI on createdAt
                KeyConditionExpression: 'createdAt BETWEEN :start AND :end',
                ExpressionAttributeValues: marshall({
                    ':start': new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), // Last 24 hours
                    ':end': new Date().toISOString()
                })
            });

            const result = await this.client.send(command);
            const items = result.Items?.map(item => unmarshall(item)) || [];
            
            const totalEntries = items.length;
            const totalHits = items.reduce((sum, item) => sum + (item.hitCount || 0), 0);
            const avgHitCount = totalEntries > 0 ? totalHits / totalEntries : 0;

            return {
                totalEntries,
                totalHits,
                avgHitCount,
                cacheHitRate: totalHits > 0 ? (totalHits / (totalHits + totalEntries)) : 0
            };
        } catch (error) {
            console.error('Cache stats error:', error);
            return { totalEntries: 0, totalHits: 0, avgHitCount: 0, cacheHitRate: 0 };
        }
    }

    // Clear expired cache entries (for cleanup jobs)
    async clearExpiredEntries() {
        try {
            const currentTime = Math.floor(Date.now() / 1000);
            
            // This would typically be done with a batch operation
            // For simplicity, showing the concept
            const command = new QueryCommand({
                TableName: this.tableName,
                FilterExpression: 'expiresAt < :currentTime',
                ExpressionAttributeValues: marshall({
                    ':currentTime': currentTime
                })
            });

            const result = await this.client.send(command);
            console.log(`Found ${result.Items?.length || 0} expired cache entries`);
            
            // In production, you'd batch delete these items
            return result.Items?.length || 0;
        } catch (error) {
            console.error('Cache cleanup error:', error);
            return 0;
        }
    }
}

export default CacheService;