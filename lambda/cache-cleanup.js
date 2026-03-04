// lambda/cache-cleanup.js
// Lambda function for cleaning up expired cache entries

import { DynamoDBClient, ScanCommand, BatchWriteItemCommand } from "@aws-sdk/client-dynamodb";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";

const dynamodb = new DynamoDBClient({ region: process.env.AWS_REGION });
const cloudwatch = new CloudWatchClient({ region: process.env.AWS_REGION });

export const handler = async (event) => {
    console.log('Starting cache cleanup process...');
    
    const tableName = process.env.CACHE_TABLE_NAME;
    const currentTime = Math.floor(Date.now() / 1000);
    
    let totalScanned = 0;
    let totalDeleted = 0;
    let lastEvaluatedKey = null;
    
    try {
        do {
            // Scan for expired entries
            const scanParams = {
                TableName: tableName,
                FilterExpression: 'expiresAt < :currentTime',
                ExpressionAttributeValues: {
                    ':currentTime': { N: currentTime.toString() }
                },
                ProjectionExpression: 'cacheKey',
                Limit: 100, // Process in batches
                ...(lastEvaluatedKey && { ExclusiveStartKey: lastEvaluatedKey })
            };
            
            const scanResult = await dynamodb.send(new ScanCommand(scanParams));
            totalScanned += scanResult.Count || 0;
            
            if (scanResult.Items && scanResult.Items.length > 0) {
                // Batch delete expired items
                const deleteRequests = scanResult.Items.map(item => ({
                    DeleteRequest: {
                        Key: {
                            cacheKey: item.cacheKey
                        }
                    }
                }));
                
                // Split into chunks of 25 (DynamoDB batch limit)
                const chunks = chunkArray(deleteRequests, 25);
                
                for (const chunk of chunks) {
                    const batchWriteParams = {
                        RequestItems: {
                            [tableName]: chunk
                        }
                    };
                    
                    await dynamodb.send(new BatchWriteItemCommand(batchWriteParams));
                    totalDeleted += chunk.length;
                }
                
                console.log(`Deleted ${scanResult.Items.length} expired cache entries`);
            }
            
            lastEvaluatedKey = scanResult.LastEvaluatedKey;
            
        } while (lastEvaluatedKey);
        
        // Publish metrics to CloudWatch
        await publishCleanupMetrics(totalScanned, totalDeleted);
        
        console.log(`Cache cleanup completed. Scanned: ${totalScanned}, Deleted: ${totalDeleted}`);
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: 'Cache cleanup completed successfully',
                totalScanned,
                totalDeleted,
                timestamp: new Date().toISOString()
            })
        };
        
    } catch (error) {
        console.error('Cache cleanup failed:', error);
        
        // Publish error metric
        await publishErrorMetric(error.message);
        
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: 'Cache cleanup failed',
                message: error.message,
                timestamp: new Date().toISOString()
            })
        };
    }
};

// Helper function to chunk array into smaller arrays
function chunkArray(array, chunkSize) {
    const chunks = [];
    for (let i = 0; i < array.length; i += chunkSize) {
        chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
}

// Publish cleanup metrics to CloudWatch
async function publishCleanupMetrics(totalScanned, totalDeleted) {
    try {
        const metricData = [
            {
                MetricName: 'CacheEntriesScanned',
                Value: totalScanned,
                Unit: 'Count',
                Timestamp: new Date()
            },
            {
                MetricName: 'CacheEntriesDeleted',
                Value: totalDeleted,
                Unit: 'Count',
                Timestamp: new Date()
            },
            {
                MetricName: 'CacheCleanupSuccess',
                Value: 1,
                Unit: 'Count',
                Timestamp: new Date()
            }
        ];
        
        const command = new PutMetricDataCommand({
            Namespace: 'AIGameGenerator/Cache',
            MetricData: metricData
        });
        
        await cloudwatch.send(command);
        console.log('Cleanup metrics published to CloudWatch');
    } catch (error) {
        console.error('Failed to publish cleanup metrics:', error);
    }
}

// Publish error metric to CloudWatch
async function publishErrorMetric(errorMessage) {
    try {
        const metricData = [
            {
                MetricName: 'CacheCleanupErrors',
                Value: 1,
                Unit: 'Count',
                Timestamp: new Date(),
                Dimensions: [
                    {
                        Name: 'ErrorType',
                        Value: 'CleanupFailure'
                    }
                ]
            }
        ];
        
        const command = new PutMetricDataCommand({
            Namespace: 'AIGameGenerator/Cache',
            MetricData: metricData
        });
        
        await cloudwatch.send(command);
    } catch (error) {
        console.error('Failed to publish error metric:', error);
    }
}