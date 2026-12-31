/*
 * Fireworks – lightweight canvas fireworks for the greeting pages.
 * Same look and options as the previous version. Differences:
 *  - sound players are reused instead of creating a new one per explosion
 *  - if the browser blocks sound, it waits for the next tap (no console errors)
 *  - runs at most 60 times per second, also on 90/120 Hz screens
 */
(function () {
  'use strict';

  var FRAME = 1000 / 60;
  var PLAYERS_PER_SOUND = 4;
  var GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];

  function randomFloat(min, max) { return Math.random() * (max - min) + min; }
  function randomInt(min, max) { return Math.floor(min + Math.random() * (max + 1 - min)); }

  // Last positions of a moving dot, newest first
  function makeTrail(length, x, y) {
    var trail = [];
    while (length--) trail.push([x, y]);
    return trail;
  }
  function pushTrail(trail, x, y) {
    var point = trail.pop();
    point[0] = x;
    point[1] = y;
    trail.unshift(point);
  }
  function drawTrail(ctx, trail, x, y, color) {
    var last = trail[trail.length - 1];
    ctx.beginPath();
    ctx.moveTo(last[0], last[1]);
    ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function Fireworks(options) {
    this.o = options;
    this.hue = options.hue || 120;
    this.delay = options.startDelay || 30;
    this.tick = 0;
    this.running = false;
    this.rockets = [];
    this.particles = [];
    this.players = {};
    this.soundBlocked = false;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    options.target.appendChild(this.canvas);
    this.frame = this.frame.bind(this);
    this.unblockSound = this.unblockSound.bind(this);
    window.addEventListener('resize', this.resize.bind(this));
  }

  Fireworks.prototype = {
    start: function () {
      if (this.running || !this.ctx) return;
      this.running = true;
      this.lastTime = 0;
      this.budget = 0;
      requestAnimationFrame(this.frame);
    },

    stop: function () {
      this.running = false;
      this.rockets = [];
      this.particles = [];
      if (this.ctx) this.ctx.clearRect(0, 0, this.width, this.height);
    },

    // Changing a canvas size is expensive, so only do it when the size really changed
    resize: function () {
      var width = this.o.target.clientWidth, height = this.o.target.clientHeight;
      if (width === this.width && height === this.height) return;
      this.width = this.canvas.width = width;
      this.height = this.canvas.height = height;
    },

    frame: function (now) {
      if (!this.running) return;
      requestAnimationFrame(this.frame);
      this.budget += this.lastTime ? now - this.lastTime : FRAME;
      this.lastTime = now;
      if (this.budget < FRAME - 1) return;
      this.budget = Math.min(this.budget - FRAME, FRAME / 2);
      this.render();
    },

    render: function () {
      var ctx = this.ctx, i;
      this.hue += 0.5;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalCompositeOperation = 'lighter';

      for (i = this.rockets.length; i--;) {
        if (this.moveRocket(this.rockets[i])) {
          this.explode(this.rockets[i]);
          this.rockets.splice(i, 1);
        }
      }
      for (i = this.particles.length; i--;) {
        if (this.moveParticle(this.particles[i])) this.particles.splice(i, 1);
      }
      if (this.tick > 2 * this.delay) {
        this.launch();
        this.delay = randomInt(this.o.minDelay, this.o.maxDelay);
        this.tick = 0;
      }
      if (this.hue > 345) this.hue = 0;
      this.tick++;
    },

    launch: function () {
      var x = 0.5 * this.width, y = this.height;
      var toX = randomInt(50, this.width - 50), toY = randomInt(50, 0.5 * this.height);
      var angle = Math.atan2(toY - y, toX - x);
      this.rockets.push({
        x: x, y: y, startX: x, startY: y, toX: toX, toY: toY,
        cos: Math.cos(angle), sin: Math.sin(angle),
        distance: Math.sqrt((toX - x) * (toX - x) + (toY - y) * (toY - y)),
        speed: this.o.speed, hue: this.hue,
        color: 'hsl(' + this.hue + ', 100%, ' + randomInt(50, 70) + '%)',
        trail: makeTrail(this.o.trace, x, y)
      });
    },

    // Returns true when the rocket has reached its target
    moveRocket: function (r) {
      drawTrail(this.ctx, r.trail, r.x, r.y, r.color);
      pushTrail(r.trail, r.x, r.y);
      r.speed *= this.o.acceleration;
      var x = r.x + r.cos * r.speed, y = r.y + r.sin * r.speed;
      var dx = x - r.startX, dy = y - r.startY;
      if (Math.sqrt(dx * dx + dy * dy) >= r.distance) return true;
      r.x = x;
      r.y = y;
      return false;
    },

    explode: function (r) {
      this.playSound();
      for (var i = this.o.particles; i--;) {
        var angle = randomFloat(0, 2 * Math.PI);
        this.particles.push({
          x: r.toX, y: r.toY, cos: Math.cos(angle), sin: Math.sin(angle),
          speed: randomInt(1, 10), alpha: 1, decay: randomFloat(0.015, 0.03),
          color: 'hsla(' + randomInt(r.hue - 20, r.hue + 20) + ', 100%, ' + randomInt(50, 80) + '%, ',
          trail: makeTrail(this.o.explosion, r.toX, r.toY)
        });
      }
    },

    // Returns true when the particle has faded out
    moveParticle: function (p) {
      drawTrail(this.ctx, p.trail, p.x, p.y, p.color + p.alpha + ')');
      pushTrail(p.trail, p.x, p.y);
      p.speed *= this.o.friction;
      p.x += p.cos * p.speed;
      p.y += p.sin * p.speed + this.o.gravity;
      p.alpha -= p.decay;
      return p.alpha <= p.decay;
    },

    playSound: function () {
      var sound = this.o.sound;
      if (!sound || !sound.enable || !sound.list.length || this.soundBlocked) return;
      var url = sound.list[randomInt(0, sound.list.length - 1)];
      var pool = this.players[url] || (this.players[url] = []);
      var player = null;
      for (var i = 0; i < pool.length && !player; i++) {
        if (pool[i].paused || pool[i].ended) player = pool.splice(i, 1)[0];
      }
      if (!player) player = pool.length < PLAYERS_PER_SOUND ? new Audio(url) : pool.shift();
      pool.push(player);
      if (player.currentTime) player.currentTime = 0;
      player.volume = randomFloat(sound.min / 10, sound.max / 10);
      var started = player.play(), self = this;
      if (started && started.catch) {
        started.catch(function (error) {
          if (error && error.name === 'NotAllowedError') self.blockSound();
        });
      }
    },

    // The browser does not allow sound yet: wait for the visitor's next tap or key press
    blockSound: function () {
      if (this.soundBlocked) return;
      this.soundBlocked = true;
      for (var i = 0; i < GESTURES.length; i++) document.addEventListener(GESTURES[i], this.unblockSound, true);
    },
    unblockSound: function () {
      this.soundBlocked = false;
      for (var i = 0; i < GESTURES.length; i++) document.removeEventListener(GESTURES[i], this.unblockSound, true);
    }
  };

  window.Fireworks = Fireworks;
})();
