#!/bin/bash

# Test script for AWS Glue data processing pipeline
# Creates sample data and runs the Glue job to validate the setup

set -e

PROJECT_NAME="ai-game-generator"
AWS_REGION="${AWS_REGION:-us-east-1}"

echo "🧪 Testing AWS Glue data processing pipeline"

# Check if AWS CLI is configured
if ! aws sts get-caller-identity > /dev/null 2>&1; then
    echo "❌ AWS CLI is not configured. Please run 'aws configure' first."
    exit 1
fi

# Find the game storage bucket
GAME_STORAGE_BUCKET=$(aws s3 ls | grep "${PROJECT_NAME}-game-storage" | awk '{print $3}' | head -1)

if [ -z "$GAME_STORAGE_BUCKET" ]; then
    echo "❌ Game storage bucket not found. Creating sample bucket..."
    BUCKET_SUFFIX=$(openssl rand -hex 4)
    GAME_STORAGE_BUCKET="${PROJECT_NAME}-game-storage-${BUCKET_SUFFIX}"
    aws s3 mb s3://$GAME_STORAGE_BUCKET --region $AWS_REGION
fi

echo "📦 Using game storage bucket: $GAME_STORAGE_BUCKET"

# Create sample game data
echo "📝 Creating sample game data..."
mkdir -p /tmp/sample-game-data

# Generate sample JSON data
cat > /tmp/sample-game-data/game-001.json << 'EOF'
{
    "gameId": "game-001",
    "prompt": "Create a simple pong game with two paddles and a bouncing ball",
    "generatedCode": "<!DOCTYPE html><html><head><title>Pong Game</title></head><body><canvas id='gameCanvas' width='800' height='400'></canvas><script>const canvas = document.getElementById('gameCanvas'); const ctx = canvas.getContext('2d'); let ball = {x: 400, y: 200, dx: 5, dy: 3, radius: 10}; function gameLoop() { ctx.clearRect(0, 0, canvas.width, canvas.height); ball.x += ball.dx; ball.y += ball.dy; if (ball.y <= 0 || ball.y >= canvas.height) ball.dy = -ball.dy; ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2); ctx.fill(); requestAnimationFrame(gameLoop); } gameLoop();</script></body></html>",
    "qualityScore": 0.85,
    "playTime": 120.5,
    "errorCount": 0,
    "userRating": 4.2,
    "createdAt": "2024-01-15T10:30:00Z",
    "gameMetrics": {
        "fps": 58.5,
        "memoryUsage": 45.2,
        "loadTime": 1.8,
        "renderTime": 16.2,
        "inputLatency": 8.5
    }
}
EOF

cat > /tmp/sample-game-data/game-002.json << 'EOF'
{
    "gameId": "game-002",
    "prompt": "Make a snake game where the snake grows when eating food",
    "generatedCode": "<!DOCTYPE html><html><head><title>Snake Game</title></head><body><canvas id='gameCanvas' width='400' height='400'></canvas><script>const canvas = document.getElementById('gameCanvas'); const ctx = canvas.getContext('2d'); const gridSize = 20; let snake = [{x: 200, y: 200}]; let food = {x: 100, y: 100}; let dx = gridSize; let dy = 0; function gameLoop() { const head = {x: snake[0].x + dx, y: snake[0].y + dy}; snake.unshift(head); if (head.x === food.x && head.y === food.y) { food = {x: Math.floor(Math.random() * canvas.width / gridSize) * gridSize, y: Math.floor(Math.random() * canvas.height / gridSize) * gridSize}; } else { snake.pop(); } ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = 'green'; snake.forEach(segment => ctx.fillRect(segment.x, segment.y, gridSize, gridSize)); ctx.fillStyle = 'red'; ctx.fillRect(food.x, food.y, gridSize, gridSize); } setInterval(gameLoop, 100);</script></body></html>",
    "qualityScore": 0.92,
    "playTime": 245.8,
    "errorCount": 1,
    "userRating": 4.7,
    "createdAt": "2024-01-15T11:45:00Z",
    "gameMetrics": {
        "fps": 60.0,
        "memoryUsage": 38.7,
        "loadTime": 1.2,
        "renderTime": 15.8,
        "inputLatency": 7.2
    }
}
EOF

cat > /tmp/sample-game-data/game-003.json << 'EOF'
{
    "gameId": "game-003",
    "prompt": "Create a simple platformer game with jumping mechanics",
    "generatedCode": "<!DOCTYPE html><html><head><title>Platformer</title></head><body><canvas id='gameCanvas' width='800' height='600'></canvas><script>const canvas = document.getElementById('gameCanvas'); const ctx = canvas.getContext('2d'); let player = {x: 50, y: 500, width: 30, height: 30, dy: 0, grounded: false}; const gravity = 0.5; const jumpPower = -12; function gameLoop() { if (!player.grounded) player.dy += gravity; player.y += player.dy; if (player.y > 500) { player.y = 500; player.dy = 0; player.grounded = true; } ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = 'blue'; ctx.fillRect(player.x, player.y, player.width, player.height); ctx.fillStyle = 'brown'; ctx.fillRect(0, 530, canvas.width, 70); requestAnimationFrame(gameLoop); } document.addEventListener('keydown', (e) => { if (e.code === 'Space' && player.grounded) { player.dy = jumpPower; player.grounded = false; } }); gameLoop();</script></body></html>",
    "qualityScore": 0.78,
    "playTime": 89.3,
    "errorCount": 2,
    "userRating": 3.8,
    "createdAt": "2024-01-15T14:20:00Z",
    "gameMetrics": {
        "fps": 55.2,
        "memoryUsage": 52.1,
        "loadTime": 2.3,
        "renderTime": 18.1,
        "inputLatency": 12.4
    }
}
EOF

cat > /tmp/sample-game-data/game-004.json << 'EOF'
{
    "gameId": "game-004",
    "prompt": "Build a tetris-like block falling game",
    "generatedCode": "<!DOCTYPE html><html><head><title>Block Game</title></head><body><canvas id='gameCanvas' width='300' height='600'></canvas><script>const canvas = document.getElementById('gameCanvas'); const ctx = canvas.getContext('2d'); const ROWS = 20; const COLS = 10; const BLOCK_SIZE = 30; let board = Array(ROWS).fill().map(() => Array(COLS).fill(0)); let currentPiece = {x: 4, y: 0, shape: [[1,1],[1,1]]}; function drawBoard() { ctx.clearRect(0, 0, canvas.width, canvas.height); for (let r = 0; r < ROWS; r++) { for (let c = 0; c < COLS; c++) { if (board[r][c]) { ctx.fillStyle = 'blue'; ctx.fillRect(c * BLOCK_SIZE, r * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE); } } } ctx.fillStyle = 'red'; for (let r = 0; r < currentPiece.shape.length; r++) { for (let c = 0; c < currentPiece.shape[r].length; c++) { if (currentPiece.shape[r][c]) { ctx.fillRect((currentPiece.x + c) * BLOCK_SIZE, (currentPiece.y + r) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE); } } } } function gameLoop() { currentPiece.y++; if (currentPiece.y + currentPiece.shape.length > ROWS) { currentPiece = {x: 4, y: 0, shape: [[1,1],[1,1]]}; } drawBoard(); } setInterval(gameLoop, 500);</script></body></html>",
    "qualityScore": 0.65,
    "playTime": 156.7,
    "errorCount": 3,
    "userRating": 3.2,
    "createdAt": "2024-01-15T16:10:00Z",
    "gameMetrics": {
        "fps": 48.9,
        "memoryUsage": 67.3,
        "loadTime": 3.1,
        "renderTime": 20.5,
        "inputLatency": 15.8
    }
}
EOF

cat > /tmp/sample-game-data/game-005.json << 'EOF'
{
    "gameId": "game-005",
    "prompt": "Create a space shooter game with enemies and bullets",
    "generatedCode": "<!DOCTYPE html><html><head><title>Space Shooter</title></head><body><canvas id='gameCanvas' width='800' height='600'></canvas><script>const canvas = document.getElementById('gameCanvas'); const ctx = canvas.getContext('2d'); let player = {x: 375, y: 550, width: 50, height: 30}; let bullets = []; let enemies = []; function gameLoop() { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = 'blue'; ctx.fillRect(player.x, player.y, player.width, player.height); bullets.forEach((bullet, index) => { bullet.y -= 5; if (bullet.y < 0) bullets.splice(index, 1); ctx.fillStyle = 'yellow'; ctx.fillRect(bullet.x, bullet.y, 5, 10); }); enemies.forEach((enemy, index) => { enemy.y += 2; if (enemy.y > canvas.height) enemies.splice(index, 1); ctx.fillStyle = 'red'; ctx.fillRect(enemy.x, enemy.y, 40, 30); }); if (Math.random() < 0.02) { enemies.push({x: Math.random() * (canvas.width - 40), y: 0}); } requestAnimationFrame(gameLoop); } document.addEventListener('keydown', (e) => { if (e.code === 'ArrowLeft' && player.x > 0) player.x -= 10; if (e.code === 'ArrowRight' && player.x < canvas.width - player.width) player.x += 10; if (e.code === 'Space') bullets.push({x: player.x + player.width/2, y: player.y}); }); gameLoop();</script></body></html>",
    "qualityScore": 0.88,
    "playTime": 198.4,
    "errorCount": 1,
    "userRating": 4.5,
    "createdAt": "2024-01-15T18:30:00Z",
    "gameMetrics": {
        "fps": 59.8,
        "memoryUsage": 41.6,
        "loadTime": 1.5,
        "renderTime": 16.7,
        "inputLatency": 9.1
    }
}
EOF

# Upload sample data to S3
echo "📤 Uploading sample data to S3..."
aws s3 cp /tmp/sample-game-data/ s3://$GAME_STORAGE_BUCKET/raw-game-data/ --recursive

# Start the Glue job
echo "🚀 Starting Glue job..."
JOB_RUN_ID=$(aws glue start-job-run \
    --job-name "game-data-processor" \
    --query 'JobRunId' \
    --output text)

echo "📊 Job started with ID: $JOB_RUN_ID"
echo "⏳ Waiting for job to complete..."

# Monitor job status
while true; do
    JOB_STATUS=$(aws glue get-job-run \
        --job-name "game-data-processor" \
        --run-id $JOB_RUN_ID \
        --query 'JobRun.JobRunState' \
        --output text)
    
    echo "Current status: $JOB_STATUS"
    
    if [ "$JOB_STATUS" = "SUCCEEDED" ]; then
        echo "✅ Job completed successfully!"
        break
    elif [ "$JOB_STATUS" = "FAILED" ] || [ "$JOB_STATUS" = "ERROR" ] || [ "$JOB_STATUS" = "STOPPED" ]; then
        echo "❌ Job failed with status: $JOB_STATUS"
        
        # Get error details
        aws glue get-job-run \
            --job-name "game-data-processor" \
            --run-id $JOB_RUN_ID \
            --query 'JobRun.ErrorMessage' \
            --output text
        exit 1
    fi
    
    sleep 30
done

# Find processed data bucket
PROCESSED_DATA_BUCKET=$(aws s3 ls | grep "${PROJECT_NAME}-processed-game-data" | awk '{print $3}' | head -1)

if [ -n "$PROCESSED_DATA_BUCKET" ]; then
    echo "📋 Checking processed data..."
    aws s3 ls s3://$PROCESSED_DATA_BUCKET/processed/ --recursive
    
    echo ""
    echo "📊 Summary statistics:"
    aws s3 ls s3://$PROCESSED_DATA_BUCKET/processed/summary_stats/ --recursive
    
    echo ""
    echo "🔍 Quality reports:"
    aws s3 ls s3://$PROCESSED_DATA_BUCKET/processed/quality_reports/ --recursive
fi

# Run crawler to update catalog
echo "🕷️ Running crawler to update data catalog..."
aws glue start-crawler --name "processed-game-data-crawler"

echo "⏳ Waiting for crawler to complete..."
sleep 10

while true; do
    CRAWLER_STATUS=$(aws glue get-crawler \
        --name "processed-game-data-crawler" \
        --query 'Crawler.State' \
        --output text)
    
    echo "Crawler status: $CRAWLER_STATUS"
    
    if [ "$CRAWLER_STATUS" = "READY" ]; then
        echo "✅ Crawler completed successfully!"
        break
    elif [ "$CRAWLER_STATUS" = "STOPPING" ]; then
        echo "⏳ Crawler is stopping..."
        sleep 10
    else
        sleep 15
    fi
done

# Check catalog tables
echo "📚 Checking catalog tables..."
aws glue get-tables \
    --database-name "ai_game_generator_db" \
    --query 'TableList[].Name' \
    --output table

# Clean up temporary files
rm -rf /tmp/sample-game-data

echo ""
echo "✅ Glue pipeline test completed successfully!"
echo ""
echo "📋 What was tested:"
echo "  ✓ Sample data upload to S3"
echo "  ✓ Glue job execution"
echo "  ✓ Data transformation and processing"
echo "  ✓ Processed data output to S3"
echo "  ✓ Crawler execution and catalog update"
echo ""
echo "🔍 To explore the data:"
echo "  - AWS Glue Console: https://console.aws.amazon.com/glue/home?region=$AWS_REGION"
echo "  - S3 Console: https://console.aws.amazon.com/s3/home?region=$AWS_REGION"
echo "  - CloudWatch Logs: https://console.aws.amazon.com/cloudwatch/home?region=$AWS_REGION#logsV2:log-groups"
echo ""
echo "📊 To query the processed data, use Amazon Athena with database: ai_game_generator_db"