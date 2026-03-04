// Simple Agent Orchestrator - Fixed Bedrock API calls
const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
const { DynamoDBClient, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

class SimpleAgentOrchestrator {
    constructor() {
        this.bedrock = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });
        this.dynamodb = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
        this.s3 = new S3Client({ region: process.env.AWS_REGION || 'us-east-1' });
    }

    async generateGame(prompt) {
        console.log('Generating game for prompt:', prompt);
        
        try {
            // Generate game using Bedrock Nova Pro
            const gameCode = await this.invokeBedrockModel(prompt);
            
            // Save to S3
            const gameId = this.generateGameId();
            await this.saveGameToS3(gameId, gameCode);
            
            return {
                gameId,
                gameCode,
                status: 'completed'
            };
        } catch (error) {
            console.error('Game generation error:', error);
            throw error;
        }
    }

    async invokeBedrockModel(prompt) {
        const gamePrompt = `Create a complete HTML5 game based on this request: ${prompt}

Generate a self-contained HTML file with:
- Canvas-based 2D graphics
- Game loop with requestAnimationFrame
- User input handling
- Score system
- Clean, commented code

Return only the complete HTML code.`;

        // Fixed: Proper message format for Bedrock Nova Pro
        const messages = [
            {
                role: "user",
                content: [
                    {
                        type: "text",
                        text: gamePrompt
                    }
                ]
            }
        ];

        const command = new InvokeModelCommand({
            modelId: 'amazon.nova-pro-v1:0',
            body: JSON.stringify({
                messages: messages,
                max_tokens: 4000,
                temperature: 0.7,
                top_p: 0.9
            }),
            contentType: 'application/json',
            accept: 'application/json'
        });

        const response = await this.bedrock.send(command);
        const responseBody = JSON.parse(new TextDecoder().decode(response.body));
        
        return responseBody.output?.message?.content?.[0]?.text || this.getFallbackGame();
    }

    generateGameId() {
        return 'game-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    }

    async saveGameToS3(gameId, gameCode) {
        try {
            const command = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET || 'ai-game-generator-assets',
                Key: `games/${gameId}.html`,
                Body: gameCode,
                ContentType: 'text/html'
            });

            await this.s3.send(command);
            console.log('Game saved to S3');
        } catch (error) {
            console.error('S3 save error:', error);
            // Don't throw - game generation can continue without S3
        }
    }

    async saveToDynamoDB(sessionId, gameData) {
        if (!process.env.DYNAMODB_TABLE) {
            console.log('No DynamoDB table configured, skipping save');
            return;
        }

        try {
            const command = new PutItemCommand({
                TableName: process.env.DYNAMODB_TABLE,
                Item: {
                    sessionId: { S: sessionId },
                    gameId: { S: gameData.gameId },
                    gameCode: { S: gameData.gameCode },
                    timestamp: { S: new Date().toISOString() }
                }
            });

            await this.dynamodb.send(command);
        } catch (error) {
            console.error('DynamoDB save error:', error);
        }
    }

    getFallbackGame() {
        return `<!DOCTYPE html>
<html>
<head>
    <title>Simple Platformer Game</title>
    <style>
        body { margin: 0; padding: 20px; font-family: Arial, sans-serif; }
        canvas { border: 2px solid #333; display: block; margin: 0 auto; }
        .controls { text-align: center; margin-top: 10px; }
    </style>
</head>
<body>
    <canvas id="gameCanvas" width="800" height="400"></canvas>
    <div class="controls">
        <p>Use ARROW KEYS to move and SPACE to jump!</p>
        <p>Score: <span id="score">0</span></p>
    </div>

    <script>
        const canvas = document.getElementById('gameCanvas');
        const ctx = canvas.getContext('2d');
        const scoreElement = document.getElementById('score');

        // Game state
        let score = 0;
        let gameRunning = true;

        // Player object
        const player = {
            x: 50,
            y: 300,
            width: 30,
            height: 30,
            velocityY: 0,
            onGround: false,
            color: '#ff6b6b'
        };

        // Platforms
        const platforms = [
            { x: 0, y: 350, width: 800, height: 50 },
            { x: 200, y: 280, width: 100, height: 20 },
            { x: 400, y: 220, width: 100, height: 20 },
            { x: 600, y: 160, width: 100, height: 20 }
        ];

        // Collectibles
        const coins = [
            { x: 230, y: 250, collected: false },
            { x: 430, y: 190, collected: false },
            { x: 630, y: 130, collected: false }
        ];

        // Input handling
        const keys = {};
        document.addEventListener('keydown', (e) => keys[e.code] = true);
        document.addEventListener('keyup', (e) => keys[e.code] = false);

        // Game physics
        const gravity = 0.5;
        const jumpPower = -12;
        const moveSpeed = 5;

        function updatePlayer() {
            // Horizontal movement
            if (keys['ArrowLeft'] && player.x > 0) {
                player.x -= moveSpeed;
            }
            if (keys['ArrowRight'] && player.x < canvas.width - player.width) {
                player.x += moveSpeed;
            }

            // Jumping
            if (keys['Space'] && player.onGround) {
                player.velocityY = jumpPower;
                player.onGround = false;
            }

            // Apply gravity
            player.velocityY += gravity;
            player.y += player.velocityY;

            // Platform collision
            player.onGround = false;
            platforms.forEach(platform => {
                if (player.x < platform.x + platform.width &&
                    player.x + player.width > platform.x &&
                    player.y < platform.y + platform.height &&
                    player.y + player.height > platform.y) {
                    
                    if (player.velocityY > 0) { // Falling
                        player.y = platform.y - player.height;
                        player.velocityY = 0;
                        player.onGround = true;
                    }
                }
            });

            // Coin collection
            coins.forEach(coin => {
                if (!coin.collected &&
                    player.x < coin.x + 20 &&
                    player.x + player.width > coin.x &&
                    player.y < coin.y + 20 &&
                    player.y + player.height > coin.y) {
                    
                    coin.collected = true;
                    score += 10;
                    scoreElement.textContent = score;
                }
            });
        }

        function draw() {
            // Clear canvas
            ctx.fillStyle = '#87CEEB';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Draw platforms
            ctx.fillStyle = '#8B4513';
            platforms.forEach(platform => {
                ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
            });

            // Draw player
            ctx.fillStyle = player.color;
            ctx.fillRect(player.x, player.y, player.width, player.height);

            // Draw coins
            ctx.fillStyle = '#FFD700';
            coins.forEach(coin => {
                if (!coin.collected) {
                    ctx.beginPath();
                    ctx.arc(coin.x + 10, coin.y + 10, 10, 0, Math.PI * 2);
                    ctx.fill();
                }
            });
        }

        function gameLoop() {
            if (gameRunning) {
                updatePlayer();
                draw();
                requestAnimationFrame(gameLoop);
            }
        }

        // Start the game
        gameLoop();
    </script>
</body>
</html>`;
    }
}

// Lambda handler
exports.handler = async (event, context) => {
    console.log('Lambda function started', event);
    
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
    };

    try {
        const orchestrator = new SimpleAgentOrchestrator();
        
        // Handle CORS preflight
        if (event.httpMethod === 'OPTIONS') {
            return {
                statusCode: 200,
                headers,
                body: ''
            };
        }

        // Parse request body
        const body = JSON.parse(event.body || '{}');
        const prompt = body.prompt || 'Create a simple platformer game';

        // Generate game
        const result = await orchestrator.generateGame(prompt);

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                gameId: result.gameId,
                gameCode: result.gameCode,
                message: 'Game generated successfully!'
            })
        };

    } catch (error) {
        console.error('Handler error:', error);
        
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({
                success: false,
                error: error.message,
                message: 'Game generation failed'
            })
        };
    }
};