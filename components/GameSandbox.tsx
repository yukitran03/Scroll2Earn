import React, { useState, useEffect, useRef, useCallback } from 'react';

// --- Assets (Inline SVG) ---
const PLAYER_SVG = (
  <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_0_15px_rgba(255,255,255,0.6)]">
    <path d="M10,85 Q50,95 90,80" stroke="#06b6d4" strokeWidth="6" fill="none" strokeLinecap="round" className="drop-shadow-[0_0_8px_#06b6d4]" />
    <path d="M45,85 L40,65 L55,55" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" fill="none" />
    <path d="M65,80 L60,65 L55,55" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" fill="none" />
    <path d="M55,55 L50,35 L60,35 Z" fill="#f43f5e" stroke="#f43f5e" strokeWidth="14" strokeLinejoin="round" />
    <path d="M50,35 L25,30 Q15,35 20,45" stroke="#facc15" strokeWidth="4" fill="none" strokeLinecap="round" style={{animation: 'wave 0.5s infinite alternate', transformOrigin: '50px 35px'}} />
    <style>{`@keyframes wave { from { transform: rotate(-5deg); } to { transform: rotate(10deg); } }`}</style>
    <circle cx="55" cy="25" r="11" fill="#fcd34d" /> 
    <path d="M44,20 L66,20 L60,8 L50,8 Z" fill="#3b82f6" />
    <path d="M44,20 L66,20" stroke="#1d4ed8" strokeWidth="2" strokeDasharray="4,2" />
    <circle cx="55" cy="6" r="3" fill="#e2e8f0" />
    <rect x="49" y="22" width="16" height="5" fill="#111" rx="2" />
    <circle cx="53" cy="24.5" r="1.5" fill="#06b6d4" />
    <circle cx="61" cy="24.5" r="1.5" fill="#06b6d4" />
  </svg>
);

// --- Power-ups Configuration ---
// type: 'instant' | 'duration'
const POWERUPS = [
  { id: 'jump', name: 'Rocket Jump', icon: '🚀', desc: 'Huge Vertical Leap', type: 'instant' },
  { id: 'shield', name: 'Breaker Shield', icon: '🛡️', desc: 'Smash Obstacles (5s)', type: 'duration', duration: 300 },
  { id: 'magnet', name: 'Coin Magnet', icon: '🧲', desc: 'Pull Loot (10s)', type: 'duration', duration: 600 },
  { id: 'nitro', name: 'Nitro Dash', icon: '🔥', desc: 'Speed + Invincible (3s)', type: 'duration', duration: 180 },
  { id: 'slow', name: 'Time Warp', icon: '⏳', desc: 'Slow Avalanche (5s)', type: 'duration', duration: 300 },
];

// --- Audio Engine ---
class AudioEngine {
  ctx: AudioContext | null = null;
  
  init() {
    if (typeof window !== 'undefined' && !this.ctx) {
      const AudioCtor = (window.AudioContext || (window as any).webkitAudioContext);
      if (AudioCtor) this.ctx = new AudioCtor();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  playTone(freq: number, type: OscillatorType, duration: number, vol: number) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  playJump() { this.playTone(150, 'sawtooth', 0.3, 0.1); }
  playRocket() { this.playTone(100, 'sawtooth', 0.5, 0.2); setTimeout(()=>this.playTone(300, 'sawtooth', 0.5, 0.1), 100); }
  playCoin() { this.playTone(1200, 'sine', 0.1, 0.1); setTimeout(() => this.playTone(1800, 'sine', 0.2, 0.1), 50); }
  playDiamond() { this.playTone(1500, 'square', 0.1, 0.1); setTimeout(() => this.playTone(2000, 'square', 0.3, 0.1), 80); }
  playCrash() { this.playTone(80, 'sawtooth', 0.5, 0.3); }
  playRide(type: string) {
     if(type === 'eagle') this.playTone(600, 'triangle', 0.4, 0.1); 
     else if(type === 'snowmobile') this.playTone(100, 'square', 0.5, 0.1); 
     else this.playTone(300, 'sine', 0.2, 0.1); 
  }
  playPowerup() { this.playTone(600, 'sine', 0.1, 0.2); setTimeout(()=>this.playTone(900, 'sine', 0.2, 0.2), 100); }
  playHighScore() { [0, 150, 300, 450].forEach((delay, i) => setTimeout(() => this.playTone(400 + (i * 100), 'square', 0.3, 0.1), delay)); }
  playClick() { this.playTone(800, 'sine', 0.05, 0.05); }
}

const audio = new AudioEngine();

// --- Physics Constants ---
const BASE_GRAVITY = 0.45;
const BASE_JUMP_FORCE = -11.0; 
const EAGLE_GRAVITY = 0.15;
const ROTATION_SPEED = 9.0;
const BOOST_SPEED = 20.0;
const NORMAL_SPEED = 9.0;
const MIN_SPEED = 3.0;
const AVALANCHE_SPEED = 2.4;

// Terrain Generation
const getTerrainHeight = (x: number) => {
  const sx = x * 0.002;
  const h1 = Math.sin(sx) * 100; 
  const h2 = Math.cos(sx * 2.5) * 50; 
  const h3 = Math.sin(sx * 5.0) * 20; 
  const canyon = Math.sin(x * 0.0005) * 150;
  return 500 + h1 + h2 + h3 + canyon;
};

const getSlopeAngle = (x: number) => {
  const delta = 15;
  const h1 = getTerrainHeight(x - delta);
  const h2 = getTerrainHeight(x + delta);
  return Math.atan2(h2 - h1, delta * 2);
};

type RideType = 'none' | 'penguin' | 'eagle' | 'snowmobile';

// --- Game Component ---
const GameSandbox: React.FC = () => {
  // UI State
  const [gameState, setGameState] = useState<'START' | 'SELECT_POWERUPS' | 'PLAYING' | 'GAMEOVER'>('START');
  const [activeMenu, setActiveMenu] = useState<'NONE' | 'LEADERBOARD' | 'PROFILE'>('NONE');
  const [isPaused, setIsPaused] = useState(false);
  
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [diamonds, setDiamonds] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [currentRide, setCurrentRide] = useState<RideType>('none');
  const [showHighScoreAnim, setShowHighScoreAnim] = useState(false);
  
  // Fake Leaderboard Data
  const baseLeaderboard = [
     {name:"AvalancheKing", score: 15420},
     {name:"PinguLover", score: 12100},
     {name:"SnowPro99", score: 9850},
     {name:"GliderBoy", score: 4500},
     {name:"IcyMike", score: 3200},
  ];

  // Powerup Logic
  const [selectedLoadout, setSelectedLoadout] = useState<string[]>([]); // The 3 chosen at start
  const [availablePowerups, setAvailablePowerups] = useState<string[]>([]); // The ones currently clickable
  const [activeEffects, setActiveEffects] = useState<Record<string, number>>({}); // { 'magnet': 600 } frames remaining

  // DOM Refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Physics State
  const reqRef = useRef<number | null>(null);
  const player = useRef({
    x: 0, y: 0, vx: NORMAL_SPEED, vy: 0, rot: 0, grounded: false, distance: 0, 
    ride: 'none' as RideType, invincible: 0, totalRot: 0,
  });
  
  const input = useRef({ holding: false });
  const avalanche = useRef({ x: -400 }); 
  const camera = useRef({ x: 0, y: 0 });
  const gameObjects = useRef<any[]>([]);
  
  // --- Logic ---
  const triggerMsg = (text: string) => {
     setMsg(text);
     setTimeout(() => setMsg(null), 1500);
  };

  useEffect(() => {
    if (score > 0 && highScore > 0 && score > highScore && !showHighScoreAnim) {
      setShowHighScoreAnim(true);
      audio.playHighScore();
      triggerMsg("NEW RECORD!");
      setTimeout(() => setShowHighScoreAnim(false), 3000);
    }
  }, [score, highScore]);

  // Toggle selection in menu
  const toggleLoadout = (id: string) => {
    audio.playClick();
    setSelectedLoadout(prev => {
      if (prev.includes(id)) return prev.filter(p => p !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  // Activate a powerup (from HUD or Pickup)
  const activatePowerup = (id: string, fromInventory = false) => {
      const def = POWERUPS.find(p => p.id === id);
      if (!def) return;

      if (fromInventory) {
          // Remove from available UI
          setAvailablePowerups(prev => prev.filter(p => p !== id));
      }

      triggerMsg(def.name.toUpperCase() + "!");
      audio.playPowerup();

      if (def.type === 'instant') {
          if (id === 'jump') {
              player.current.vy = -18; // Mega jump
              player.current.grounded = false;
              player.current.y -= 10;
              audio.playRocket();
          }
      } else {
          // Duration effect
          setActiveEffects(prev => ({ ...prev, [id]: (def.duration || 300) }));
      }
  };

  const update = useCallback(() => {
    if (!canvasRef.current || !containerRef.current) return;
    const cvs = canvasRef.current;
    
    // Auto-Resize Canvas if parent changes (Fixes 0x0 canvas bug)
    if (cvs.width !== containerRef.current.clientWidth || cvs.height !== containerRef.current.clientHeight) {
        cvs.width = containerRef.current.clientWidth;
        cvs.height = containerRef.current.clientHeight;
    }

    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    if (isPaused) return;

    const p = player.current;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    
    // Decrement Active Effects
    const currentEffects = { ...activeEffects };
    let effectsChanged = false;
    Object.keys(currentEffects).forEach(key => {
        if (currentEffects[key] > 0) {
            currentEffects[key]--;
            effectsChanged = true;
        } else {
            delete currentEffects[key];
            effectsChanged = true;
        }
    });
    if (effectsChanged) setActiveEffects(currentEffects);

    const hasShield = !!currentEffects['shield'];
    const hasMagnet = !!currentEffects['magnet'];
    const hasNitro = !!currentEffects['nitro'];
    const hasSlow = !!currentEffects['slow'];

    // 1. Terrain & Physics
    const groundH = getTerrainHeight(p.x);
    const slope = getSlopeAngle(p.x);
    const slopeDeg = slope * (180 / Math.PI);

    let currentGravity = BASE_GRAVITY;
    let speedLimit = BOOST_SPEED;
    let friction = 0.99;

    // Nitro Physics
    if (hasNitro) {
        speedLimit = 25;
        p.vx = 25; // Force max speed
        p.invincible = 2; // Constant invincibility
    }
    
    // Ride Physics
    if (p.ride === 'eagle') {
       currentGravity = EAGLE_GRAVITY;
       if (input.current.holding) {
          p.vy -= 0.5;
          if (p.vy < -5) p.vy = -5;
       }
    } else if (p.ride === 'snowmobile') {
       speedLimit = BOOST_SPEED * 1.5;
       friction = 0.998;
    }

    if (p.invincible > 0) p.invincible--;

    if (p.grounded) {
      p.y = groundH;
      p.totalRot = 0; 
      
      // Slope Physics
      p.vx += Math.sin(slope) * 0.7; 
      p.vx *= friction;

      if (p.vx < MIN_SPEED) p.vx = MIN_SPEED;
      if (p.vx > speedLimit) p.vx = speedLimit;

      const rotDiff = slopeDeg - p.rot;
      p.rot += rotDiff * 0.25;

      if (groundH > p.y + 20) { 
         p.grounded = false;
         p.vy -= 2;
      }

    } else {
      // Airborne
      p.vy += currentGravity;
      p.y += p.vy;
      p.vx *= 0.999; 

      if (input.current.holding && p.ride !== 'eagle') {
        p.rot -= ROTATION_SPEED;
        p.totalRot += ROTATION_SPEED;
      } else if (p.ride === 'eagle') {
        const targetRot = Math.atan2(p.vy, p.vx) * (180/Math.PI);
        p.rot = p.rot * 0.9 + targetRot * 0.1;
      }

      // Landing
      if (p.y > groundH) {
        let normRot = p.rot % 360;
        if (normRot > 180) normRot -= 360;
        if (normRot < -180) normRot += 360;
        
        let tolerance = 50;
        if (p.ride !== 'none') tolerance = 80;

        const diff = Math.abs(normRot - slopeDeg);
        
        if (diff < tolerance || diff > 360 - tolerance) {
           p.y = groundH;
           p.vy = 0;
           p.grounded = true;
           p.rot = slopeDeg;
           
           const flips = Math.floor(p.totalRot / 320);
           if (flips > 0) {
              const bonus = flips * 200;
              setScore(s => s + bonus);
              triggerMsg(flips > 1 ? `${flips}x SUPER FLIP!` : "BACKFLIP!");
              p.vx = Math.min(p.vx + 6, speedLimit + 5); 
              audio.playCoin();
           } else if (slope > 0.3) {
             p.vx += 3;
             triggerMsg("SPEED BOOST!");
           }
        } else {
           audio.playCrash();
           if (p.ride !== 'none') {
             p.ride = 'none';
             p.invincible = 60;
             p.y = groundH - 20; 
             p.vy = -6;
             p.vx *= 0.6; 
             triggerMsg("LOST RIDE!");
           } else {
             p.vx = 0; 
             p.y = groundH;
             p.grounded = true;
             p.rot = slopeDeg;
             triggerMsg("CRASHED!");
             avalanche.current.x += 200; 
           }
        }
      }
    }

    p.x += p.vx;
    p.distance = Math.floor(p.x / 10);
    setCurrentRide(p.ride);

    // Avalanche Logic
    const avSpeed = hasSlow ? AVALANCHE_SPEED * 0.5 : AVALANCHE_SPEED;
    avalanche.current.x += avSpeed;
    if (avalanche.current.x < p.x - 1400) avalanche.current.x = p.x - 1400; 

    if (p.x < avalanche.current.x + 50) { 
       gameOver();
       return;
    }

    // Spawning
    if (gameObjects.current.length < 10 || p.x > gameObjects.current[gameObjects.current.length-1].x - 600) {
       const lastX = gameObjects.current.length > 0 ? gameObjects.current[gameObjects.current.length-1].x : p.x;
       let spawnX = lastX + 150 + Math.random() * 300;
       let r = Math.random();
       let type: any = 'coin';

       if (r > 0.98) type = 'gift'; // Loot Box
       else if (r > 0.96) type = 'diamond';
       else if (r > 0.95) type = 'snowmobile'; 
       else if (r > 0.93) type = 'eagle';
       else if (r > 0.90) type = 'penguin';
       else if (r > 0.85) type = 'ice';
       else if (r > 0.75) type = 'drift';
       else if (r > 0.60) type = 'tree';
       else if (r > 0.50) type = 'rock';
       else {
          for(let i=0; i<5; i++) {
             gameObjects.current.push({
                id: Math.random(), type: 'coin',
                x: spawnX + i*40, y: -60 - Math.sin(i*0.5)*60
             });
          }
          type = 'skip';
       }

       if (type !== 'skip') {
          let yOff = 0;
          if (type === 'eagle') yOff = -180 - Math.random()*100;
          gameObjects.current.push({ id: Math.random(), type, x: spawnX, y: yOff });
       }
    }
    
    gameObjects.current = gameObjects.current.filter(o => o.x > p.x - 800);

    // Collision
    gameObjects.current.forEach(obj => {
       if (obj.collected) return;
       const objGround = getTerrainHeight(obj.x);
       const objY = obj.type === 'eagle' || obj.type === 'coin' || obj.type === 'diamond' || obj.type === 'gift' ? objGround + obj.y : objGround;
       
       let hitDist = 50;
       if (obj.type === 'ice' || obj.type === 'drift') hitDist = 40;
       if (hasMagnet && (obj.type === 'coin' || obj.type === 'diamond')) hitDist = 200; 

       if (hasMagnet && (obj.type === 'coin' || obj.type === 'diamond')) {
           const distToPlayer = Math.hypot(p.x - obj.x, p.y - objY);
           if (distToPlayer < 400) {
               obj.x += (p.x - obj.x) * 0.15;
               if (obj.y > -100) obj.y -= 5;
           }
       }

       const dist = Math.hypot(p.x - obj.x, p.y - objY);
       
       if (dist < hitDist) {
          if (obj.type === 'coin') {
             if (hasMagnet && dist > 40) obj.collected = true; 
             else obj.collected = true;
             setCoins(c => c + 1);
             setScore(s => s + 50);
             audio.playCoin();
          } else if (obj.type === 'diamond') {
             obj.collected = true;
             setDiamonds(d => d + 1);
             setScore(s => s + 500);
             audio.playDiamond();
             triggerMsg("DIAMOND!");
          } else if (obj.type === 'gift') {
             obj.collected = true;
             const randomId = POWERUPS[Math.floor(Math.random() * POWERUPS.length)].id;
             activatePowerup(randomId, false);
          } else if (['penguin', 'eagle', 'snowmobile'].includes(obj.type)) {
             obj.collected = true;
             p.ride = obj.type as RideType;
             p.invincible = 30;
             audio.playRide(p.ride as string);
             triggerMsg(obj.type.toUpperCase() + " RIDE!");
             p.vx = Math.max(p.vx, BOOST_SPEED);
             if (p.ride === 'eagle') p.vy = -8;
          } else if (obj.type === 'ice') {
             if (p.grounded) {
                 p.vx += 4; 
                 obj.collected = true; 
                 triggerMsg("SLIPPERY!");
             }
          } else if (obj.type === 'drift') {
             if (p.grounded && p.ride === 'none' && !hasShield && !hasNitro) {
                 p.vx *= 0.7; 
                 obj.collected = true;
             } else if (p.ride === 'snowmobile' || hasShield || hasNitro) {
                 obj.collected = true;
                 triggerMsg("PLOWED!");
                 audio.playCrash();
             }
          } else if (['rock', 'tree'].includes(obj.type)) {
             if (p.invincible > 0 || hasShield || hasNitro) {
                 obj.collected = true;
                 audio.playCrash();
                 return;
             }
             if (p.ride !== 'none') {
                obj.collected = true;
                audio.playCrash();
                p.ride = 'none';
                p.invincible = 60;
                p.vx *= 0.8;
                p.vy = -5;
                triggerMsg("SHIELD BREAK!");
             } else {
                if (p.grounded) {
                  p.vx *= 0.3;
                  obj.collected = true;
                  audio.playCrash();
                  triggerMsg("STUMBLED!");
                  avalanche.current.x += 100;
                }
             }
          }
       }
    });

    if (p.distance > score) setScore(Math.floor(p.distance));

    // --- RENDER ---
    ctx.fillStyle = '#020617'; 
    ctx.fillRect(0, 0, w, h);

    camera.current.x = p.x - w * 0.25;
    const targetCamY = p.y - h * 0.6;
    camera.current.y += (targetCamY - camera.current.y) * 0.1;

    // View Tilt
    if (containerRef.current) {
        let tilt = 0;
        if (p.grounded && p.vx > BOOST_SPEED) {
            tilt = (Math.random() - 0.5) * 2; 
        }
        containerRef.current.style.transform = `rotate(${tilt}deg) scale(${p.ride === 'eagle' ? 0.95 : 1})`;
    }

    // Parallax
    ctx.fillStyle = '#fff';
    for (let i=0; i<30; i++) {
        const x = ((i * 100) + p.x * 0.1) % w;
        const y = (i * 50) % h;
        ctx.beginPath(); ctx.arc(x,y, Math.random()*2, 0, Math.PI*2); ctx.fill();
    }

    // Mountains
    ctx.fillStyle = '#1e293b'; 
    ctx.beginPath(); ctx.moveTo(0, h);
    for(let i=0; i<=w; i+=20) {
        const mx = i + camera.current.x * 0.1;
        ctx.lineTo(i, h - 350 + Math.sin(mx*0.002)*200);
    }
    ctx.lineTo(w, h); ctx.fill();

    ctx.fillStyle = '#0f172a'; 
    ctx.beginPath(); ctx.moveTo(0, h);
    for(let i=0; i<=w; i+=20) {
        const mx = i + camera.current.x * 0.3;
        ctx.lineTo(i, h - 200 + Math.sin(mx*0.005)*100);
    }
    ctx.lineTo(w, h); ctx.fill();
    ctx.strokeStyle = '#0891b2'; 
    ctx.lineWidth = 1;
    ctx.stroke();

    // Terrain
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 4;
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#06b6d4';
    
    ctx.beginPath();
    ctx.moveTo(0, h + 500);
    for (let i = -50; i <= w + 50; i += 20) {
       const wx = camera.current.x + i;
       const wy = getTerrainHeight(wx) - camera.current.y;
       ctx.lineTo(i, wy);
    }
    ctx.lineTo(w+50, h+500);
    ctx.fill(); ctx.stroke();
    
    ctx.shadowBlur = 0;

    // Objects
    gameObjects.current.forEach(obj => {
       if (obj.collected && !['rock','tree','ice','drift'].includes(obj.type)) return;
       const terrainH = getTerrainHeight(obj.x);
       const scrX = obj.x - camera.current.x;
       let yOff = 0;
       if (['rock', 'tree', 'penguin', 'snowmobile', 'drift', 'ice'].includes(obj.type)) yOff = 0;
       else if (['eagle', 'coin', 'diamond', 'gift'].includes(obj.type)) yOff = obj.y;

       const scrY = terrainH + yOff - camera.current.y;
       
       if (scrX > -50 && scrX < w + 50) {
          ctx.save();
          ctx.translate(scrX, scrY);
          
          if (obj.type === 'coin') {
             ctx.shadowBlur = 15; ctx.shadowColor = '#facc15';
             ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, -15, 12, 0, Math.PI*2); ctx.fill();
             ctx.fillStyle = '#000'; ctx.font="bold 14px Arial"; ctx.textAlign='center'; ctx.fillText('$', 0, -10);
          } else if (obj.type === 'diamond') {
             ctx.shadowBlur = 15; ctx.shadowColor = '#a855f7';
             ctx.fillStyle = '#d8b4fe'; ctx.beginPath(); ctx.moveTo(0,-30); ctx.lineTo(15,-15); ctx.lineTo(0,0); ctx.lineTo(-15,-15); ctx.fill();
             ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.moveTo(0,-30); ctx.lineTo(10,-15); ctx.lineTo(0,-5); ctx.fill();
          } else if (obj.type === 'gift') {
             ctx.shadowBlur = 20; ctx.shadowColor = '#fff';
             ctx.fillStyle = '#f43f5e'; ctx.fillRect(-15,-30,30,30);
             ctx.fillStyle = '#facc15'; ctx.fillRect(-5,-30,10,30); ctx.fillRect(-15,-20,30,10);
             ctx.font = "20px Arial"; ctx.textAlign="center"; ctx.fillText("?", 0, -35);
          } else if (obj.type === 'tree') {
             ctx.shadowBlur = 5; ctx.shadowColor = '#22c55e';
             ctx.fillStyle = '#064e3b'; ctx.beginPath(); ctx.moveTo(0,-70); ctx.lineTo(-20,-10); ctx.lineTo(20,-10); ctx.fill();
             ctx.strokeStyle = '#22c55e'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(0,-70); ctx.lineTo(-20,-10); ctx.lineTo(20,-10); ctx.closePath(); ctx.stroke();
             ctx.fillStyle = '#451a03'; ctx.fillRect(-5,-10,10,10);
          } else if (obj.type === 'rock') {
             ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(0,-10,15,Math.PI,0); ctx.fill();
             ctx.strokeStyle = '#94a3b8'; ctx.stroke();
          } else if (obj.type === 'ice') {
             ctx.scale(1, 0.3);
             ctx.fillStyle = 'rgba(165, 243, 252, 0.6)'; ctx.beginPath(); ctx.arc(0, -10, 30, 0, Math.PI*2); ctx.fill();
             ctx.strokeStyle = '#fff'; ctx.lineWidth=2; ctx.stroke();
          } else if (obj.type === 'drift') {
             ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(0, 0, 20, Math.PI, 0); ctx.fill();
          } else if (obj.type === 'penguin') {
             ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0,-10,15,20,0,0,Math.PI*2); ctx.fill();
             ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(0,-10,10,15,0,0,Math.PI*2); ctx.fill();
             ctx.fillStyle = 'orange'; ctx.beginPath(); ctx.moveTo(-5,-25); ctx.lineTo(5,-25); ctx.lineTo(0,-20); ctx.fill();
          } else if (obj.type === 'eagle') {
             ctx.shadowBlur = 10; ctx.shadowColor = '#f97316';
             ctx.fillStyle = '#c2410c'; ctx.beginPath(); ctx.moveTo(-20,0); ctx.lineTo(20,0); ctx.lineTo(0,10); ctx.fill();
             ctx.beginPath(); ctx.ellipse(0,0,25,5,0,0,Math.PI*2); ctx.fill();
          } else if (obj.type === 'snowmobile') {
             ctx.shadowBlur = 10; ctx.shadowColor = '#ef4444';
             ctx.fillStyle = '#ef4444'; ctx.fillRect(-20,-20,40,15);
             ctx.fillStyle = '#111'; ctx.fillRect(-15,-5,30,5);
          }
          ctx.restore();
       }
    });

    // Player
    const pScrX = p.x - camera.current.x;
    const pScrY = p.y - camera.current.y;
    ctx.save();
    ctx.translate(pScrX, pScrY);
    ctx.rotate(p.rot * Math.PI / 180);

    // Player Effects
    if (hasShield || hasNitro) {
        ctx.beginPath(); ctx.arc(0, -20, 40, 0, Math.PI*2);
        ctx.fillStyle = hasNitro ? 'rgba(255, 100, 0, 0.3)' : 'rgba(0, 200, 255, 0.3)';
        ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth=1; ctx.stroke();
    }

    if (p.ride === 'penguin') {
        ctx.translate(-30, -35);
        ctx.shadowBlur = 10; ctx.shadowColor = '#fff';
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(30, 40, 25, 10, 0, 0, Math.PI*2); ctx.fill(); 
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(30, 38, 18, 7, 0, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#0ea5e9'; ctx.beginPath(); ctx.arc(30, 20, 10, 0, Math.PI*2); ctx.fill();
    } else if (p.ride === 'eagle') {
        ctx.translate(-30, -60);
        ctx.shadowBlur = 15; ctx.shadowColor = '#f97316';
        ctx.fillStyle = '#c2410c'; ctx.beginPath(); ctx.moveTo(0,20); ctx.lineTo(60,20); ctx.lineTo(30,40); ctx.fill(); 
        ctx.fillStyle = '#0ea5e9'; ctx.beginPath(); ctx.arc(30, 50, 10, 0, Math.PI*2); ctx.fill(); 
    } else if (p.ride === 'snowmobile') {
        ctx.translate(-30, -35);
        ctx.shadowBlur = 15; ctx.shadowColor = '#ef4444';
        ctx.fillStyle = '#ef4444'; ctx.fillRect(10, 20, 40, 15);
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.roundRect(10, 35, 40, 5, 2); ctx.fill();
        ctx.fillStyle = '#0ea5e9'; ctx.beginPath(); ctx.arc(25, 15, 10, 0, Math.PI*2); ctx.fill();
    } else {
        ctx.translate(-25, -45);
        ctx.shadowBlur = 10; ctx.shadowColor = '#06b6d4';
        ctx.strokeStyle = '#06b6d4'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(5, 45); ctx.quadraticCurveTo(25, 50, 45, 45); ctx.stroke();
        ctx.fillStyle = '#f43f5e'; ctx.fillRect(20, 25, 10, 15);
        ctx.fillStyle = '#fcd34d'; ctx.beginPath(); ctx.arc(25, 20, 8, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.moveTo(17,18); ctx.lineTo(33,18); ctx.lineTo(25,8); ctx.fill();
        ctx.strokeStyle = '#facc15'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(25,28); ctx.lineTo(10,25); ctx.stroke();
    }
    ctx.restore();

    // Avalanche
    const avScrX = avalanche.current.x - camera.current.x;
    if (avScrX > -200) {
       const grad = ctx.createLinearGradient(avScrX, 0, avScrX + 200, 0);
       grad.addColorStop(0.2, 'rgba(255, 255, 255, 1)');
       grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
       ctx.fillStyle = grad;
       ctx.fillRect(0, 0, avScrX + 200, h);
       
       ctx.shadowBlur = 10; ctx.shadowColor = '#fff';
       ctx.fillStyle = '#fff';
       for(let i=0; i<40; i++) {
          const size = Math.random()*30 + 10;
          ctx.beginPath(); ctx.arc(avScrX + 150 + Math.random()*100, Math.random()*h, size, 0, Math.PI*2); ctx.fill();
       }
       ctx.shadowBlur = 0;
    }

    reqRef.current = requestAnimationFrame(update);
  }, [gameState, activeEffects, isPaused]);

  // --- Controls ---
  const handleInputStart = () => {
    if (gameState !== 'PLAYING' || isPaused) return;
    input.current.holding = true;
    if (player.current.grounded) {
        player.current.vy = BASE_JUMP_FORCE;
        player.current.grounded = false;
        player.current.y -= 2;
        audio.playJump();
    }
  };

  const handleInputEnd = () => {
    input.current.holding = false;
  };

  const toPowerups = () => {
    setGameState('SELECT_POWERUPS');
  };

  const startGame = () => {
    audio.init();
    
    // FIX: Spawn player ON THE GROUND
    const startY = getTerrainHeight(0);
    player.current = { 
        x: 0, y: startY, vx: NORMAL_SPEED, vy: 0, rot: 0, 
        grounded: true, distance: 0, ride: 'none', 
        invincible: 0, totalRot: 0 
    };
    
    // FIX: Camera starts at correct Y
    const h = canvasRef.current?.height || 600;
    camera.current = { x: 0, y: startY - h * 0.6 };

    avalanche.current.x = -600;
    gameObjects.current = [];
    setScore(0);
    setCoins(0);
    setDiamonds(0);
    setMsg(null);
    setCurrentRide('none');
    setActiveEffects({});
    setIsPaused(false); 
    
    // Copy loadout to available activatables
    setAvailablePowerups([...selectedLoadout]);

    setGameState('PLAYING');
    setActiveMenu('NONE');
  };

  const gameOver = () => {
    if (score > highScore) setHighScore(score);
    setGameState('GAMEOVER');
    audio.playCrash();
  };

  const quitToHome = () => {
      setGameState('START');
      setIsPaused(false);
      setActiveMenu('NONE');
  };

  const togglePause = () => {
      if (gameState !== 'PLAYING') return;
      setIsPaused(prev => !prev);
      audio.playClick();
  };

  useEffect(() => {
    if (gameState === 'PLAYING' && !isPaused) {
       reqRef.current = requestAnimationFrame(update);
    }
    return () => {
       if (reqRef.current) cancelAnimationFrame(reqRef.current);
    };
  }, [gameState, update, isPaused]);

  // Resize - Fixed Initial Size
  useEffect(() => {
     const cvs = canvasRef.current;
     if (cvs && cvs.parentElement) {
        cvs.width = cvs.parentElement.clientWidth;
        cvs.height = cvs.parentElement.clientHeight;
     }
  }, []);

  return (
    <div 
       ref={containerRef}
       className="relative w-full h-full overflow-hidden select-none touch-none bg-slate-950"
       onPointerDown={handleInputStart}
       onPointerUp={handleInputEnd}
       onPointerLeave={handleInputEnd}
    >
       <canvas ref={canvasRef} className="block w-full h-full" />
       
       {/* HUD - HIDE WHEN MENUS OPEN */}
       {activeMenu === 'NONE' && (
       <div className="absolute top-4 left-4 flex flex-col pointer-events-none z-20">
          <span className="text-4xl font-black italic text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500 drop-shadow-[0_0_5px_rgba(6,182,212,0.8)]" style={{WebkitTextStroke: '1px cyan'}}>
              {score}m
          </span>
          <div className="flex items-center gap-2 mt-1">
              <div className="flex items-center gap-1 text-yellow-300 font-bold bg-black/50 px-3 py-1 rounded-full w-fit backdrop-blur-sm border border-yellow-500/30">
                 <span>$</span> {coins}
              </div>
              <div className="flex items-center gap-1 text-purple-300 font-bold bg-black/50 px-3 py-1 rounded-full w-fit backdrop-blur-sm border border-purple-500/30">
                 <span>💎</span> {diamonds}
              </div>
          </div>
       </div>
       )}

       {/* ACTIVE POWERUP BUTTONS (Inventory) */}
       {gameState === 'PLAYING' && !isPaused && (
           <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-4 pointer-events-auto z-30">
               {availablePowerups.map(id => {
                   const def = POWERUPS.find(p => p.id === id);
                   return (
                       <button
                          key={id}
                          onPointerDown={(e) => { e.stopPropagation(); activatePowerup(id, true); }}
                          className="w-16 h-16 rounded-full bg-cyan-900/80 border-2 border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.5)] flex flex-col items-center justify-center active:scale-90 transition-transform animate-in zoom-in"
                       >
                           <span className="text-2xl">{def?.icon}</span>
                           <span className="text-[9px] font-bold text-white uppercase">{def?.name.split(' ')[0]}</span>
                       </button>
                   );
               })}
           </div>
       )}

       {/* ACTIVE EFFECT INDICATORS */}
       <div className="absolute top-20 left-4 flex flex-col gap-2 pointer-events-none z-20">
           {Object.keys(activeEffects).map(id => {
               const def = POWERUPS.find(p => p.id === id);
               const pct = (activeEffects[id] / (def?.duration || 300)) * 100;
               return (
                   <div key={id} className="flex items-center gap-2">
                       <div className="w-8 h-8 rounded-full bg-cyan-500/50 flex items-center justify-center text-sm">{def?.icon}</div>
                       <div className="w-24 h-2 bg-slate-800 rounded-full overflow-hidden border border-white/20">
                           <div className="h-full bg-cyan-400 transition-all duration-75" style={{width: `${pct}%`}} />
                       </div>
                   </div>
               );
           })}
       </div>

       {/* Menu Buttons - High Z-Index to be clickable on Start Screen */}
       <div className="absolute top-4 right-4 flex gap-2 pointer-events-auto z-50">
          {/* Pause Button (Only in Playing) */}
          {gameState === 'PLAYING' && !isPaused && (
             <button 
                onClick={(e) => { e.stopPropagation(); togglePause(); }}
                className="w-10 h-10 bg-slate-800/80 backdrop-blur-md rounded-full flex items-center justify-center border border-cyan-500/30 text-white shadow-[0_0_10px_rgba(6,182,212,0.2)] active:scale-90 transition-transform"
             >
                <span className="text-sm font-bold">⏸</span>
             </button>
          )}

          <button 
             onClick={(e) => { e.stopPropagation(); setActiveMenu('LEADERBOARD'); }}
             className="w-10 h-10 bg-slate-800/80 backdrop-blur-md rounded-full flex items-center justify-center border border-cyan-500/30 text-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.2)] active:scale-90 transition-transform"
          >
             <span className="text-lg">🏆</span>
          </button>
          <button 
             onClick={(e) => { e.stopPropagation(); setActiveMenu('PROFILE'); }}
             className="w-10 h-10 bg-slate-800/80 backdrop-blur-md rounded-full flex items-center justify-center border border-cyan-500/30 text-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.2)] active:scale-90 transition-transform"
          >
             <span className="text-lg">👤</span>
          </button>
       </div>

       {/* High Score Celebration */}
       {showHighScoreAnim && (
         <div className="absolute top-24 left-0 w-full flex flex-col items-center justify-center animate-bounce z-50 pointer-events-none">
            <h2 className="text-4xl font-black text-yellow-300 drop-shadow-[0_0_15px_rgba(250,204,21,0.8)] italic bg-black/60 px-6 py-2 rounded-2xl backdrop-blur-md border border-yellow-300/50">
               NEW RECORD!
            </h2>
         </div>
       )}

       {/* Trick/Status Message */}
       {msg && (
          <div className="absolute top-1/3 w-full text-center pointer-events-none z-30">
             <span className="text-4xl font-black italic text-white drop-shadow-[0_0_10px_#ec4899] animate-float tracking-tighter" style={{WebkitTextStroke: '1px magenta'}}>
                {msg}
             </span>
          </div>
       )}

       {/* Start Screen */}
       {gameState === 'START' && activeMenu === 'NONE' && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center backdrop-blur-sm z-40">
             <div className="w-48 h-48 mb-4 animate-float">
                {PLAYER_SVG}
             </div>
             <h1 className="text-6xl font-black italic text-white mb-2 drop-shadow-[0_0_20px_#06b6d4] tracking-tighter transform -rotate-3">
                NEON<span className="text-cyan-400">RUSH</span>
             </h1>
             <button 
                onClick={(e) => { e.stopPropagation(); toPowerups(); }}
                className="bg-cyan-500 text-white font-black text-xl px-12 py-4 rounded-full shadow-[0_0_25px_rgba(6,182,212,0.6)] active:scale-95 transition-transform hover:scale-105 hover:bg-cyan-400 border-2 border-white/20 mt-8"
             >
                TAP TO PLAY
             </button>
          </div>
       )}

       {/* Powerup Selection Screen */}
       {gameState === 'SELECT_POWERUPS' && (
           <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center z-50 p-6 animate-in fade-in">
              <h2 className="text-3xl font-black italic text-white mb-1 tracking-tighter">SELECT LOADOUT</h2>
              <p className="text-cyan-400 text-sm mb-6">PICK 3 SINGLE-USE SKILLS</p>
              
              <div className="grid grid-cols-2 gap-3 w-full max-w-sm mb-8">
                  {POWERUPS.map(p => {
                      const isSelected = selectedLoadout.includes(p.id);
                      return (
                        <button 
                           key={p.id}
                           onClick={(e) => { e.stopPropagation(); toggleLoadout(p.id); }}
                           className={`p-3 rounded-xl border flex flex-col items-center gap-1 transition-all active:scale-95 ${isSelected ? 'bg-cyan-900/50 border-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.3)]' : 'bg-slate-900 border-white/10 opacity-70'}`}
                        >
                            <span className="text-2xl">{p.icon}</span>
                            <span className={`text-xs font-bold uppercase ${isSelected ? 'text-white' : 'text-slate-400'}`}>{p.name}</span>
                            <span className="text-[9px] text-slate-500 leading-tight">{p.desc}</span>
                        </button>
                      );
                  })}
              </div>

              <button 
                onClick={(e) => { e.stopPropagation(); startGame(); }}
                className="bg-yellow-500 text-black font-black text-xl px-16 py-4 rounded-full shadow-[0_0_20px_rgba(234,179,8,0.5)] active:scale-95 transition-transform hover:bg-yellow-400"
             >
                RACE START
             </button>
           </div>
       )}

       {/* Pause Menu Overlay */}
       {isPaused && activeMenu === 'NONE' && (
           <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md flex flex-col items-center justify-center z-50 animate-in fade-in">
               <h2 className="text-5xl font-black text-white italic mb-8 drop-shadow-[0_0_10px_#fff]">PAUSED</h2>
               <div className="flex flex-col gap-4 w-64">
                   <button 
                       onClick={(e) => { e.stopPropagation(); togglePause(); }}
                       className="bg-cyan-500 text-white font-black text-xl py-3 rounded-full shadow-[0_0_15px_rgba(6,182,212,0.5)] active:scale-95 transition-transform"
                   >
                       RESUME
                   </button>
                   <button 
                       onClick={(e) => { e.stopPropagation(); startGame(); }}
                       className="bg-slate-800 text-white font-bold text-lg py-3 rounded-full border border-white/20 active:scale-95 transition-transform hover:bg-slate-700"
                   >
                       RESTART
                   </button>
                   <button 
                       onClick={(e) => { e.stopPropagation(); quitToHome(); }}
                       className="bg-slate-900 text-slate-400 font-bold text-lg py-3 rounded-full border border-white/10 active:scale-95 transition-transform hover:text-white"
                   >
                       EXIT TO HOME
                   </button>
               </div>
           </div>
       )}

       {/* Game Over */}
       {gameState === 'GAMEOVER' && activeMenu === 'NONE' && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center z-50 animate-in zoom-in duration-300">
             <h2 className="text-6xl font-black text-white italic mb-8 drop-shadow-[0_0_20px_#ef4444]">BURIED!</h2>
             
             <div className="grid grid-cols-2 gap-4 mb-8 w-72">
                <div className="bg-slate-900/80 p-4 rounded-2xl text-center border border-cyan-500/20 shadow-[0_0_15px_rgba(6,182,212,0.1)]">
                   <p className="text-[10px] text-cyan-400/70 uppercase font-bold">Distance</p>
                   <p className="text-3xl font-black text-white">{score}m</p>
                </div>
                <div className="bg-slate-900/80 p-4 rounded-2xl text-center border border-yellow-500/20 shadow-[0_0_15px_rgba(250,204,21,0.1)]">
                   <p className="text-[10px] text-yellow-400/70 uppercase font-bold">Loot</p>
                   <p className="text-3xl font-black text-yellow-400 flex items-center justify-center gap-2">
                       <span>${coins}</span>
                       <span className="text-purple-400 text-xl">+{diamonds}💎</span>
                   </p>
                </div>
             </div>
             
             <button 
                onClick={(e) => { e.stopPropagation(); startGame(); }}
                className="bg-cyan-500 text-white font-black text-xl px-16 py-4 rounded-full shadow-[0_0_20px_rgba(6,182,212,0.5)] hover:bg-cyan-400 active:scale-95 transition-transform mb-4 border-2 border-white/20"
             >
                RETRY
             </button>
             <button onClick={(e)=>{e.stopPropagation(); quitToHome(); }} className="text-slate-500 text-sm font-bold hover:text-white transition-colors py-2 px-4 rounded-full border border-transparent hover:border-slate-700">
                MAIN MENU
             </button>
          </div>
       )}

       {/* Leaderboard - DYNAMIC WITH USER SCORE */}
       {activeMenu === 'LEADERBOARD' && (
          <div className="absolute inset-0 bg-slate-950/98 z-50 flex flex-col p-6 animate-in slide-in-from-right">
             <div className="flex justify-between items-center mb-8">
                <h3 className="text-3xl font-black italic text-cyan-400 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)] tracking-tighter">LEADERBOARD</h3>
                <button onClick={(e)=>{e.stopPropagation(); setActiveMenu('NONE')}} className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center hover:bg-slate-700">✕</button>
             </div>
             <div className="flex-1 overflow-y-auto no-scrollbar space-y-3">
                {[...baseLeaderboard, {name: "You", score: highScore}]
                   .sort((a,b) => b.score - a.score)
                   .map((p,i) => (
                   <div key={i} className={`flex items-center p-4 rounded-xl border ${p.name==='You'?'bg-cyan-900/20 border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.2)]':'bg-slate-900 border-slate-800'}`}>
                      <span className={`w-8 font-black text-lg ${i<3?'text-yellow-400 drop-shadow-[0_0_5px_rgba(250,204,21,0.5)]':'text-slate-600'}`}>#{i+1}</span>
                      <span className="flex-1 font-bold text-slate-200">{p.name}</span>
                      <span className="font-mono text-cyan-300 font-bold">{p.score}m</span>
                   </div>
                ))}
             </div>
          </div>
       )}

       {/* Profile */}
       {activeMenu === 'PROFILE' && (
          <div className="absolute inset-0 bg-slate-950/98 z-50 flex flex-col p-6 animate-in slide-in-from-right">
             <div className="flex justify-between items-center mb-8">
                <h3 className="text-3xl font-black italic text-cyan-400 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)] tracking-tighter">PILOT PROFILE</h3>
                <button onClick={(e)=>{e.stopPropagation(); setActiveMenu('NONE')}} className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center hover:bg-slate-700">✕</button>
             </div>
             <div className="flex flex-col items-center mb-8">
                <div className="w-24 h-24 bg-cyan-500 rounded-full mb-4 border-4 border-white shadow-[0_0_20px_rgba(6,182,212,0.5)] flex items-center justify-center overflow-hidden">
                   <div className="w-full h-full scale-125">{PLAYER_SVG}</div>
                </div>
                <h4 className="text-2xl font-bold text-white">Snow Rookie</h4>
                <p className="text-cyan-400/60 text-sm font-mono">Level 12 • ID: #8821</p>
             </div>
             <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-800">
                   <p className="text-xs text-slate-500 uppercase font-bold">Best Score</p>
                   <p className="text-xl font-bold text-white">{highScore}m</p>
                </div>
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-800">
                   <p className="text-xs text-slate-500 uppercase font-bold">Lifetime Loot</p>
                   <p className="text-xl font-bold text-white">${coins * 10 + diamonds * 500}</p>
                </div>
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-800">
                   <p className="text-xs text-slate-500 uppercase font-bold">Rides Caught</p>
                   <p className="text-xl font-bold text-white">156</p>
                </div>
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-800">
                   <p className="text-xs text-slate-500 uppercase font-bold">Achievements</p>
                   <p className="text-xl font-bold text-white">4/20</p>
                </div>
             </div>
          </div>
       )}
    </div>
  );
};

export default GameSandbox;