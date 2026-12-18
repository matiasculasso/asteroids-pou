'use strict';

const canvas = document.getElementById( 'canvas' );
const ctx = canvas.getContext( '2d' );
const W = 800;
const H = 600;

// ── Input ─────────────────────────────────────────────────────────────────────

const keys = {};
const justPressed = {};

window.addEventListener( 'keydown', e => {
  if ( !keys[ e.code ] ) justPressed[ e.code ] = true;
  keys[ e.code ] = true;
} );
window.addEventListener( 'keyup', e => { keys[ e.code ] = false; } );

function setKey( code, down ) {
  if ( down && !keys[ code ] ) justPressed[ code ] = true;
  keys[ code ] = down;
}

// Controles táctiles: botones con data-key que alimentan el mismo objeto keys
document.querySelectorAll( '#touch-controls [data-key]' ).forEach( btn => {
  const code = btn.dataset.key;
  const on = e => { e.preventDefault(); btn.setPointerCapture( e.pointerId ); setKey( code, true ); };
  const off = e => { e.preventDefault(); setKey( code, false ); };
  btn.addEventListener( 'pointerdown', on );
  btn.addEventListener( 'pointerup', off );
  btn.addEventListener( 'pointercancel', off );
  btn.addEventListener( 'lostpointercapture', off );
  btn.addEventListener( 'contextmenu', e => e.preventDefault() );
} );
// Cruceta: la dirección sale de dónde está el dedo respecto al centro (permite deslizar y diagonales)
const dpad = document.getElementById( 'dpad' );
if ( dpad ) {
  const DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up' };
  const apply = ( dirs ) => {
    for ( const [ code, name ] of Object.entries( DIRS ) ) {
      setKey( code, dirs[ name ] );
      dpad.classList.toggle( 'on-' + name, dirs[ name ] );
    }
  };
  const fromEvent = e => {
    const r = dpad.getBoundingClientRect();
    const dx = ( e.clientX - ( r.left + r.width / 2 ) ) / ( r.width / 2 );
    const dy = ( e.clientY - ( r.top + r.height / 2 ) ) / ( r.height / 2 );
    apply( { left: dx < -0.3, right: dx > 0.3, up: dy < -0.3 } );
  };
  const release = e => { e.preventDefault(); apply( {} ); };
  dpad.addEventListener( 'pointerdown', e => { e.preventDefault(); dpad.setPointerCapture( e.pointerId ); fromEvent( e ); } );
  dpad.addEventListener( 'pointermove', e => { if ( dpad.hasPointerCapture( e.pointerId ) ) fromEvent( e ); } );
  dpad.addEventListener( 'pointerup', release );
  dpad.addEventListener( 'pointercancel', release );
  dpad.addEventListener( 'lostpointercapture', release );
  dpad.addEventListener( 'contextmenu', e => e.preventDefault() );
}

// Tocar el canvas reinicia en game over
canvas.addEventListener( 'pointerdown', () => { if ( state === 'gameover' ) { setKey( 'Space', true ); setKey( 'Space', false ); } } );

function pressed( code ) {
  const val = justPressed[ code ];
  justPressed[ code ] = false;
  return val;
}

// ── Utils ─────────────────────────────────────────────────────────────────────
const wrap = ( v, max ) => ( ( v % max ) + max ) % max;
const dist = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );
const rand = ( min, max ) => min + Math.random() * ( max - min );
const randInt = ( min, max ) => Math.floor( rand( min, max + 1 ) );

// ── Constants ─────────────────────────────────────────────────────────────────
const POWERUP_DROP_CHANCE = 0.15;
const POWERUP_DURATION = 5;
const POWERUP_TTL = 12;
const SPEED_DURATION = 10;   // power-up de velocidad: cadencia y nave mucho más rápidas
const TRIPLE_SPREAD = 0.18;

// ── Bullet ────────────────────────────────────────────────────────────────────
class Bullet {
  constructor( x, y, angle ) {
    this.x = x;
    this.y = y;
    const SPEED = 520;
    this.vx = Math.cos( angle ) * SPEED;
    this.vy = Math.sin( angle ) * SPEED;
    this.ttl = 1.1;
    this.radius = 2;
    this.dead = false;
  }

  update( dt ) {
    this.x = wrap( this.x + this.vx * dt, W );
    this.y = wrap( this.y + this.vy * dt, H );
    this.ttl -= dt;
    if ( this.ttl <= 0 ) this.dead = true;
  }

  draw() {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc( this.x, this.y, this.radius, 0, Math.PI * 2 );
    ctx.fill();
  }
}

// ── Asteroid ──────────────────────────────────────────────────────────────────
// Imágenes de Pou (assets/), una al azar por asteroide
const POU_IMGS = [ 'pou1.svg', 'pou2.svg', 'pou3.png', 'pou4.png' ].map( f => {
  const img = new Image();
  img.src = 'assets/' + f;
  return img;
} );

const RADII = [ 0, 16, 30, 50 ];   // por tamaño 1, 2, 3
const SPEEDS = [ 0, 85, 55, 32 ];   // velocidad base por tamaño
const POINTS = [ 0, 100, 50, 20 ];  // puntos por tamaño

// Multiplicador de velocidad que crece con el nivel (+15% por nivel, tope x2.5)
const levelSpeed = () => Math.min( 1 + 0.15 * ( level - 1 ), 2.5 );

// Cantidad de pous por nivel: 3, 5, 8, 13, 21 (Fibonacci, con tope en 21)
function fibCount( lvl ) {
  let a = 3, b = 5;
  for ( let i = 1; i < lvl; i++ ) [ a, b ] = [ b, a + b ];
  return Math.min( a, 21 );
}

class Asteroid {
  constructor( x, y, size = 3 ) {
    this.x = x;
    this.y = y;
    this.size = size;
    this.radius = RADII[ size ];
    this.dead = false;

    const angle = rand( 0, Math.PI * 2 );
    const speed = ( SPEEDS[ size ] + rand( -15, 15 ) ) * levelSpeed();
    this.vx = Math.cos( angle ) * speed;
    this.vy = Math.sin( angle ) * speed;
    this.rotSpeed = rand( -1.2, 1.2 );
    this.rot = rand( 0, Math.PI * 2 );

    this.img = POU_IMGS[ randInt( 0, POU_IMGS.length - 1 ) ];
  }

  update( dt ) {
    this.x = wrap( this.x + this.vx * dt, W );
    this.y = wrap( this.y + this.vy * dt, H );
    this.rot += this.rotSpeed * dt;
  }

  split() {
    if ( this.size <= 1 ) return [];
    return [
      new Asteroid( this.x, this.y, this.size - 1 ),
      new Asteroid( this.x, this.y, this.size - 1 ),
    ];
  }

  draw() {
    ctx.save();
    ctx.translate( this.x, this.y );
    ctx.rotate( this.rot );
    const w = this.radius * 2.2;
    const h = w * ( this.img.naturalHeight / this.img.naturalWidth || 1 );
    ctx.drawImage( this.img, -w / 2, -h / 2, w, h );
    ctx.restore();
  }
}

// ── Boss ──────────────────────────────────────────────────────────────────────
// Imagen de Pou teñida (cacheada en un canvas aparte)
function tintImage( img, color ) {
  const c = document.createElement( 'canvas' );
  c.width = 256;
  c.height = Math.round( 256 * ( img.naturalHeight / img.naturalWidth || 1 ) );
  const g = c.getContext( '2d' );
  g.drawImage( img, 0, 0, c.width, c.height );
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = color;
  g.fillRect( 0, 0, c.width, c.height );
  return c;
}

class Boss {
  constructor() {
    this.radius = 62;
    this.maxHp = 14 + 7 * level;
    this.hp = this.maxHp;
    this.dead = false;
    this.t = 0;
    this.hitFlash = 0;
    do {
      this.x = rand( 0, W );
      this.y = rand( 0, H );
    } while ( dist( this, ship ) < 220 );
    const angle = rand( 0, Math.PI * 2 );
    const speed = ( 65 + 8 * level ) * Math.min( 1 + 0.12 * ( level - 1 ), 2.5 );
    this.vx = Math.cos( angle ) * speed;
    this.vy = Math.sin( angle ) * speed;
    this.base = POU_IMGS[ 3 ];
    this.red = null;
    this.white = null;
  }

  update( dt ) {
    this.t += dt;
    this.hitFlash = Math.max( 0, this.hitFlash - dt );
    this.x = wrap( this.x + this.vx * dt, W );
    this.y = wrap( this.y + this.vy * dt, H );
  }

  draw() {
    if ( !this.base.naturalWidth ) return;
    if ( !this.red ) {
      this.red = tintImage( this.base, 'rgba(255,0,0,0.75)' );
      this.white = tintImage( this.base, 'rgba(255,255,255,0.85)' );
    }
    const pulse = 0.5 + 0.5 * Math.sin( this.t * 10 );
    ctx.save();
    ctx.translate( this.x, this.y );
    ctx.rotate( Math.sin( this.t * 2 ) * 0.25 );
    ctx.shadowColor = '#f00';
    ctx.shadowBlur = 15 + 30 * pulse;
    const img = this.hitFlash > 0 ? this.white : this.red;
    const w = this.radius * 2.3;
    const h = w * ( img.height / img.width );
    ctx.globalAlpha = 0.8 + 0.2 * pulse;
    ctx.drawImage( img, -w / 2, -h / 2, w, h );
    ctx.restore();
  }
}

// ── Bomba ─────────────────────────────────────────────────────────────────────
// Aparece 2 veces por nivel; si una bala le da, destruye todos los pous activos.
const BOMBS_PER_LEVEL = 2;
const BOMB_LIFETIME = 12;

class Bomb {
  constructor() {
    this.radius = 17;
    this.ttl = BOMB_LIFETIME;
    this.t = 0;
    this.dead = false;
    do {
      this.x = rand( 40, W - 40 );
      this.y = rand( 60, H - 40 );
    } while ( dist( this, ship ) < 150 );
    const a = rand( 0, Math.PI * 2 );
    this.vx = Math.cos( a ) * 30;
    this.vy = Math.sin( a ) * 30;
  }

  update( dt ) {
    this.t += dt;
    this.ttl -= dt;
    if ( this.ttl <= 0 ) this.dead = true;
    this.x = wrap( this.x + this.vx * dt, W );
    this.y = wrap( this.y + this.vy * dt, H );
  }

  draw() {
    // parpadea más rápido cuando está por desaparecer
    if ( this.ttl < 3 && Math.floor( this.t * 8 ) % 2 ) return;
    const pulse = 0.5 + 0.5 * Math.sin( this.t * 8 );
    ctx.save();
    ctx.translate( this.x, this.y );
    ctx.shadowColor = '#fa0';
    ctx.shadowBlur = 10 + 14 * pulse;
    ctx.fillStyle = '#222';
    ctx.strokeStyle = '#fa0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc( 0, 2, this.radius, 0, Math.PI * 2 );
    ctx.fill();
    ctx.stroke();
    // mecha
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ccc';
    ctx.beginPath();
    ctx.moveTo( 0, 2 - this.radius );
    ctx.quadraticCurveTo( 6, -this.radius - 6, 11, -this.radius - 4 );
    ctx.stroke();
    ctx.fillStyle = pulse > 0.5 ? '#ff0' : '#f50';
    ctx.beginPath();
    ctx.arc( 11, -this.radius - 4, 3.5, 0, Math.PI * 2 );
    ctx.fill();
    // brillo
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc( -6, -3, 4, 0, Math.PI * 2 );
    ctx.fill();
    ctx.restore();
  }
}

// ── PowerUp ───────────────────────────────────────────────────────────────────
class PowerUp {
  constructor( x, y, type = 'triple' ) {
    this.type = type;   // 'triple' | 'speed'
    this.x = x;
    this.y = y;
    const angle = rand( 0, Math.PI * 2 );
    const speed = rand( 20, 40 );
    this.vx = Math.cos( angle ) * speed;
    this.vy = Math.sin( angle ) * speed;
    this.radius = 12;
    this.ttl = POWERUP_TTL;
    this.dead = false;
  }

  update( dt ) {
    this.x = wrap( this.x + this.vx * dt, W );
    this.y = wrap( this.y + this.vy * dt, H );
    this.ttl -= dt;
    if ( this.ttl <= 0 ) this.dead = true;
  }

  draw() {
    if ( this.ttl < 2 && Math.floor( this.ttl * 8 ) % 2 === 0 ) return;
    const pulse = 0.85 + Math.sin( performance.now() / 150 ) * 0.15;
    ctx.save();
    ctx.translate( this.x, this.y );
    ctx.rotate( Math.PI / 4 );
    const color = this.type === 'speed' ? '#fd0' : '#0ff';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    const r = this.radius * pulse;
    ctx.strokeRect( -r, -r, r * 2, r * 2 );
    ctx.restore();
    ctx.fillStyle = color;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText( this.type === 'speed' ? '>>' : '3x', this.x, this.y );
  }
}

// ── Ship ──────────────────────────────────────────────────────────────────────
class Ship {
  constructor() {
    this.tripleShot = 0;
    this.speedBoost = 0;
    this.reset();
  }

  reset() {
    this.x = W / 2;
    this.y = H / 2;
    this.angle = -Math.PI / 2;
    this.vx = 0;
    this.vy = 0;
    this.radius = 12;
    this.thrusting = false;
    this.invincible = 3;
    this.shootCooldown = 0;
    this.dead = false;
  }

  update( dt ) {
    if ( this.dead ) return;
    if ( this.invincible > 0 ) this.invincible -= dt;
    if ( this.shootCooldown > 0 ) this.shootCooldown -= dt;
    if ( this.tripleShot > 0 ) this.tripleShot -= dt;
    if ( this.speedBoost > 0 ) this.speedBoost -= dt;
    const fast = this.speedBoost > 0;

    const ROT = fast ? 5.5 : 3.5;   // rad/s
    const THRUST = fast ? 600 : 260;  // px/s²
    const DRAG = 0.987;

    if ( keys[ 'ArrowLeft' ] ) this.angle -= ROT * dt;
    if ( keys[ 'ArrowRight' ] ) this.angle += ROT * dt;

    this.thrusting = !!keys[ 'ArrowUp' ];
    if ( this.thrusting ) {
      this.vx += Math.cos( this.angle ) * THRUST * dt;
      this.vy += Math.sin( this.angle ) * THRUST * dt;
    }

    this.vx *= DRAG;
    this.vy *= DRAG;
    this.x = wrap( this.x + this.vx * dt, W );
    this.y = wrap( this.y + this.vy * dt, H );
  }

  tryShoot() {
    if ( this.shootCooldown > 0 || this.dead ) return [];
    this.shootCooldown = this.speedBoost > 0 ? 0.07 : 0.2;
    const NOSE = 21;
    const ox = this.x + Math.cos( this.angle ) * NOSE;
    const oy = this.y + Math.sin( this.angle ) * NOSE;
    if ( this.tripleShot > 0 ) {
      return [
        new Bullet( ox, oy, this.angle - TRIPLE_SPREAD ),
        new Bullet( ox, oy, this.angle ),
        new Bullet( ox, oy, this.angle + TRIPLE_SPREAD ),
      ];
    }
    return [ new Bullet( ox, oy, this.angle ) ];
  }

  draw() {
    if ( this.dead ) return;
    // Parpadeo durante invencibilidad de reaparición
    if ( this.invincible > 0 && Math.floor( this.invincible * 8 ) % 2 === 0 ) return;

    ctx.save();
    ctx.translate( this.x, this.y );
    ctx.rotate( this.angle );
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';

    // Silueta clásica: triángulo con muesca trasera
    ctx.beginPath();
    ctx.moveTo( 20, 0 );   // nariz
    ctx.lineTo( -12, -9 );   // ala izquierda
    ctx.lineTo( -7, 0 );   // muesca trasera
    ctx.lineTo( -12, 9 );   // ala derecha
    ctx.closePath();
    ctx.stroke();

    // Llama del propulsor
    if ( this.thrusting && Math.random() > 0.35 ) {
      ctx.beginPath();
      ctx.moveTo( -8, -4 );
      ctx.lineTo( -8 - rand( 6, 14 ), 0 );
      ctx.lineTo( -8, 4 );
      ctx.strokeStyle = 'rgba(255, 130, 0, 0.85)';
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ── Partículas (explosión) ────────────────────────────────────────────────────
class Particle {
  constructor( x, y ) {
    this.x = x;
    this.y = y;
    const angle = rand( 0, Math.PI * 2 );
    const speed = rand( 30, 130 );
    this.vx = Math.cos( angle ) * speed;
    this.vy = Math.sin( angle ) * speed;
    this.life = rand( 0.4, 1.1 );
    this.ttl = this.life;
    this.dead = false;
  }

  update( dt ) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.ttl -= dt;
    if ( this.ttl <= 0 ) this.dead = true;
  }

  draw() {
    const alpha = this.ttl / this.life;
    ctx.strokeStyle = `rgba(255,255,255,${ alpha.toFixed( 2 ) })`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo( this.x, this.y );
    ctx.lineTo( this.x - this.vx * 0.05, this.y - this.vy * 0.05 );
    ctx.stroke();
  }
}

// ── Estado del juego ──────────────────────────────────────────────────────────
let ship, bullets, asteroids, particles, powerUps;
let boss, bossSpawned, bossBanner, levelBanner;
let bomb, bombsLeft, bombTimer, bombFlash;
let score, lives, level;
let state;      // 'playing' | 'dead' | 'gameover'
let deadTimer;
let powerUpSpawned;
let killsSinceSpawn;

function spawnAsteroids( count ) {
  const SAFE_DIST = 130;
  for ( let i = 0; i < count; i++ ) {
    let x, y;
    do {
      x = rand( 0, W );
      y = rand( 0, H );
    } while ( Math.hypot( x - W / 2, y - H / 2 ) < SAFE_DIST );
    asteroids.push( new Asteroid( x, y, 3 ) );
  }
}

function initGame() {
  ship = new Ship();
  bullets = [];
  asteroids = [];
  particles = [];
  powerUps = [];
  powerUpSpawned = false;
  killsSinceSpawn = 0;
  boss = null;
  bossSpawned = false;
  bossBanner = 0;
  levelBanner = 0;
  resetBombs();
  score = 0;
  lives = 3;
  level = 1;
  state = 'playing';
  spawnAsteroids( fibCount( 1 ) );
}

const LEVEL_BANNER_TIME = 3;

function resetBombs() {
  bomb = null;
  bombsLeft = BOMBS_PER_LEVEL;
  bombTimer = rand( 6, 12 );
  bombFlash = 0;
}

function nextLevel() {
  level++;
  bullets = [];
  particles = [];
  powerUps = [];
  powerUpSpawned = false;
  killsSinceSpawn = 0;
  ship.reset();
  boss = null;
  bossSpawned = false;
  levelBanner = LEVEL_BANNER_TIME;
  resetBombs();
  spawnAsteroids( fibCount( level ) );
}

function explode( x, y, count = 8 ) {
  for ( let i = 0; i < count; i++ ) particles.push( new Particle( x, y ) );
}

function detonateBomb() {
  explode( bomb.x, bomb.y, 40 );
  for ( const a of asteroids ) {
    score += POINTS[ a.size ];
    explode( a.x, a.y, a.size * 4 );
  }
  asteroids = [];
  if ( boss ) {
    // el jefe aguanta: pierde 30% de su vida máxima
    boss.hp -= Math.ceil( boss.maxHp * 0.3 );
    boss.hitFlash = 0.3;
    if ( boss.hp <= 0 ) {
      score += 500 * level;
      explode( boss.x, boss.y, 70 );
      boss = null;
    }
  }
  bomb = null;
  bombFlash = 0.5;
}

function killShip() {
  explode( ship.x, ship.y, 14 );
  ship.dead = true;
  lives--;
  if ( lives <= 0 ) {
    state = 'gameover';
  } else {
    state = 'dead';
    deadTimer = 2;
  }
}

// ── Update ────────────────────────────────────────────────────────────────────
function update( dt ) {
  if ( state === 'gameover' ) {
    if ( pressed( 'Space' ) ) initGame();
    particles.forEach( p => p.update( dt ) );
    particles = particles.filter( p => !p.dead );
    return;
  }

  if ( state === 'dead' ) {
    deadTimer -= dt;
    particles.forEach( p => p.update( dt ) );
    particles = particles.filter( p => !p.dead );
    asteroids.forEach( a => a.update( dt ) );
    if ( boss ) boss.update( dt );
    if ( deadTimer <= 0 ) { state = 'playing'; ship.reset(); }
    return;
  }

  // Disparar
  if ( pressed( 'Space' ) ) {
    bullets.push( ...ship.tryShoot() );
  }

  ship.update( dt );
  bullets.forEach( b => b.update( dt ) );
  asteroids.forEach( a => a.update( dt ) );
  if ( boss ) boss.update( dt );
  bossBanner = Math.max( 0, bossBanner - dt );
  levelBanner = Math.max( 0, levelBanner - dt );
  bombFlash = Math.max( 0, bombFlash - dt );
  if ( bomb ) {
    bomb.update( dt );
    if ( bomb.dead ) bomb = null;
  } else if ( bombsLeft > 0 ) {
    bombTimer -= dt;
    if ( bombTimer <= 0 ) {
      bomb = new Bomb();
      bombsLeft--;
      bombTimer = rand( 10, 18 );
    }
  }
  particles.forEach( p => p.update( dt ) );
  powerUps.forEach( p => p.update( dt ) );

  bullets = bullets.filter( b => !b.dead );
  particles = particles.filter( p => !p.dead );
  powerUps = powerUps.filter( p => !p.dead );

  for ( const p of powerUps ) {
    if ( !p.dead && dist( ship, p ) < ship.radius + p.radius ) {
      p.dead = true;
      if ( p.type === 'speed' ) ship.speedBoost = SPEED_DURATION;
      else ship.tripleShot = POWERUP_DURATION;
    }
  }

  // Bala vs asteroide
  const newAsteroids = [];
  for ( const b of bullets ) {
    for ( const a of asteroids ) {
      if ( !a.dead && !b.dead && dist( b, a ) < a.radius ) {
        b.dead = true;
        a.dead = true;
        score += POINTS[ a.size ];
        explode( a.x, a.y, a.size * 5 );
        newAsteroids.push( ...a.split() );
        if ( !powerUpSpawned ) {
          killsSinceSpawn++;
          const guaranteed = killsSinceSpawn >= 5;
          if ( guaranteed || Math.random() < POWERUP_DROP_CHANCE ) {
            powerUps.push( new PowerUp( a.x, a.y, Math.random() < 0.5 ? 'speed' : 'triple' ) );
            powerUpSpawned = true;
          }
        }
      }
    }
  }
  asteroids = asteroids.filter( a => !a.dead ).concat( newAsteroids );

  // Bala vs jefe
  if ( boss ) {
    for ( const b of bullets ) {
      if ( !b.dead && dist( b, boss ) < boss.radius ) {
        b.dead = true;
        boss.hp--;
        boss.hitFlash = 0.08;
        explode( b.x, b.y, 3 );
        if ( boss.hp <= 0 ) {
          score += 500 * level;
          explode( boss.x, boss.y, 70 );
          boss = null;
          break;
        }
      }
    }
  }

  // Bala vs bomba → destruye todos los pous activos
  if ( bomb ) {
    for ( const b of bullets ) {
      if ( !b.dead && dist( b, bomb ) < bomb.radius + 4 ) {
        b.dead = true;
        detonateBomb();
        break;
      }
    }
  }
  bullets = bullets.filter( b => !b.dead );

  // Nave vs asteroide
  if ( ship.invincible <= 0 ) {
    for ( const a of asteroids ) {
      if ( dist( ship, a ) < ship.radius + a.radius * 0.82 ) {
        killShip();
        break;
      }
    }
  }

  // Nave vs jefe
  if ( boss && ship.invincible <= 0 && dist( ship, boss ) < ship.radius + boss.radius * 0.82 )
    killShip();

  // Todos los pous muertos → aparece el jefe; al derrotarlo, siguiente nivel
  if ( asteroids.length === 0 ) {
    if ( !bossSpawned ) {
      boss = new Boss();
      bossSpawned = true;
      bossBanner = 2.5;
    } else if ( !boss ) {
      nextLevel();
    }
  }
}

// ── Draw ──────────────────────────────────────────────────────────────────────
function drawLifeIcon( x, y ) {
  ctx.save();
  ctx.translate( x, y );
  ctx.rotate( -Math.PI / 2 );
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo( 9, 0 );
  ctx.lineTo( -6, -5 );
  ctx.lineTo( -3, 0 );
  ctx.lineTo( -6, 5 );
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = '#fff';
  ctx.font = '15px monospace';

  ctx.textAlign = 'left';
  ctx.fillText( `SCORE  ${ score }`, 14, 26 );

  ctx.textAlign = 'center';
  ctx.fillText( `NIVEL ${ level }`, W / 2, 26 );

  for ( let i = 0; i < lives; i++ )
    drawLifeIcon( W - 16 - i * 22, 18 );

  if ( boss ) {
    const bw = 240, bx = W / 2 - bw / 2, by = 36;
    ctx.strokeStyle = '#f33';
    ctx.lineWidth = 1.5;
    ctx.strokeRect( bx, by, bw, 10 );
    ctx.fillStyle = '#f00';
    ctx.fillRect( bx + 1, by + 1, ( bw - 2 ) * boss.hp / boss.maxHp, 8 );
  }
  if ( levelBanner > 0 ) drawLevelBanner();
  if ( bossBanner > 0 ) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f33';
    ctx.font = 'bold 40px monospace';
    ctx.fillText( '¡JEFE!', W / 2, H / 2 - 90 );
    ctx.restore();
  }

  if ( ship.tripleShot > 0 ) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0ff';
    ctx.fillText( `3x  ${ ship.tripleShot.toFixed( 1 ) }s`, 14, 46 );
  }
  if ( ship.speedBoost > 0 ) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fd0';
    ctx.fillText( `>>  ${ ship.speedBoost.toFixed( 1 ) }s`, 14, ship.tripleShot > 0 ? 66 : 46 );
  }
}

// Cartel verde al pasar de nivel: aparece y se desvanece
function drawLevelBanner() {
  const t = levelBanner / LEVEL_BANNER_TIME;              // 1 → 0
  const alpha = Math.min( 1, ( 1 - t ) * 8, t * 3 );      // fade in rápido, fade out suave
  const bw = 440, bh = 78, bx = W / 2 - bw / 2, by = H / 2 - 150;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = '#0f6';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(0, 40, 15, 0.85)';
  ctx.strokeStyle = '#3f8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect( bx, by, bw, bh, 16 );
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7fb';
  ctx.font = 'bold 22px monospace';
  ctx.fillText( '¡Muy bien!', W / 2, by + 32 );
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px monospace';
  ctx.fillText( `Continúa el nivel ${ level }`, W / 2, by + 58 );
  ctx.restore();
}

function drawOverlay( title, sub ) {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 46px monospace';
  ctx.fillText( title, W / 2, H / 2 - 18 );
  ctx.font = '18px monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText( sub, W / 2, H / 2 + 22 );
}

function draw() {
  ctx.fillStyle = '#000';
  ctx.fillRect( 0, 0, W, H );

  particles.forEach( p => p.draw() );
  asteroids.forEach( a => a.draw() );
  if ( boss ) boss.draw();
  if ( bomb ) bomb.draw();
  powerUps.forEach( p => p.draw() );
  bullets.forEach( b => b.draw() );
  ship.draw();

  if ( bombFlash > 0 ) {
    ctx.fillStyle = `rgba(255,220,140,${ ( bombFlash / 0.5 * 0.7 ).toFixed( 2 ) })`;
    ctx.fillRect( 0, 0, W, H );
  }

  drawHUD();

  if ( state === 'gameover' )
    drawOverlay( 'GAME OVER', `PUNTAJE: ${ score }   —   ESPACIO PARA REINICIAR` );
}

// ── Loop principal ────────────────────────────────────────────────────────────
let lastTime = null;

function loop( ts ) {
  const dt = lastTime === null ? 0 : Math.min( ( ts - lastTime ) / 1000, 0.05 );
  lastTime = ts;
  update( dt );
  draw();
  requestAnimationFrame( loop );
}

initGame();
requestAnimationFrame( loop );
