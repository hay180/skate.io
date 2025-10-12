const GAME_WIDTH = 10000;
const GAME_HEIGHT = 10000;
const VIEWPORT_WIDTH = 800;
const VIEWPORT_HEIGHT = 600;
const PENGUIN_SIZE = 18;
let MAX_SPEED = 6.5;
let ACCELERATION = 0.35;
const FRICTION = 0.99;

const COLORS = [
    '#3B82F6', '#EF4444', '#10B981', '#F59E0B',
    '#8B5CF6', '#EC4899', '#14B8A6', '#F97316',
    '#6366F1', '#F43F5E', '#06B6D4', '#84CC16'
];

let ws = null;
let playerId = null;

let gameState = {
    player: { x: 5000, y: 5000, vx: 0, vy: 0, angle: 0, alive: true, kills: 0, trail: [], dashCooldown: 0, dashing: false, dashBoostTimer: 0 },
    otherPlayers: [],
    robots: [],
    cutAreas: [],
    pendingCuts: [],
    playerCount: 1,
    keysPressed: {}
};

function generateRandomName() {
    const adjectives = ['Swift', 'Cool', 'Icy', 'Frosty', 'Arctic', 'Polar', 'Snowy', 'Winter'];
    const nouns = ['Penguin', 'Slider', 'Skater', 'Glider', 'Waddle', 'Flipper'];
    return adjectives[Math.floor(Math.random() * adjectives.length)] +
           nouns[Math.floor(Math.random() * nouns.length)] +
           Math.floor(Math.random() * 999);
}

function startGame() {
    // Get username from input or generate random one
    let playerName = document.getElementById('usernameInput').value.trim();
    if (!playerName) {
        playerName = generateRandomName();
    }

    document.getElementById('menuScreen').classList.remove('active');
    document.getElementById('connectingScreen').classList.add('active');
    connectToServer(playerName);
}

function connectToServer(playerName) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('Connected to server');
        ws.send(JSON.stringify({
            type: 'join',
            name: playerName
        }));
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        switch(data.type) {
            case 'init':
                playerId = data.playerId;
                gameState.player = { ...gameState.player, ...data.player };
                document.getElementById('connectingScreen').classList.remove('active');
                document.getElementById('gameScreen').classList.add('active');
                initGame();
                break;

            case 'playerJoined':
                if (data.player.id !== playerId) {
                    gameState.otherPlayers.push(data.player);
                    gameState.playerCount = data.playerCount;
                    updatePlayerCount();
                }
                break;

            case 'playerLeft':
                gameState.otherPlayers = gameState.otherPlayers.filter(p => p.id !== data.playerId);
                gameState.playerCount = data.playerCount;
                updatePlayerCount();
                break;

            case 'gameState':
                updateGameStateFromServer(data.state);
                break;

            case 'playerUpdate':
                const player = gameState.otherPlayers.find(p => p.id === data.player.id);
                if (player) {
                    Object.assign(player, data.player);
                }
                break;

            case 'cutCompleted':
                if (data.playerId !== playerId) {
                    gameState.pendingCuts.push({
                        polygons: data.polygons,
                        createdAt: Date.now(),
                        id: data.cutId,
                        createdBy: data.createdBy
                    });
                }
                break;

            case 'scoreUpdate':
                // Update player score
                if (data.playerId === playerId) {
                    gameState.player.kills = data.kills;
                } else {
                    const player = gameState.otherPlayers.find(p => p.id === data.playerId);
                    if (player) {
                        player.kills = data.kills;
                    }
                }
                updateLeaderboard();
                break;

            case 'robotUpdate':
                gameState.robots = data.robots;
                break;
        }
    };

    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };

    ws.onclose = () => {
        console.log('Disconnected from server');
        setTimeout(() => {
            if (document.getElementById('gameScreen').classList.contains('active')) {
                console.log('Attempting to reconnect...');
                connectToServer();
            }
        }, 3000);
    };
}

function updateGameStateFromServer(state) {
    gameState.otherPlayers = state.players.filter(p => p.id !== playerId);
    gameState.cutAreas = state.cutAreas || [];
    gameState.playerCount = state.playerCount;
    updatePlayerCount();
}

function initGame() {
    window.addEventListener('keydown', (e) => {
        gameState.keysPressed[e.key.toLowerCase()] = true;
    });

    window.addEventListener('keyup', (e) => {
        gameState.keysPressed[e.key.toLowerCase()] = false;
    });

    gameLoop();
}

function checkSelfIntersection(trail) {
    if (trail.length < 10) return -1;

    const lastPoint = trail[trail.length - 1];
    const secondLastPoint = trail[trail.length - 2];

    for (let i = 0; i < trail.length - 5; i++) {
        const p1 = trail[i];
        const p2 = trail[i + 1];

        if (lineSegmentsIntersect(p1, p2, secondLastPoint, lastPoint)) {
            return i;
        }
    }
    return -1;
}

function lineSegmentsIntersect(p1, p2, p3, p4) {
    const ccw = (A, B, C) => {
        return (C.y - A.y) * (B.x - A.x) > (B.y - A.y) * (C.x - A.x);
    };
    return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);
}

function completeCut(trail) {
    if (trail.length < 3) return;

    const simplifiedTrail = trail.length > 200 ?
        trail.filter((_, i) => i % 2 === 0) : trail;

    const newPendingCut = {
        polygons: [simplifiedTrail.map(p => ({ x: p.x, y: p.y }))],
        createdAt: Date.now(),
        id: Date.now(),
        createdBy: playerId  // Track who created this hole
    };

    gameState.pendingCuts.push(newPendingCut);

    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'cutCompleted',
            playerId: playerId,
            polygons: newPendingCut.polygons,
            cutId: newPendingCut.id,
            createdBy: playerId
        }));
    }

    updateTopMessage();
}

function isPointInCutArea(x, y) {
    const recentAreas = gameState.cutAreas.slice(-30);
    for (let area of recentAreas) {
        for (let polygon of area.polygons) {
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (let p of polygon) {
                minX = Math.min(minX, p.x);
                maxX = Math.max(maxX, p.x);
                minY = Math.min(minY, p.y);
                maxY = Math.max(maxY, p.y);
            }

            if (x < minX || x > maxX || y < minY || y > maxY) continue;

            if (pointInPolygon(x, y, polygon)) {
                return { inHole: true, createdBy: area.createdBy };  // Return who created it
            }
        }
    }
    return { inHole: false };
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

function respawnPlayer() {
    gameState.player.x = Math.random() * (GAME_WIDTH - 1000) + 500;
    gameState.player.y = Math.random() * (GAME_HEIGHT - 1000) + 500;
    gameState.player.vx = 0;
    gameState.player.vy = 0;
    gameState.player.alive = true;
    gameState.player.trail = [];
    gameState.player.dashCooldown = 0;
    gameState.player.dashing = false;
    gameState.player.dashBoostTimer = 0;

    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'respawn',
            playerId: playerId,
            x: gameState.player.x,
            y: gameState.player.y
        }));
    }

    updateTopMessage();
}

function updatePlayerCount() {
    document.getElementById('playerCount').textContent = gameState.playerCount;

    const dashCooldownEl = document.getElementById('dashCooldown');
    const p = gameState.player;

    if (p.dashBoostTimer > 0) {
        const seconds = (p.dashBoostTimer / 60).toFixed(1);
        dashCooldownEl.textContent = `⚡ BOOSTING: ${seconds}s`;
        dashCooldownEl.style.color = '#fbbf24';
        dashCooldownEl.style.fontWeight = 'bold';
    } else if (p.dashCooldown > 0) {
        const seconds = (p.dashCooldown / 60).toFixed(1);
        dashCooldownEl.textContent = `⏱️ Cooldown: ${seconds}s`;
        dashCooldownEl.style.color = '#ef4444';
        dashCooldownEl.style.fontWeight = 'normal';
    } else {
        dashCooldownEl.textContent = '⚡ Dash: READY';
        dashCooldownEl.style.color = '#10b981';
        dashCooldownEl.style.fontWeight = 'bold';
    }
}

function updateTopMessage() {
    const msg = document.getElementById('topMessage');
    const player = gameState.player;

    if (!player.alive) {
        msg.style.display = 'block';
        msg.style.background = 'rgba(239, 68, 68, 0.95)';
        msg.style.color = 'white';
        msg.textContent = '💀 You fell! Respawning...';
    } else if (player.dashBoostTimer > 0) {
        msg.style.display = 'block';
        msg.style.background = 'rgba(251, 191, 36, 0.95)';
        msg.style.color = 'white';
        msg.textContent = '⚡ DASH BOOST ACTIVE!';
        msg.classList.add('pulse');
    } else if (gameState.pendingCuts.length > 0) {
        msg.style.display = 'block';
        msg.style.background = 'rgba(234, 179, 8, 0.95)';
        msg.style.color = 'white';
        msg.textContent = '🕳️ Hole forming...';
        msg.classList.add('pulse');
    } else if (player.trail.length > 50) {
        msg.style.display = 'block';
        msg.style.background = 'rgba(59, 130, 246, 0.95)';
        msg.style.color = 'white';
        msg.textContent = '✂️ Making a trail!';
        msg.classList.remove('pulse');
    } else {
        msg.style.display = 'none';
        msg.classList.remove('pulse');
    }
}

function updateLeaderboard() {
    const allPlayers = [
        { name: 'You', ...gameState.player, color: COLORS[0] },
        ...gameState.otherPlayers
    ];

    const sorted = allPlayers
        .filter(p => p.alive)
        .sort((a, b) => {
            if (a.alive !== b.alive) return a.alive ? -1 : 1;
            return b.kills - a.kills;
        })
        .slice(0, 8);

    const html = sorted.map(p => {
        const name = p.name || 'You';
        const isBold = name === 'You';
        return `<div class="leaderboard-entry">
            <span style="${isBold ? 'font-weight: bold;' : ''}">
                <span style="color: ${p.color}">●</span> ${name}
            </span>
            <span style="font-family: monospace; color: #6b7280;">${p.kills}</span>
        </div>`;
    }).join('');

    document.getElementById('leaderboardContent').innerHTML = html;
}

function updateMinimap() {
    const canvas = document.querySelector('.minimap-canvas');
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(0, 0, 120, 120);

    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 120, 120);

    if (gameState.player.alive) {
        const x = (gameState.player.x / GAME_WIDTH) * 120;
        const y = (gameState.player.y / GAME_HEIGHT) * 120;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
    }

    gameState.otherPlayers.filter(p => p.alive).forEach(p => {
        const x = (p.x / GAME_WIDTH) * 120;
        const y = (p.y / GAME_HEIGHT) * 120;
        ctx.fillStyle = '#9ca3af';
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
    });

    gameState.robots.filter(r => r.alive).forEach(r => {
        const x = (r.x / GAME_WIDTH) * 120;
        const y = (r.y / GAME_HEIGHT) * 120;
        ctx.fillStyle = '#10b981';
        ctx.fillRect(x - 3, y - 3, 6, 6);
    });
}

function gameLoop() {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const now = Date.now();

    // Process pending cuts
    gameState.pendingCuts = gameState.pendingCuts.filter(cut => {
        if (now - cut.createdAt >= 400) {
            gameState.cutAreas.push({ polygons: cut.polygons, id: cut.id });
            if (gameState.cutAreas.length > 50) {
                gameState.cutAreas = gameState.cutAreas.slice(-40);
            }
            return false;
        }
        return true;
    });

    // Update player
    if (gameState.player.alive) {
        let p = gameState.player;

        if (gameState.keysPressed['w'] || gameState.keysPressed['arrowup']) p.vy -= ACCELERATION;
        if (gameState.keysPressed['s'] || gameState.keysPressed['arrowdown']) p.vy += ACCELERATION;
        if (gameState.keysPressed['a'] || gameState.keysPressed['arrowleft']) p.vx -= ACCELERATION;
        if (gameState.keysPressed['d'] || gameState.keysPressed['arrowright']) p.vx += ACCELERATION;

        if (p.dashBoostTimer > 0) {
            p.dashBoostTimer--;
        }

        if (MAX_SPEED === 15.0 && p.dashBoostTimer === 0) {
            MAX_SPEED = 6.5;
            ACCELERATION = 0.35;
        }

        if (gameState.keysPressed['shift'] && p.dashCooldown === 0 && !p.dashing) {
            p.dashing = true;
            p.dashCooldown = 1200;
            p.dashBoostTimer = 300;
            MAX_SPEED = 15.0;
            ACCELERATION = 0.55;
            const dashSpeed = 140;
            p.vx += Math.cos(p.angle) * dashSpeed;
            p.vy += Math.sin(p.angle) * dashSpeed;
        }

        if (p.dashing) {
            p.dashing = false;
        }

        if (p.dashCooldown > 0) {
            p.dashCooldown--;
        }

        p.vx *= FRICTION;
        p.vy *= FRICTION;

        const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (speed > MAX_SPEED) {
            p.vx = (p.vx / speed) * MAX_SPEED;
            p.vy = (p.vy / speed) * MAX_SPEED;
        }

        p.x += p.vx;
        p.y += p.vy;

        if (p.x < PENGUIN_SIZE) { p.x = PENGUIN_SIZE; p.vx = Math.abs(p.vx) * 0.7; }
        if (p.x > GAME_WIDTH - PENGUIN_SIZE) { p.x = GAME_WIDTH - PENGUIN_SIZE; p.vx = -Math.abs(p.vx) * 0.7; }
        if (p.y < PENGUIN_SIZE) { p.y = PENGUIN_SIZE; p.vy = Math.abs(p.vy) * 0.7; }
        if (p.y > GAME_HEIGHT - PENGUIN_SIZE) { p.y = GAME_HEIGHT - PENGUIN_SIZE; p.vy = -Math.abs(p.vy) * 0.7; }

        if (Math.abs(p.vx) > 0.1 || Math.abs(p.vy) > 0.1) {
            p.angle = Math.atan2(p.vy, p.vx);
        }

        if (speed > 1) {
            p.trail.push({ x: p.x, y: p.y });

            const intersectIndex = checkSelfIntersection(p.trail);
            if (intersectIndex >= 0) {
                const loop = p.trail.slice(intersectIndex);
                completeCut(loop);
                p.trail = [];
            }

            if (p.trail.length > 500) {
                p.trail = p.trail.slice(-400);
            }
        }

        const holeCheck = isPointInCutArea(p.x, p.y);
        if (holeCheck.inHole) {
            p.alive = false;
            updateTopMessage();

            // Award point to hole creator
            if (holeCheck.createdBy && holeCheck.createdBy !== playerId && ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                    type: 'playerKilled',
                    killerId: holeCheck.createdBy,
                    victimId: playerId
                }));
            }

            setTimeout(respawnPlayer, 2000);
        }

        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'playerUpdate',
                player: {
                    id: playerId,
                    x: p.x,
                    y: p.y,
                    vx: p.vx,
                    vy: p.vy,
                    angle: p.angle,
                    alive: p.alive,
                    kills: p.kills,
                    trail: p.trail.slice(-50),
                    dashBoostTimer: p.dashBoostTimer
                }
            }));
        }
    }

    // Draw
    ctx.fillStyle = '#E0F7FF';
    ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    const cameraX = gameState.player.alive ? gameState.player.x - VIEWPORT_WIDTH / 2 : 0;
    const cameraY = gameState.player.alive ? gameState.player.y - VIEWPORT_HEIGHT / 2 : 0;

    ctx.save();
    ctx.translate(-cameraX, -cameraY);

    // Draw ice grid
    ctx.strokeStyle = '#B3E5FC';
    ctx.lineWidth = 1;
    const startX = Math.floor(cameraX / 50) * 50;
    const endX = Math.ceil((cameraX + VIEWPORT_WIDTH) / 50) * 50;
    const startY = Math.floor(cameraY / 50) * 50;
    const endY = Math.ceil((cameraY + VIEWPORT_HEIGHT) / 50) * 50;

    for (let i = startX; i < endX; i += 50) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, GAME_HEIGHT);
        ctx.stroke();
    }
    for (let i = startY; i < endY; i += 50) {
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(GAME_WIDTH, i);
        ctx.stroke();
    }

    ctx.strokeStyle = '#0074D9';
    ctx.lineWidth = 8;
    ctx.strokeRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Draw pending cuts
    gameState.pendingCuts.forEach(cut => {
        cut.polygons.forEach(polygon => {
            const inViewport = polygon.some(p =>
                p.x >= cameraX - 100 && p.x <= cameraX + VIEWPORT_WIDTH + 100 &&
                p.y >= cameraY - 100 && p.y <= cameraY + VIEWPORT_HEIGHT + 100
            );

            if (!inViewport) return;

            const age = now - cut.createdAt;
            const progress = Math.min(age / 400, 1);

            const r = Math.floor(0 + (0 - 0) * progress);
            const g = Math.floor(116 + (31 - 116) * progress);
            const b = Math.floor(217 + (63 - 217) * progress);
            const alpha = 0.3 + (0.7 * progress);

            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(polygon[0].x, polygon[0].y);
            polygon.forEach(p => ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = `rgba(0, 116, 217, ${1 - progress * 0.5})`;
            ctx.lineWidth = 3;
            ctx.stroke();
        });
    });

    // Draw cut areas
    gameState.cutAreas.forEach(area => {
        area.polygons.forEach(polygon => {
            const inViewport = polygon.some(p =>
                p.x >= cameraX - 100 && p.x <= cameraX + VIEWPORT_WIDTH + 100 &&
                p.y >= cameraY - 100 && p.y <= cameraY + VIEWPORT_HEIGHT + 100
            );

            if (!inViewport) return;

            const gradient = ctx.createRadialGradient(
                polygon[0].x, polygon[0].y, 0,
                polygon[0].x, polygon[0].y, 100
            );
            gradient.addColorStop(0, '#001f3f');
            gradient.addColorStop(1, '#003d7a');
            ctx.fillStyle = gradient;

            ctx.beginPath();
            ctx.moveTo(polygon[0].x, polygon[0].y);
            polygon.forEach(p => ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#0074D9';
            ctx.lineWidth = 2;
            ctx.stroke();
        });
    });

    // Draw trails
    const allEntities = [{ ...gameState.player, color: COLORS[0] }, ...gameState.otherPlayers];
    allEntities.forEach(entity => {
        if (!entity.alive || entity.trail.length === 0) return;

        const inViewport = entity.x >= cameraX - 50 && entity.x <= cameraX + VIEWPORT_WIDTH + 50 &&
            entity.y >= cameraY - 50 && entity.y <= cameraY + VIEWPORT_HEIGHT + 50;

        if (!inViewport) return;

        ctx.strokeStyle = entity.color;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(entity.trail[0].x, entity.trail[0].y);
        entity.trail.forEach(p => ctx.lineTo(p.x, p.y));
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
    });

    // Draw penguins
    allEntities.forEach((entity, idx) => {
        if (!entity.alive) return;

        const inViewport = entity.x >= cameraX - 50 && entity.x <= cameraX + VIEWPORT_WIDTH + 50 &&
            entity.y >= cameraY - 50 && entity.y <= cameraY + VIEWPORT_HEIGHT + 50;

        if (!inViewport) return;

        if (idx === 0 && gameState.player.dashCooldown > 1170) {
            ctx.shadowColor = '#60A5FA';
            ctx.shadowBlur = 35;
        }

        if (idx === 0 && gameState.player.dashBoostTimer > 0) {
            ctx.shadowColor = '#FBBF24';
            ctx.shadowBlur = 30;

            ctx.globalAlpha = 0.3;
            ctx.fillStyle = '#FBBF24';
            for (let i = 1; i <= 3; i++) {
                const trailX = entity.x - Math.cos(entity.angle) * i * 8;
                const trailY = entity.y - Math.sin(entity.angle) * i * 8;
                ctx.beginPath();
                ctx.arc(trailX, trailY, 14, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1.0;
        }

        ctx.fillStyle = '#2D3748';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 10, 0, Math.PI * 2);
        ctx.fill();

        const beakX = entity.x + Math.cos(entity.angle) * 12;
        const beakY = entity.y + Math.sin(entity.angle) * 12;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(beakX, beakY, 4, 0, Math.PI * 2);
        ctx.fill();

        const eye1X = entity.x + Math.cos(entity.angle - 0.3) * 6;
        const eye1Y = entity.y + Math.sin(entity.angle - 0.3) * 6;
        const eye2X = entity.x + Math.cos(entity.angle + 0.3) * 6;
        const eye2Y = entity.y + Math.sin(entity.angle + 0.3) * 6;

        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(eye1X, eye1Y, 2, 0, Math.PI * 2);
        ctx.arc(eye2X, eye2Y, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = entity.color || COLORS[idx];
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 18, 0, Math.PI * 2);
        ctx.stroke();

        if (idx === 0 && gameState.player.dashBoostTimer > 0) {
            const speed = Math.sqrt(gameState.player.vx ** 2 + gameState.player.vy ** 2);
            const intensity = Math.min(speed / 15.0, 1);

            ctx.strokeStyle = `rgba(251, 191, 36, ${0.7 * intensity})`;
            ctx.lineWidth = 3;

            for (let i = 0; i < 5; i++) {
                const lineAngle = entity.angle + Math.PI;
                const startDist = 30 + i * 12;
                const endDist = startDist + 20;
                const offset = (Math.sin(Date.now() / 100 + i) * 3);

                ctx.beginPath();
                ctx.moveTo(
                    entity.x + Math.cos(lineAngle) * startDist + offset,
                    entity.y + Math.sin(lineAngle) * startDist + offset
                );
                ctx.lineTo(
                    entity.x + Math.cos(lineAngle) * endDist + offset,
                    entity.y + Math.sin(lineAngle) * endDist + offset
                );
                ctx.stroke();
            }
        }

        ctx.shadowBlur = 0;

        if (entity.name) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.fillRect(entity.x - 40, entity.y - 35, 80, 16);
            ctx.fillStyle = 'white';
            ctx.font = '11px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(entity.name, entity.x, entity.y - 27);
        }
    });

    // Draw robots
    gameState.robots.forEach(robot => {
        if (!robot.alive) return;

        const inViewport = robot.x >= cameraX - 50 && robot.x <= cameraX + VIEWPORT_WIDTH + 50 &&
            robot.y >= cameraY - 50 && robot.y <= cameraY + VIEWPORT_HEIGHT + 50;

        if (!inViewport) return;

        ctx.fillStyle = '#6B7280';
        ctx.fillRect(robot.x - 12, robot.y - 12, 24, 24);

        ctx.fillStyle = '#9CA3AF';
        ctx.fillRect(robot.x - 10, robot.y - 10, 20, 20);

        if (robot.repairing) {
            ctx.fillStyle = '#10B981';
            ctx.beginPath();
            ctx.arc(robot.x, robot.y, 4, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.fillStyle = '#3B82F6';
            ctx.beginPath();
            ctx.arc(robot.x, robot.y, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.strokeStyle = '#374151';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(robot.x, robot.y - 10);
        ctx.lineTo(robot.x, robot.y - 16);
        ctx.stroke();

        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(robot.x, robot.y - 16, 2, 0, Math.PI * 2);
        ctx.fill();

        if (!robot.repairing) {
            const arrowX = robot.x + Math.cos(robot.angle) * 15;
            const arrowY = robot.y + Math.sin(robot.angle) * 15;
            ctx.strokeStyle = '#60A5FA';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(robot.x, robot.y);
            ctx.lineTo(arrowX, arrowY);
            ctx.stroke();
        }

        if (robot.repairing) {
            const barWidth = 30;
            const barHeight = 4;
            const progress = robot.repairProgress / 60;

            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            ctx.fillRect(robot.x - barWidth/2, robot.y + 18, barWidth, barHeight);

            ctx.fillStyle = '#10B981';
            ctx.fillRect(robot.x - barWidth/2, robot.y + 18, barWidth * progress, barHeight);
        }

        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(robot.x - 25, robot.y - 28, 50, 14);
        ctx.fillStyle = '#10B981';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('🔧 REPAIR', robot.x, robot.y - 18);
    });

    ctx.restore();

    updateTopMessage();
    updateLeaderboard();
    updateMinimap();
    updatePlayerCount();

    requestAnimationFrame(gameLoop);
}
