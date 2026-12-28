/* MIZUTOKI audio — original chord-only music, generated with Web Audio.
   No melody, no drums, no arpeggio: slow 7th/9th/add9 voicings with smooth
   voice leading, soft electric-piano / felt-pad timbres, gentle reverb. */
(function (root) {
  'use strict';

  /* Chord progressions as MIDI note sets (root position voicings chosen for
     common tones). Each theme has two 8-chord cycles that alternate. */
  var PROGRESSIONS = {
    morning: { bpm: 62, cycles: [
      [[53,57,60,64],[50,53,57,62],[46,50,53,57],[48,52,55,59],[53,57,60,64],[55,59,62,65],[50,53,57,60],[48,52,55,62]],
      [[55,59,62,66],[52,55,59,64],[50,53,57,62],[53,57,60,65],[48,52,55,59],[46,50,53,60],[50,53,57,64],[53,57,60,64]]
    ]},
    day: { bpm: 60, cycles: [
      [[48,52,55,59],[45,48,52,57],[41,45,48,52],[43,47,50,55],[48,52,55,62],[50,53,57,60],[45,48,52,55],[43,47,50,59]],
      [[50,54,57,61],[47,50,54,59],[43,47,50,54],[45,48,52,57],[48,52,55,59],[41,45,48,55],[43,47,50,57],[48,52,55,62]]
    ]},
    night: { bpm: 54, cycles: [
      [[45,48,52,55],[41,45,48,52],[43,46,50,53],[40,43,47,50],[45,48,52,59],[38,41,45,48],[43,47,50,53],[45,48,52,55]],
      [[43,47,50,54],[40,43,47,52],[38,42,45,50],[41,45,48,53],[43,46,50,55],[36,40,43,47],[41,44,48,51],[43,47,50,54]]
    ]}
  };

  function Engine() {
    this.ctx = null; this.master = null; this.musicGain = null; this.sfxGain = null;
    this.playing = false; this.theme = 'day'; this.volume = .55;
    this.musicOn = true; this.sfxOn = true; this.endSoundOn = true;
    this.chordIndex = 0; this.cycle = 0; this.nextChordAt = 0; this.timer = null;
    this.activeVoices = [];
  }
  Engine.prototype.ensure = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    var ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = .01; comp.release.value = .3;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = .9;
    this.sfxGain = ctx.createGain(); this.sfxGain.gain.value = .8;
    /* generated impulse reverb */
    this.verb = ctx.createConvolver();
    var len = Math.floor(ctx.sampleRate * 2.8), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.verb.buffer = buf;
    var verbGain = ctx.createGain(); verbGain.gain.value = .34;
    this.musicGain.connect(this.master);
    this.musicGain.connect(this.verb); this.verb.connect(verbGain); verbGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this.sfxGain.connect(this.verb);
    return true;
  };
  Engine.prototype.setVolume = function (v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, .08);
  };
  function freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  /* One soft chord: layered sine/triangle partials, slow attack, long release. */
  Engine.prototype.playChord = function (notes, at, dur, level, theme) {
    var ctx = this.ctx, self = this;
    notes.forEach(function (midi, idx) {
      var f = freq(midi + 12);
      var gain = ctx.createGain(); gain.gain.value = 0;
      var filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
      filter.frequency.value = theme === 'night' ? 1150 : 1750; filter.Q.value = .4;
      var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) pan.pan.value = (idx / Math.max(1, notes.length - 1) - .5) * .55;
      var partials = theme === 'night'
        ? [[1, .62, 'sine'], [2, .16, 'sine'], [3, .045, 'triangle']]
        : [[1, .55, 'triangle'], [2, .22, 'sine'], [3, .07, 'sine'], [4.01, .025, 'sine']];
      var oscs = partials.map(function (p) {
        var o = ctx.createOscillator(); o.type = p[2]; o.frequency.value = f * p[0];
        o.detune.value = (idx - 1.5) * 2.2;
        var og = ctx.createGain(); og.gain.value = p[1];
        o.connect(og); og.connect(filter); return o;
      });
      filter.connect(gain);
      if (pan) { gain.connect(pan); pan.connect(self.musicGain); } else gain.connect(self.musicGain);
      var peak = level / notes.length * (idx === 0 ? 1.15 : 1);
      var attack = theme === 'night' ? 2.4 : 1.5;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + attack);
      gain.gain.setValueAtTime(peak, at + dur - 1.2);
      gain.gain.linearRampToValueAtTime(0, at + dur + 2.2);
      oscs.forEach(function (o) { o.start(at); o.stop(at + dur + 2.4); });
      self.activeVoices.push({ oscs: oscs, gain: gain });
      oscs[0].onended = function () {
        try { gain.disconnect(); } catch (e) {}
        var i = self.activeVoices.findIndex(function (v) { return v.gain === gain; });
        if (i >= 0) self.activeVoices.splice(i, 1);
      };
    });
  };

  Engine.prototype.schedule = function () {
    if (!this.playing || !this.ctx) return;
    var prog = PROGRESSIONS[this.theme] || PROGRESSIONS.day;
    var barSec = 60 / prog.bpm * 4, chordDur = barSec * 2;   // 2 bars per chord
    while (this.nextChordAt < this.ctx.currentTime + 2.5) {
      var cycle = prog.cycles[this.cycle % prog.cycles.length];
      var notes = cycle[this.chordIndex % cycle.length];
      this.playChord(notes, Math.max(this.nextChordAt, this.ctx.currentTime + .05), chordDur + 1.6, .5, this.theme);
      this.nextChordAt += chordDur;
      this.chordIndex++;
      if (this.chordIndex % cycle.length === 0) this.cycle++;
    }
  };
  Engine.prototype.startMusic = function (theme) {
    if (!this.musicOn) return;
    if (!this.ensure()) return;
    if (theme) this.theme = theme;
    if (this.playing) return;
    this.playing = true;
    this.nextChordAt = this.ctx.currentTime + .1;
    this.schedule();
    var self = this;
    this.timer = setInterval(function () { self.schedule(); }, 900);
  };
  Engine.prototype.stopMusic = function (fade) {
    if (!this.ctx) { this.playing = false; return; }
    this.playing = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    var now = this.ctx.currentTime, self = this;
    this.activeVoices.slice().forEach(function (v) {
      try {
        v.gain.gain.cancelScheduledValues(now);
        v.gain.gain.setTargetAtTime(0, now, fade ? .5 : .08);
        v.oscs.forEach(function (o) { o.stop(now + (fade ? 2.2 : .4)); });
      } catch (e) {}
    });
    this.activeVoices = [];
    if (self.musicGain) { /* keep graph; voices are stopped */ }
  };
  Engine.prototype.setTheme = function (theme) {
    var was = this.playing;
    this.theme = theme; this.chordIndex = 0; this.cycle = 0;
    if (was) { this.stopMusic(true); var self = this; setTimeout(function () { self.startMusic(theme); }, 350); }
  };

  /* --- sound effects --- */
  Engine.prototype.tone = function (f0, f1, dur, level, type) {
    if (!this.sfxOn || !this.ensure()) return;
    var ctx = this.ctx, at = ctx.currentTime;
    var o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + .012);
    g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    o.connect(g); g.connect(this.sfxGain);
    o.start(at); o.stop(at + dur + .05);
  };
  Engine.prototype.buttonDown = function () { this.tone(320, 190, .09, .10, 'triangle'); };
  Engine.prototype.buttonUp = function () { this.tone(420, 300, .07, .05, 'triangle'); };
  Engine.prototype.bubble = function () { this.tone(620 + Math.random() * 260, 1180, .16, .055, 'sine'); };
  Engine.prototype.fishTap = function () { this.tone(480, 760, .22, .06, 'sine'); this.bubble(); };
  Engine.prototype.chime = function (notes, level) {
    if (!this.ensure()) return;
    var self = this, save = this.sfxOn; this.sfxOn = true;
    /* reuse chord voice at low level through music bus */
    var prevGain = this.musicGain.gain.value;
    this.playChord(notes, this.ctx.currentTime + .03, 3.4, level || .34, this.theme);
    this.sfxOn = save; this.musicGain.gain.value = prevGain;
  };
  Engine.prototype.startChime = function () { if (this.sfxOn) this.chime([53, 57, 60, 64], .3); };
  Engine.prototype.endChime = function (repeat) {
    if (!this.endSoundOn) return;
    var self = this;
    this.chime([48, 52, 55, 59], .36);
    if (repeat) setTimeout(function () { self.chime([53, 57, 60, 64], .28); }, 2600);
  };

  root.MizutokiAudio = { Engine: Engine, PROGRESSIONS: PROGRESSIONS };
})(typeof self !== 'undefined' ? self : this);
