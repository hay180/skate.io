const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const GAME_WIDTH = 10000;
const GAME_HEIGHT = 10000;
const ROBOT_SPEED = 3;

// HTTP server for static files
const server = http.createServer((req, res) => {
    let filePath = '.' + req.url;
    if (filePath === './') {
        filePath = './index.html';
    }

    const extname = String(path.extname(filePath)).toLowerCase();
    const mimeTypes = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon'
    };

    const contentType = mimeTypes[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('<h1>404 - File Not Found</h1>', 'utf-8');
            } else {
                res.writeHead(500);
                res.end('Server Error: ' + error.code, 'utf-8');
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});

const PORT = process.env.PORT || 8080;

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Visit http://localhost:${PORT} to play!`);
});

// WebSocket server attached to HTTP server
const wss = new WebSocket.Server({ server });

const COLORS = [
    '#3B82F6', '#EF4444', '#10B981', '#F59E0B',
    '#8B5CF6', '#EC4899', '#14B8A6', '#F97316',
    '#6366F1', '#F43F5E', '#06B6D4', '#84CC16'
];

// Game state
const gameState = {
    players: new Map(),
    robots: [],
    cutAreas: [],
    playerCount: 0
};

// Initialize robots
function initRobots() {
    for (let i = 0; i < 10; i++) {
        gameState.robots.push({
            id: i,
            x: Math.random() * (GAME_WIDTH - 1000) + 500,
            y: Math.random() * (GAME_HEIGHT - 1000) + 500,
            vx: 0,
            vy: 0,
            angle: 0,
            alive: true,
            targetHole: null,
            repairing: false,
            repairProgress: 0
        });
    }
}

initRobots();

// Update robots
function updateRobots() {
    gameState.robots.forEach(robot => {
        if (!robot.alive) {
            if (Math.random() < 0.005) {
                robot.x = Math.random() * (GAME_WIDTH - 1000) + 500;
                robot.y = Math.random() * (GAME_HEIGHT - 1000) + 500;
                robot.alive = true;
                robot.targetHole = null;
                robot.repairing = false;
                robot.repairProgress = 0;
            }
            return;
        }

        // Check if standing in a hole
        if (isPointInCutArea(robot.x, robot.y)) {
            robot.alive = false;
            return;
        }

        // Find nearest hole if don't have target
        if (!robot.targetHole || robot.repairing) {
            let nearestHole = null;
            let minDist = Infinity;

            gameState.cutAreas.forEach(area => {
                if (area.polygons && area.polygons[0] && area.polygons[0][0]) {
                    const holeCenter = area.polygons[0][0];
                    const dist = Math.sqrt((holeCenter.x - robot.x) ** 2 + (holeCenter.y - robot.y) ** 2);
                    if (dist < minDist) {
                        minDist = dist;
                        nearestHole = area;
                    }
                }
            });

            robot.targetHole = nearestHole;
        }

        // Move toward target hole
        if (robot.targetHole && robot.targetHole.polygons && robot.targetHole.polygons[0] && robot.targetHole.polygons[0][0]) {
            const target = robot.targetHole.polygons[0][0];
            const dx = target.x - robot.x;
            const dy = target.y - robot.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < 30) {
                // Start repairing
                robot.repairing = true;
                robot.repairProgress++;

                if (robot.repairProgress > 60) {
                    // Remove the hole
                    gameState.cutAreas = gameState.cutAreas.filter(a => a.id !== robot.targetHole.id);
                    robot.targetHole = null;
                    robot.repairing = false;
                    robot.repairProgress = 0;
                }
            } else {
                // Move toward hole
                robot.repairing = false;
                robot.repairProgress = 0;
                robot.vx = (dx / dist) * ROBOT_SPEED;
                robot.vy = (dy / dist) * ROBOT_SPEED;
                robot.x += robot.vx;
                robot.y += robot.vy;
                robot.angle = Math.atan2(dy, dx);
            }
        } else {
            // No holes - wander around
            if (Math.random() < 0.02) {
                robot.vx = (Math.random() - 0.5) * ROBOT_SPEED;
                robot.vy = (Math.random() - 0.5) * ROBOT_SPEED;
                robot.angle = Math.atan2(robot.vy, robot.vx);
            }
            robot.x += robot.vx;
            robot.y += robot.vy;
        }

        // Keep in bounds
        robot.x = Math.max(30, Math.min(GAME_WIDTH - 30, robot.x));
        robot.y = Math.max(30, Math.min(GAME_HEIGHT - 30, robot.y));
    });

    // Spawn new robots occasionally
    if (Math.random() < 0.001 && gameState.robots.length < 15) {
        gameState.robots.push({
            id: Date.now(),
            x: Math.random() * (GAME_WIDTH - 1000) + 500,
            y: Math.random() * (GAME_HEIGHT - 1000) + 500,
            vx: 0,
            vy: 0,
            angle: 0,
            alive: true,
            targetHole: null,
            repairing: false,
            repairProgress: 0
        });
    }
}

function isPointInCutArea(x, y) {
    const recentAreas = gameState.cutAreas.slice(-30);
    for (let area of recentAreas) {
        for (let polygon of area.polygons) {
            if (pointInPolygon(x, y, polygon)) return true;
        }
    }
    return false;
}

function pointInPolygon(x, y, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x, yi = polygon[i].y;
        const xj = polygon[j].x, yj = polygon[j].y;
        const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

// Broadcast to all clients
function broadcast(data, excludeWs = null) {
    wss.clients.forEach(client => {
        if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(data));
        }
    });
}

// Generate unique ID
function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

wss.on('connection', (ws) => {
    console.log('Client connected');

    ws.on('message', (message) => {
        const data = JSON.parse(message);

        switch(data.type) {
            case 'join':
                // Create new player
                const playerId = generateId();
                const colorIndex = gameState.players.size % COLORS.length;

                const player = {
                    id: playerId,
                    name: data.name,
                    x: Math.random() * (GAME_WIDTH - 1000) + 500,
                    y: Math.random() * (GAME_HEIGHT - 1000) + 500,
                    vx: 0,
                    vy: 0,
                    angle: 0,
                    alive: true,
                    kills: 0,
                    trail: [],
                    color: COLORS[colorIndex]
                };

                gameState.players.set(playerId, player);
                ws.playerId = playerId;
                gameState.playerCount++;

                // Send init to joining player
                ws.send(JSON.stringify({
                    type: 'init',
                    playerId: playerId,
                    player: player
                }));

                // Broadcast new player to all other players
                broadcast({
                    type: 'playerJoined',
                    player: player,
                    playerCount: gameState.playerCount
                }, ws);

                // Send current game state to new player
                ws.send(JSON.stringify({
                    type: 'gameState',
                    state: {
                        players: Array.from(gameState.players.values()),
                        cutAreas: gameState.cutAreas,
                        playerCount: gameState.playerCount
                    }
                }));

                console.log(`Player ${data.name} joined. Total players: ${gameState.playerCount}`);
                break;

            case 'playerUpdate':
                // Update player position
                const updatedPlayer = data.player;
                if (gameState.players.has(updatedPlayer.id)) {
                    gameState.players.set(updatedPlayer.id, {
                        ...gameState.players.get(updatedPlayer.id),
                        ...updatedPlayer
                    });

                    // Broadcast to other players
                    broadcast({
                        type: 'playerUpdate',
                        player: updatedPlayer
                    }, ws);
                }
                break;

            case 'cutCompleted':
                // Add cut area to game state
                const newCut = {
                    polygons: data.polygons,
                    id: data.cutId,
                    createdBy: data.createdBy
                };
                gameState.cutAreas.push(newCut);

                // Limit cut areas
                if (gameState.cutAreas.length > 50) {
                    gameState.cutAreas = gameState.cutAreas.slice(-40);
                }

                // Broadcast to all players
                broadcast({
                    type: 'cutCompleted',
                    playerId: data.playerId,
                    polygons: data.polygons,
                    cutId: data.cutId,
                    createdBy: data.createdBy
                });

                console.log(`Cut completed by player ${data.playerId}`);
                break;

            case 'playerKilled':
                // Award point to killer
                if (gameState.players.has(data.killerId)) {
                    const killer = gameState.players.get(data.killerId);
                    killer.kills = (killer.kills || 0) + 1;

                    // Broadcast score update to all players
                    broadcast({
                        type: 'scoreUpdate',
                        playerId: data.killerId,
                        kills: killer.kills
                    });

                    console.log(`Player ${data.killerId} killed player ${data.victimId}. Score: ${killer.kills}`);
                }
                break;

            case 'respawn':
                // Update respawned player
                if (gameState.players.has(data.playerId)) {
                    const player = gameState.players.get(data.playerId);
                    player.x = data.x;
                    player.y = data.y;
                    player.alive = true;
                    player.trail = [];

                    broadcast({
                        type: 'playerUpdate',
                        player: player
                    });
                }
                break;
        }
    });

    ws.on('close', () => {
        if (ws.playerId) {
            gameState.players.delete(ws.playerId);
            gameState.playerCount--;

            broadcast({
                type: 'playerLeft',
                playerId: ws.playerId,
                playerCount: gameState.playerCount
            });

            console.log(`Player ${ws.playerId} disconnected. Total players: ${gameState.playerCount}`);
        }
    });
});

// Game loop - update robots and broadcast state
setInterval(() => {
    updateRobots();

    // Broadcast robot state periodically (every 500ms to save bandwidth)
    broadcast({
        type: 'robotUpdate',
        robots: gameState.robots
    });
}, 500);

console.log('WebSocket server running on ws://localhost:3000');
