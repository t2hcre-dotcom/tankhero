const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const T = 50;

let player, grid, wallHP, bots = [], bullets = [], items = [], particles = [], exitWall, exit, lasers = [];
let state = { running: false, wave: 1, maxWave: 5, frame: 0 };
let skills = { q: { cd: 0, max: 120 }, w: { cd: 0, max: 220 }, e: { cd: 0, max: 180 }, r: { cd: 0, max: 260 } };
let difficulty = 'medium';
let theme = 'default';
const themes = ['default', 'ice', 'fire', 'forest'];

const equipmentTemplates = {
    weapon: [
        { name: "Basic Cannon", bonus: { damage: 0 } },
        { name: "Plasma Cannon", bonus: { damage: 2 } },
        { name: "Gauss Blaster", bonus: { damage: 3 } }
    ],
    armor: [
        { name: "Light Plating", bonus: { maxHp: 0 } },
        { name: "Reactive Plating", bonus: { maxHp: 5 } },
        { name: "Titanium Shell", bonus: { maxHp: 8 } }
    ],
    boots: [
        { name: "Standard Treads", bonus: { speed: 0 } },
        { name: "Ion Treads", bonus: { speed: 0.1 } },
        { name: "Mag Lev Pads", bonus: { speed: 0.15 } }
    ],
    module: [
        { name: "Targeting Chip", bonus: { critRate: 0 } },
        { name: "Phase Module", bonus: { critRate: 0.05 } },
        { name: "Overclock Array", bonus: { critRate: 0.08 } }
    ]
};

const shopItems = {
    weapon: { name: "Plasma Cannon", bonus: { damage: 2 }, cost: 40 },
    armor: { name: "Reactive Plating", bonus: { maxHp: 5 }, cost: 35 },
    boots: { name: "Ion Treads", bonus: { speed: 0.1 }, cost: 30 },
    module: { name: "Phase Module", bonus: { critRate: 0.05 }, cost: 45 }
};

function getRandomEquipment(slot) {
    const list = equipmentTemplates[slot] || equipmentTemplates.weapon;
    return list[Math.floor(Math.random() * list.length)];
}

function recalcPlayerStats() {
    if (!player) return;
    const oldMaxHp = player.maxHp;
    player.damage = player.baseDamage + (player.equipment.weapon?.bonus.damage || 0);
    player.speed = player.baseSpeed + (player.equipment.boots?.bonus.speed || 0);
    player.maxHp = player.baseHp + (player.equipment.armor?.bonus.maxHp || 0);
    player.critRate = player.baseCritRate + (player.equipment.module?.bonus.critRate || 0);

    // If max HP increased, also increase current HP by the same amount
    const hpIncrease = player.maxHp - oldMaxHp;
    if (hpIncrease > 0) {
        player.hp += hpIncrease;
    }

    player.hp = Math.min(player.hp, player.maxHp);
}

function buyEquipment(type) {
    if (!player) return;
    const item = shopItems[type];
    const message = document.getElementById('shop-message');
    if (!item) return;
    if (player.gold < item.cost) {
        message.innerText = 'Không đủ vàng để mua trang bị này.';
        return;
    }
    player.gold -= item.cost;
    // Upgrade by adding to existing bonus
    if (!player.equipment[type].bonus) player.equipment[type].bonus = {};
    Object.keys(item.bonus).forEach(key => {
        player.equipment[type].bonus[key] = (player.equipment[type].bonus[key] || 0) + item.bonus[key];
    });
    player.equipment[type].name = item.name; // Update name
    recalcPlayerStats();
    updateCharacterUI();
    message.innerText = `Đã mua ${item.name}!`;
}

function equipPlayer(type) {
    if (!player || !equipmentTemplates[type]) return;
    player.equipment[type] = getRandomEquipment(type);
    recalcPlayerStats();
    updateCharacterUI();
}

function resize() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
window.onresize = resize; resize();

function startGame() {
    document.getElementById('menu-start').classList.add('hidden');
    initLevel();
    state.running = true;
    requestAnimationFrame(loop);
}

function initLevel() {
    const cols = Math.ceil(canvas.width / T);
    const rows = Math.ceil(canvas.height / T);
    grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => Math.random() < 0.15 ? 1 : 0));
    wallHP = Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0));

    // Add some destructible walls
    let destructibleCount = 0;
    while (destructibleCount < 10) {
        let x = Math.floor(Math.random() * cols);
        let y = Math.floor(Math.random() * rows);
        if (grid[y][x] === 0) {
            grid[y][x] = 2;
            wallHP[y][x] = 1;
            destructibleCount++;
        }
    }

    const prevEquipment = player?.equipment;
    const prevGold = player?.gold || 0;
    const prevBaseDamage = player?.baseDamage || 2;
    const prevBaseSpeed = player?.baseSpeed || 0.8;
    const prevBaseHp = player?.baseHp || 20;
    const prevBaseCritRate = player?.baseCritRate || 0.1;
    player = {
        x: 100,
        y: 100,
        w: 36,
        h: 36,
        dir: 'up',
        baseDamage: prevBaseDamage,
        baseSpeed: prevBaseSpeed,
        baseHp: prevBaseHp,
        baseCritRate: prevBaseCritRate,
        hp: 20, // Reset HP to full for new wave
        vx: 0,
        vy: 0,
        pierceT: 0,
        shield: 0,
        shieldTime: 0,
        gold: prevGold,
        equipment: prevEquipment || {
            weapon: getRandomEquipment('weapon'),
            armor: getRandomEquipment('armor'),
            boots: getRandomEquipment('boots'),
            module: getRandomEquipment('module')
        }
    };
    recalcPlayerStats();
    spawnObj(player);
    spawnBots();
    spawnExit();
    state.maxWave = 10;
    document.getElementById('wave-text').innerText = `S${state.wave}`;
}

function spawnObj(obj) {
    let safe = 0;
    do {
        obj.x = Math.random() * (canvas.width - 100) + 50;
        obj.y = Math.random() * (canvas.height - 100) + 50;
    } while (isColliding(obj.x, obj.y, obj.w, obj.h) && safe++ < 100);
}

function spawnBots() {
    bots = [];
    let botCount = difficulty === 'easy' ? 1 + 2 * state.wave : difficulty === 'hard' ? 3 + 2 * state.wave : 2 + 2 * state.wave;
    let turretSpawned = false;
    for (let i = 0; i < botCount; i++) {
        let botHp = 6 + state.wave * 2;
        let roll = Math.random();
        let type = 'normal';
        let damage = 1;
        if (roll > 0.9) {
            type = 'fast';
            damage = 1;
        } else if (roll > 0.75) {
            type = 'turret';
            damage = 2;
            botHp += 4;
            turretSpawned = true;
        }
        let b = { x: 0, y: 0, w: 36, h: 36, hp: botHp, maxHp: botHp, shootCD: 100, type, damage };
        spawnObj(b);
        bots.push(b);
    }
    if (!turretSpawned && botCount > 0) {
        let idx = Math.floor(Math.random() * botCount);
        let fallback = bots[idx];
        if (fallback && fallback.type !== 'boss') {
            fallback.type = 'turret';
            fallback.damage = 2;
            fallback.maxHp += 4;
            fallback.hp += 4;
        }
    }
    // Spawn boss at waves 3, 6, and final wave
    if (state.wave === 3 || state.wave === 6 || state.wave === state.maxWave) {
        let bossHp = 20 + state.wave * 5;
        let boss = { x: 0, y: 0, w: 36, h: 36, hp: bossHp, maxHp: bossHp, shootCD: 80, type: 'boss', damage: 3 };
        spawnObj(boss);
        bots.push(boss);
    }
}

function spawnExit() {
    const cols = grid[0].length;
    const rows = grid.length;
    let attempts = 0;
    let gx, gy;

    do {
        gx = Math.floor(Math.random() * cols);
        gy = Math.floor(Math.random() * rows);
        attempts++;
    } while ((grid[gy][gx] !== 0) && attempts < 200);

    if (grid[gy][gx] !== 0) {
        gx = 0;
        gy = 0;
        while (grid[gy][gx] !== 0) {
            gx++;
            if (gx >= cols) { gx = 0; gy++; }
            if (gy >= rows) break;
        }
    }

    if (grid[gy] === undefined || grid[gy][gx] !== 0) {
        gx = 0; gy = 0;
    }

    grid[gy][gx] = 2;
    wallHP[gy][gx] = 1;
    exitWall = { x: gx, y: gy };
    exit = { x: gx * T + T / 2, y: gy * T + T / 2, visible: false };
}

function isColliding(x, y, w, h) {
    let p = 4;
    let corners = [[x + p, y + p], [x + w - p, y + p], [x + p, y + h - p], [x + w - p, y + h - p]];
    return corners.some(c => {
        let gx = Math.floor(c[0] / T), gy = Math.floor(c[1] / T);
        return grid[gy] && grid[gy][gx] > 0;
    });
}

function createExplosion(x, y, color) {
    for (let i = 0; i < 12; i++) {
        particles.push({ x, y, vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, life: 1, color });
    }
}

// --- DRAWING FUNCTIONS (THE "UI" PART) ---

function drawTank(t, color, isPlayer) {
    ctx.save();
    ctx.translate(t.x + t.w / 2, t.y + t.h / 2);

    // Xác định góc quay dựa trên hướng
    let angle = 0;
    if (t.dir === 'right') angle = Math.PI / 2;
    else if (t.dir === 'left') angle = -Math.PI / 2;
    else if (t.dir === 'down') angle = Math.PI;

    ctx.rotate(angle);

    // Vẽ xích xe tăng (Treads)
    ctx.fillStyle = "#111";
    ctx.fillRect(-t.w / 2 - 2, -t.h / 2, 6, t.h);
    ctx.fillRect(t.w / 2 - 4, -t.h / 2, 6, t.h);

    // Thân xe (Body)
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-t.w / 2 + 4, -t.h / 2 + 2, t.w - 8, t.h - 4, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.stroke();

    // Tháp pháo (Turret)
    ctx.fillStyle = "#1a1a1a";
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();

    // Nòng súng (Barrel)
    ctx.fillStyle = "#333";
    ctx.fillRect(-3, -22, 6, 15);
    ctx.fillStyle = color;
    ctx.fillRect(-3, -24, 6, 4); // Mũi nòng súng

    ctx.restore();
}

function drawMap() {
    // Nền lưới Kỹ thuật
    let gridColor = theme === 'ice' ? 'rgba(135, 206, 235, 0.05)' : theme === 'fire' ? 'rgba(255, 69, 0, 0.03)' : theme === 'forest' ? 'rgba(34, 139, 34, 0.03)' : 'rgba(0, 242, 255, 0.03)';
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += T) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
    for (let y = 0; y < canvas.height; y += T) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }

    // Vẽ tường (Neon Walls)
    grid.forEach((row, y) => row.forEach((val, x) => {
        if (val) {
            let xPos = x * T, yPos = y * T;
            if (val === 2) {
                // Destructible walls: yellow
                ctx.fillStyle = '#ffd700';
                ctx.fillRect(xPos + 2, yPos + 2, T - 4, T - 4);
                ctx.strokeStyle = '#ffff00';
                ctx.lineWidth = 2;
                ctx.strokeRect(xPos + 5, yPos + 5, T - 10, T - 10);
            } else if (theme === 'ice') {
                // Ice walls: light blue with white cracks
                ctx.fillStyle = '#4682b4'; // darker blue
                ctx.fillRect(xPos + 2, yPos + 2, T - 4, T - 4);
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                ctx.strokeRect(xPos + 5, yPos + 5, T - 10, T - 10);
                // Add ice cracks
                ctx.beginPath();
                ctx.moveTo(xPos + 10, yPos + 10); ctx.lineTo(xPos + T - 10, yPos + T - 10);
                ctx.strokeStyle = '#e0f7ff';
                ctx.stroke();
            } else if (theme === 'fire') {
                // Fire walls: red with orange glow
                let gradient = ctx.createLinearGradient(xPos, yPos, xPos + T, yPos + T);
                gradient.addColorStop(0, '#ff4500');
                gradient.addColorStop(1, '#8b0000');
                ctx.fillStyle = gradient;
                ctx.fillRect(xPos + 2, yPos + 2, T - 4, T - 4);
                ctx.strokeStyle = '#ffd700';
                ctx.lineWidth = 2;
                ctx.strokeRect(xPos + 5, yPos + 5, T - 10, T - 10);
            } else if (theme === 'forest') {
                // Forest walls: green with brown trunk and green leaves
                ctx.fillStyle = '#8b4513'; // brown
                ctx.fillRect(xPos + 2, yPos + 2, T - 4, T - 4);
                ctx.fillStyle = '#228b22'; // green
                ctx.beginPath();
                ctx.arc(xPos + T / 2, yPos + T / 2, (T - 4) / 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#32cd32';
                ctx.lineWidth = 1;
                ctx.strokeRect(xPos + 5, yPos + 5, T - 10, T - 10);
            } else {
                // Default
                ctx.fillStyle = "#111";
                ctx.fillRect(xPos + 2, yPos + 2, T - 4, T - 4);
                ctx.strokeStyle = "rgba(0, 242, 255, 0.5)";
                ctx.lineWidth = 1;
                ctx.strokeRect(xPos + 5, yPos + 5, T - 10, T - 10);
                ctx.beginPath();
                ctx.moveTo(xPos + 10, yPos + 10); ctx.lineTo(xPos + T - 10, yPos + T - 10);
                ctx.strokeStyle = "rgba(0, 242, 255, 0.1)";
                ctx.stroke();
            }
        }
    }));
}

// --- GAME LOGIC ---

function update() {
    if (!state.running) return;
    state.frame++;

    // Player movement
    let ax = (keys['arrowright'] ? 1 : 0) - (keys['arrowleft'] ? 1 : 0);
    let ay = (keys['arrowdown'] ? 1 : 0) - (keys['arrowup'] ? 1 : 0);
    player.vx = (player.vx + ax * player.speed) * 0.8;
    player.vy = (player.vy + ay * player.speed) * 0.8;

    if (!isColliding(player.x + player.vx, player.y, player.w, player.h) && player.x + player.vx >= 0 && player.x + player.vx + player.w <= canvas.width) player.x += player.vx;
    if (!isColliding(player.x, player.y + player.vy, player.w, player.h) && player.y + player.vy >= 0 && player.y + player.vy + player.h <= canvas.height) player.y += player.vy;

    if (ax > 0) player.dir = 'right'; else if (ax < 0) player.dir = 'left';
    if (ay > 0) player.dir = 'down'; else if (ay < 0) player.dir = 'up';

    if (player.pierceT > 0) {
        player.pierceT--;
    }
    if (player.shieldTime > 0) {
        player.shieldTime--;
        if (player.shieldTime <= 0) {
            player.shield = 0;
        }
    }

    // Bot AI
    bots.forEach(b => {
        let dx = player.x - b.x, dy = player.y - b.y;
        if (b.type !== 'turret') {
            let spd = b.type === 'fast' ? 1.5 : 0.8;
            let mx = Math.sign(dx) * spd, my = Math.sign(dy) * spd;
            if (!isColliding(b.x + mx, b.y, b.w, b.h) && b.x + mx >= 0 && b.x + mx + b.w <= canvas.width) b.x += mx;
            if (!isColliding(b.x, b.y + my, b.w, b.h) && b.y + my >= 0 && b.y + my + b.h <= canvas.height) b.y += my;
        }

        b.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        if (--b.shootCD <= 0) {
            if (b.type === 'turret' || b.type === 'boss') {
                let dx2 = (player.x + player.w / 2) - (b.x + b.w / 2);
                let dy2 = (player.y + player.h / 2) - (b.y + b.h / 2);
                let angle = Math.atan2(dy2, dx2);
                let speed = 5;
                let curveRate = (Math.random() * 0.3 + 0.15) * (Math.random() < 0.5 ? -1 : 1);
                let bulletColor = b.type === 'boss' ? 'red' : 'orange';
                fire(b, Math.cos(angle) * speed, Math.sin(angle) * speed, {
                    curved: true,
                    curveRate,
                    speed,
                    ignoreWalls: true,
                    color: bulletColor
                });
            } else {
                fire(b);
            }
            b.shootCD = b.type === 'boss' ? 60 + Math.random() * 30 : 100 + Math.random() * 50; // boss shoots faster
        }
    });

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
        let b = bullets[i];
        // Check if owner is still alive
        if (b.owner !== player && !bots.includes(b.owner)) {
            bullets.splice(i, 1);
            continue;
        }
        if (b.curved) {
            b.angle += b.curveRate;
            b.vx = Math.cos(b.angle) * b.speed;
            b.vy = Math.sin(b.angle) * b.speed;
        }
        b.x += b.vx; b.y += b.vy;
        // Decrement lifetime for bullets that have it
        if (b.lifetime > 0) {
            b.lifetime--;
            if (b.lifetime <= 0) {
                bullets.splice(i, 1);
                continue;
            }
        }
        let collided = false;
        let gx = Math.floor(b.x / T), gy = Math.floor(b.y / T);
        if (grid[gy] && grid[gy][gx] > 0) {
            collided = true;
            if (grid[gy][gx] === 2) {
                // Destructible walls can be destroyed by any bullet
                wallHP[gy][gx]--;
                if (wallHP[gy][gx] <= 0) {
                    grid[gy][gx] = 0;
                    if (exitWall && exitWall.x === gx && exitWall.y === gy) {
                        exit.visible = true;
                    } else if (Math.random() < 0.25) {
                        const equipTypes = ['weapon', 'armor', 'boots', 'module'];
                        items.push({ x: b.x, y: b.y, type: equipTypes[Math.floor(Math.random() * 4)] });
                    } else {
                        items.push({ x: b.x, y: b.y, type: ['d', 's', 'c', 'h'][Math.floor(Math.random() * 4)] });
                    }
                }
                createExplosion(b.x, b.y, "gray");
                bullets.splice(i, 1);
                continue;
            } else if (grid[gy][gx] === 1 && !b.wallPierce && !b.ignoreWalls) {
                // Solid walls only block non-piercing, non-ignoring bullets
                bullets.splice(i, 1);
                continue;
            }
            // if wallPierce and grid=1, continue without splice
        }
        // Only remove off-screen if no lifetime (normal bullets)
        if (b.lifetime === 0 && (b.x < 0 || b.x > canvas.width || b.y < 0 || b.y > canvas.height)) { bullets.splice(i, 1); continue; }

        if (b.owner !== player && Math.hypot(b.x - (player.x + 18), b.y - (player.y + 18)) < 20) {
            let remainingDamage = b.damage;
            if (player.shield > 0) {
                let blocked = Math.min(player.shield, remainingDamage);
                player.shield -= blocked;
                remainingDamage -= blocked;
            }
            if (remainingDamage > 0) player.hp -= remainingDamage;
            bullets.splice(i, 1);
            createExplosion(player.x + 18, player.y + 18, "red");
        } else if (b.owner === player) {
            bots.forEach((bot, bi) => {
                if (Math.hypot(b.x - (bot.x + 18), b.y - (bot.y + 18)) < 20) {
                    let damage = b.isCrit ? player.damage * 2 : player.damage;
                    bot.hp -= damage; bullets.splice(i, 1);
                    if (bot.hp <= 0) {
                        createExplosion(bot.x + 18, bot.y + 18, "orange");
                        if (b.owner === player) {
                            items.push({ x: bot.x + 18, y: bot.y + 18, type: 'gold', amount: 10 });
                        }
                        bots.splice(bi, 1);
                    }
                }
            });
        }
    }

    // Particles & Items
    particles.forEach((p, i) => { p.x += p.vx; p.y += p.vy; p.life -= 0.03; if (p.life <= 0) particles.splice(i, 1); });
    items.forEach((it, i) => {
        if (Math.hypot(player.x + 18 - it.x, player.y + 18 - it.y) < 25) {
            if (it.type === 'd') player.baseDamage += 1;
            else if (it.type === 's') player.baseSpeed += 0.1;
            else if (it.type === 'c') player.baseCritRate += 0.05;
            else if (it.type === 'h') player.baseHp += 5;
            else if (it.type === 'gold') player.gold += it.amount || 5;
            else if (['weapon', 'armor', 'boots', 'module'].includes(it.type)) {
                equipPlayer(it.type);
            }
            recalcPlayerStats();

            // Update equipment menu stats in real-time
            const equipDamage = document.getElementById('equip-damage');
            const equipSpeed = document.getElementById('equip-speed');
            const equipHp = document.getElementById('equip-hp');
            const equipCrit = document.getElementById('equip-crit');
            if (equipDamage) equipDamage.innerText = player.damage;
            if (equipSpeed) equipSpeed.innerText = player.speed.toFixed(1);
            if (equipHp) equipHp.innerText = player.maxHp;
            if (equipCrit) equipCrit.innerText = `${(player.critRate * 100).toFixed(0)}%`;

            items.splice(i, 1);
        }
    });

    // UI Update
    document.getElementById('hp-bar').style.width = (player.hp / player.maxHp * 100) + "%";
    document.getElementById('hp-text').innerText = `${player.hp}/${player.maxHp}`;
    document.getElementById('gold-display').innerText = `💰 ${player.gold}`;
    document.getElementById('damage-stat').innerText = `⚔️ Sát Thương: ${player.damage}`;
    document.getElementById('speed-stat').innerText = `🏃‍♂️ Tốc Độ: ${player.speed.toFixed(1)}`;
    document.getElementById('hp-stat').innerText = `❤️ Máu: ${player.maxHp}`;
    document.getElementById('crit-stat').innerText = `💥 Chí Mạng: ${(player.critRate * 100).toFixed(0)}%`;
    if (skills.q.cd > 0) skills.q.cd--; if (skills.w.cd > 0) skills.w.cd--; if (skills.e.cd > 0) skills.e.cd--; if (skills.r.cd > 0) skills.r.cd--;
    document.getElementById('q-cd').style.height = (skills.q.cd / skills.q.max * 100) + "%";
    document.getElementById('w-cd').style.height = (skills.w.cd / skills.w.max * 100) + "%";
    document.getElementById('e-cd').style.height = (skills.e.cd / skills.e.max * 100) + "%";
    document.getElementById('r-cd').style.height = (skills.r.cd / skills.r.max * 100) + "%";

    if (player.hp <= 0) endGame("DEFEATED");
    if (exit.visible && Math.hypot(player.x + player.w / 2 - exit.x, player.y + player.h / 2 - exit.y) < 30) {
        if (state.wave < state.maxWave) {
            let savedHp = player.hp;
            state.wave++; theme = themes[(state.wave - 1) % themes.length]; initLevel();
            player.hp = Math.min(savedHp, player.maxHp);
        }
        else endGame("VICTORY");
    }
}

function fire(owner, vx = 0, vy = 0, opts = {}) {
    let s = 10;
    let bulletVx = vx || (owner.dir === 'right' ? s : owner.dir === 'left' ? -s : 0);
    let bulletVy = vy || (owner.dir === 'up' ? -s : owner.dir === 'down' ? s : 0);
    let isCrit = Math.random() < (owner === player ? player.critRate : 0.05);
    let bullet = {
        x: owner.x + 18,
        y: owner.y + 18,
        vx: bulletVx,
        vy: bulletVy,
        owner,
        isCrit,
        damage: owner.damage || 1,
        wallPierce: opts.wallPierce || false,
        ignoreWalls: opts.ignoreWalls || false,
        curved: opts.curved || false,
        curveRate: opts.curveRate || 0,
        speed: opts.speed || Math.hypot(bulletVx, bulletVy) || s,
        angle: opts.curved ? Math.atan2(bulletVy, bulletVx) : 0,
        color: opts.color || null,
        lifetime: opts.lifetime || (opts.ignoreWalls ? 1800 : 0) // longer lifetime for turret bullets
    };
    bullets.push(bullet);
}

function fireLaser() {
    if (!player) return;
    const startX = player.x + 18;
    const startY = player.y + 18;
    let dx = 0, dy = 0;
    if (player.dir === 'right') dx = 1;
    else if (player.dir === 'left') dx = -1;
    else if (player.dir === 'up') dy = -1;
    else if (player.dir === 'down') dy = 1;
    let maxDistance = Math.max(canvas.width, canvas.height) * 1.2;
    let endX = startX + dx * maxDistance;
    let endY = startY + dy * maxDistance;
    let laserDamage = Math.max(1, Math.floor(player.damage * 1.2));
    let step = 8;
    let hitX = endX;
    let hitY = endY;

    for (let dist = 0; dist < maxDistance; dist += step) {
        let px = startX + dx * dist;
        let py = startY + dy * dist;
        if (px < 0 || py < 0 || px > canvas.width || py > canvas.height) {
            hitX = Math.min(Math.max(px, 0), canvas.width);
            hitY = Math.min(Math.max(py, 0), canvas.height);
            break;
        }
        let gx = Math.floor(px / T);
        let gy = Math.floor(py / T);
        if (grid[gy] && grid[gy][gx] === 2) {
            wallHP[gy][gx]--;
            if (wallHP[gy][gx] <= 0) {
                grid[gy][gx] = 0;
                if (exitWall && exitWall.x === gx && exitWall.y === gy) {
                    exit.visible = true;
                } else if (Math.random() < 0.25) {
                    const equipTypes = ['weapon', 'armor', 'boots', 'module'];
                    items.push({ x: px, y: py, type: equipTypes[Math.floor(Math.random() * 4)] });
                } else {
                    items.push({ x: px, y: py, type: ['d', 's', 'c', 'h'][Math.floor(Math.random() * 4)] });
                }
            }
            createExplosion(px, py, "gray");
        }
        bots.forEach((bot, bi) => {
            if (bot.hp > 0) {
                let centerX = bot.x + bot.w / 2;
                let centerY = bot.y + bot.h / 2;
                if (dx !== 0) {
                    if (Math.abs(centerY - startY) < bot.h / 2 && ((dx > 0 && centerX >= startX && centerX <= px) || (dx < 0 && centerX <= startX && centerX >= px))) {
                        bot.hp -= laserDamage;
                    }
                } else {
                    if (Math.abs(centerX - startX) < bot.w / 2 && ((dy > 0 && centerY >= startY && centerY <= py) || (dy < 0 && centerY <= startY && centerY >= py))) {
                        bot.hp -= laserDamage;
                    }
                }
                if (bot.hp <= 0) {
                    createExplosion(bot.x + 18, bot.y + 18, "orange");
                    bots.splice(bi, 1);
                }
            }
        });
    }

    lasers.push({ x1: startX, y1: startY, x2: hitX, y2: hitY, life: 8 });
}

function useSkill(type) {
    if (skills[type].cd > 0) return;
    skills[type].cd = skills[type].max;
    if (type === 'q') { for (let i = 0; i < 6; i++) setTimeout(() => fire(player), i * 60); }
    else if (type === 'w') {
        player.shield = 10;
        player.shieldTime = 180;
    } else if (type === 'e') {
        let s = 15; // increased speed
        [-0.5, 0, 0.5].forEach(a => {
            let vx, vy;
            if (player.dir === 'up' || player.dir === 'down') { vx = s * a; vy = player.dir === 'up' ? -s : s; }
            else { vy = s * a; vx = player.dir === 'left' ? -s : s; }
            fire(player, vx, vy);
        });
    } else if (type === 'r') {
        fireLaser();
    }
}

function loop() {
    let bgColor = theme === 'ice' ? '#87ceeb' : theme === 'fire' ? '#2a0a0a' : theme === 'forest' ? '#0a2a0a' : '#0a0a0c';
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawMap();

    // Draw exit if it has been revealed
    if (exit.visible) {
        ctx.fillStyle = "#00ff00";
        ctx.beginPath();
        ctx.arc(exit.x, exit.y, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.stroke();
    }

    items.forEach(it => {
        ctx.fillStyle = it.type === 'd' ? "#ff0000"
            : it.type === 's' ? "#00ff00"
                : it.type === 'c' ? "#ffff00"
                    : it.type === 'h' ? "#00ff88"
                        : it.type === 'weapon' ? "#8a2be2"
                            : it.type === 'armor' ? "#1e90ff"
                                : it.type === 'boots' ? "#32cd32"
                                    : it.type === 'module' ? "#ff69b4"
                                        : "#ffffff";
        ctx.beginPath(); ctx.arc(it.x + 10, it.y + 10, 8, 0, Math.PI * 2); ctx.fill();
    });

    particles.forEach(p => {
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 3, 3);
        ctx.globalAlpha = 1;
    });

    drawTank(player, "#00f2ff", true);
    bots.forEach(b => {
        let color = b.type === 'boss' ? '#ff0000' : b.type === 'fast' ? '#bd00ff' : b.type === 'turret' ? '#ffa500' : '#ff0055';
        drawTank(b, color, false);
        // Draw HP bar
        let barWidth = 30;
        let barHeight = 4;
        let barX = b.x + 18 - barWidth / 2;
        let barY = b.y + 18 - 10;
        ctx.fillStyle = 'red';
        ctx.fillRect(barX, barY, barWidth, barHeight);
        ctx.fillStyle = 'green';
        ctx.fillRect(barX, barY, barWidth * (b.hp / b.maxHp), barHeight);
    });

    bullets.forEach(b => {
        ctx.fillStyle = b.color || (b.isCrit ? "red" : "white");
        ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill();
    });
    lasers.forEach((laser, i) => {
        ctx.save();
        ctx.globalAlpha = laser.life / 8;
        ctx.strokeStyle = "cyan";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(laser.x1, laser.y1);
        ctx.lineTo(laser.x2, laser.y2);
        ctx.stroke();
        ctx.restore();
        laser.life -= 1;
        if (laser.life <= 0) lasers.splice(i, 1);
    });
    if (player.shield > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.7)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(player.x + 18, player.y + 18, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
    update();
    if (state.running) requestAnimationFrame(loop);
}

let keys = {};
window.onkeydown = e => {
    keys[e.key.toLowerCase()] = true;
    if (e.key.toLowerCase() === 'q') useSkill('q');
    if (e.key.toLowerCase() === 'w') useSkill('w');
    if (e.key.toLowerCase() === 'e') useSkill('e');
    if (e.key.toLowerCase() === 'r') useSkill('r');
    if (e.code === 'Space') fire(player);
};
window.onkeyup = e => keys[e.key.toLowerCase()] = false;

function bindMobileControls() {
    const wrapper = document.getElementById('mobile-controls');
    const joystick = document.getElementById('mobile-joystick');
    const base = document.getElementById('joystick-base');
    const thumb = document.getElementById('joystick-thumb');
    let activeId = null;
    let center = { x: 0, y: 0 };
    let radius = 40;

    const updateCenter = () => {
        const rect = base.getBoundingClientRect();
        center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        radius = rect.width / 2 - 20;
    };

    const setDirection = (dx, dy) => {
        keys['arrowleft'] = dx < -0.4;
        keys['arrowright'] = dx > 0.4;
        keys['arrowup'] = dy < -0.4;
        keys['arrowdown'] = dy > 0.4;
    };

    const moveThumb = (clientX, clientY) => {
        const dx = clientX - center.x;
        const dy = clientY - center.y;
        const dist = Math.hypot(dx, dy);
        const clamped = dist > radius ? radius / dist : 1;
        const px = dx * clamped;
        const py = dy * clamped;
        thumb.style.transform = `translate(${px}px, ${py}px)`;
        setDirection(px / radius, py / radius);
    };

    const resetThumb = () => {
        thumb.style.transform = 'translate(0, 0)';
        keys['arrowleft'] = keys['arrowright'] = keys['arrowup'] = keys['arrowdown'] = false;
    };

    const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
    const setJoystickPosition = (clientX, clientY) => {
        const left = clamp(clientX - joystick.offsetWidth / 2, 12, window.innerWidth - joystick.offsetWidth - 12);
        const top = clamp(clientY - joystick.offsetHeight / 2, 12, window.innerHeight - joystick.offsetHeight - 12);
        joystick.style.left = `${left}px`;
        joystick.style.top = `${top}px`;
        updateCenter();
    };

    const showJoystick = (clientX, clientY) => {
        if (joystick) joystick.classList.add('active');
        setJoystickPosition(clientX, clientY);
        thumb.style.transform = 'translate(0, 0)';
    };

    const hideJoystick = () => {
        if (joystick) joystick.classList.remove('active');
        resetThumb();
    };

    if (wrapper && base && thumb) {
        const startDrag = (clientX, clientY, id) => {
            activeId = id;
            showJoystick(clientX, clientY);
            moveThumb(clientX, clientY);
        };
        const dragMove = (clientX, clientY, id) => {
            if (activeId !== null && id === activeId) moveThumb(clientX, clientY);
        };
        const stopDrag = (id) => {
            if (activeId === id) {
                activeId = null;
                hideJoystick();
            }
        };

        const shouldIgnoreTarget = target => Boolean(target.closest('#mobile-fire, button, .skill, .menu'));

        window.addEventListener('touchstart', e => {
            const touch = e.changedTouches[0];
            if (!touch || shouldIgnoreTarget(e.target)) return;
            e.preventDefault();
            startDrag(touch.clientX, touch.clientY, touch.identifier);
        });
        window.addEventListener('touchmove', e => {
            const touch = Array.from(e.changedTouches).find(t => t.identifier === activeId);
            if (touch) {
                e.preventDefault();
                dragMove(touch.clientX, touch.clientY, touch.identifier);
            }
        });
        window.addEventListener('touchend', e => {
            const touch = Array.from(e.changedTouches).find(t => t.identifier === activeId);
            if (touch) {
                e.preventDefault();
                stopDrag(touch.identifier);
            }
        });
        window.addEventListener('touchcancel', e => {
            const touch = Array.from(e.changedTouches).find(t => t.identifier === activeId);
            if (touch) {
                e.preventDefault();
                stopDrag(touch.identifier);
            }
        });

        window.addEventListener('mousedown', e => {
            if (e.button !== 0 || shouldIgnoreTarget(e.target)) return;
            e.preventDefault();
            startDrag(e.clientX, e.clientY, 'mouse');
        });
        window.addEventListener('mousemove', e => {
            dragMove(e.clientX, e.clientY, 'mouse');
        });
        window.addEventListener('mouseup', e => {
            if (activeId === 'mouse') stopDrag('mouse');
        });

        window.addEventListener('resize', updateCenter);
    }

    const fireButton = document.getElementById('mobile-fire');
    if (fireButton) {
        fireButton.addEventListener('touchstart', e => { e.preventDefault(); fire(player); });
        fireButton.addEventListener('mousedown', e => { e.preventDefault(); fire(player); });
    }

    const mobileSkillButtons = document.querySelectorAll('.mobile-skill');
    mobileSkillButtons.forEach(button => {
        const skillType = button.dataset.skill;
        if (!skillType) return;
        button.addEventListener('touchstart', e => {
            e.preventDefault();
            useSkill(skillType);
        });
        button.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            e.preventDefault();
            useSkill(skillType);
        });
    });
}

bindMobileControls();

function endGame(msg) {
    state.running = false;
    document.getElementById('menu-end').classList.remove('hidden');
    document.getElementById('result-text').innerText = msg;
    document.getElementById('result-text').style.color = msg === "VICTORY" ? "#00ff88" : "#ff0055";
}

function showMenu() {
    state.running = false;
    document.getElementById('difficulty').value = difficulty;
    document.getElementById('theme').value = theme;
    document.getElementById('menu-main').classList.remove('hidden');
}

function hideMenu() {
    difficulty = document.getElementById('difficulty').value;
    theme = document.getElementById('theme').value;
    document.getElementById('menu-main').classList.add('hidden');
    if (!document.getElementById('menu-end').classList.contains('hidden')) return; // don't resume if game ended
    state.running = true;
    requestAnimationFrame(loop);
}

function showCharacter() {
    state.running = false;
    document.getElementById('menu-character').classList.remove('hidden');
    document.getElementById('menu-equipment').classList.add('hidden');
    updateCharacterUI();
}

function hideCharacter() {
    document.getElementById('menu-character').classList.add('hidden');
    state.running = true;
    requestAnimationFrame(loop);
}

function showEquipmentPopup() {
    state.running = false;
    document.getElementById('menu-equipment').classList.remove('hidden');
    document.getElementById('menu-character').classList.add('hidden');
    const shopMessage = document.getElementById('shop-message');
    if (shopMessage) shopMessage.innerText = '';
    updateCharacterUI();
}

function hideEquipmentPopup() {
    document.getElementById('menu-equipment').classList.add('hidden');
    state.running = true;
    requestAnimationFrame(loop);
}

function updateCharacterUI() {
    if (!player) return;
    const goldDisplay = document.getElementById('gold-display');
    if (goldDisplay) goldDisplay.innerText = `💰 ${player.gold}`;
    // Stats are now only shown in equipment menu
    document.getElementById('weapon-slot').innerText = player.equipment.weapon.name;
    document.getElementById('armor-slot').innerText = player.equipment.armor.name;
    document.getElementById('boots-slot').innerText = player.equipment.boots.name;
    document.getElementById('module-slot').innerText = player.equipment.module.name;
    const shopGold = document.getElementById('shop-gold');
    if (shopGold) shopGold.innerText = player.gold;

    // Update equipment menu stats
    const equipDamage = document.getElementById('equip-damage');
    const equipSpeed = document.getElementById('equip-speed');
    const equipHp = document.getElementById('equip-hp');
    const equipCrit = document.getElementById('equip-crit');
    if (equipDamage) equipDamage.innerText = player.damage;
    if (equipSpeed) equipSpeed.innerText = player.speed.toFixed(1);
    if (equipHp) equipHp.innerText = player.maxHp;
    if (equipCrit) equipCrit.innerText = `${(player.critRate * 100).toFixed(0)}%`;
}

function newGame() {
    hideMenu();
    location.reload();
}

function exitBrowser() {
    if (confirm('Bạn có muốn thoát trình duyệt?')) {
        window.close();
    }
}
