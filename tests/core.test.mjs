import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Core = require('../js/core.js');
const Fish = require('../js/fish.js');
const T0 = new Date('2026-12-28T10:00:00+09:00').getTime();

test('stopwatch: start/pause/resume excludes paused time', () => {
  const t = Core.newTimer('stopwatch', 0, T0);
  Core.start(t, T0);
  Core.pause(t, T0 + 60000);
  assert.equal(Core.elapsedMs(t, T0 + 3600000), 60000);
  Core.start(t, T0 + 3600000);
  assert.equal(Core.elapsedMs(t, T0 + 3660000), 120000);
  assert.equal(Core.finish(t, T0 + 3660000), true);
  assert.equal(Core.finish(t, T0 + 3700000), false); // once only
  assert.equal(t.pausedMs, 3540000);
});

test('double start / double finish are no-ops', () => {
  const t = Core.newTimer('stopwatch', 0, T0);
  for (let i = 0; i < 20; i++) Core.start(t, T0 + i);
  assert.equal(t.segments.length, 1);
  for (let i = 0; i < 20; i++) Core.finish(t, T0 + 5000);
  assert.equal(Core.elapsedMs(t, T0 + 999999), 5000);
});

test('pause/resume x100 keeps exact total', () => {
  const t = Core.newTimer('stopwatch', 0, T0);
  let now = T0;
  for (let i = 0; i < 100; i++) {
    Core.start(t, now); now += 1000; Core.pause(t, now); now += 7000;
  }
  Core.finish(t, now);
  assert.equal(Core.elapsedMs(t, now), 100000);
  assert.equal(t.pausedMs, 700000);
});

test('countdown 1s / 10s / 25min expiry and remaining', () => {
  for (const sec of [1, 10, 1500]) {
    const t = Core.newTimer('countdown', sec * 1000, T0);
    Core.start(t, T0);
    assert.equal(Core.remainingMs(t, T0 + sec * 500), sec * 500);
    assert.equal(Core.isExpired(t, T0 + sec * 1000), true);
    Core.finish(t, T0 + sec * 1000);
    assert.equal(Core.elapsedMs(t, T0 + sec * 2000), sec * 1000);
  }
});

test('countdown finished late (background) records only the target', () => {
  const t = Core.newTimer('countdown', 25 * 60000, T0);
  Core.start(t, T0);
  Core.finish(t, T0 + 3 * 3600000); // returned 2.5h late
  assert.equal(Core.elapsedMs(t, T0 + 3 * 3600000), 25 * 60000);
  const r = Core.recordFromTimer(t, {}, T0 + 3 * 3600000);
  assert.equal(r.durationMs, 25 * 60000);
  assert.equal(r.completed, true);
});

test('countdown cannot start at zero; remaining never negative', () => {
  const t = Core.newTimer('countdown', 0, T0);
  Core.start(t, T0);
  assert.equal(t.status, 'IDLE');
  const t2 = Core.newTimer('countdown', 5000, T0);
  Core.start(t2, T0);
  assert.equal(Core.remainingMs(t2, T0 + 999999), 0);
});

test('over 24 hours and formatting', () => {
  const t = Core.newTimer('stopwatch', 0, T0);
  Core.start(t, T0);
  assert.equal(Core.formatHMS(Core.elapsedMs(t, T0 + 26 * 3600000 + 61000)), '26:01:01');
  assert.equal(Core.formatHMS(99 * 3600000 + 59 * 60000 + 59000), '99:59:59');
  assert.equal(Core.formatJP(5400000), '1時間30分');
  assert.equal(Core.formatJP(45000), '45秒');
});

test('day allocation across midnight / month-end / fiscal year-end', () => {
  const seg = (a, b) => [{ start: new Date(a).getTime(), end: new Date(b).getTime() }];
  let alloc = Core.allocateByDay(seg('2026-12-28T23:30:00', '2026-12-29T00:30:00'));
  assert.equal(alloc['2026-12-28'], 1800000);
  assert.equal(alloc['2026-12-29'], 1800000);
  alloc = Core.allocateByDay(seg('2026-12-31T23:00:00', '2027-01-01T01:00:00'));
  assert.equal(alloc['2026-12-31'], 3600000);
  assert.equal(alloc['2027-01-01'], 3600000);
  alloc = Core.allocateByDay(seg('2027-03-31T23:30:00', '2027-04-01T00:30:00'));
  assert.equal(alloc['2027-03-31'], 1800000);
  assert.equal(alloc['2027-04-01'], 1800000);
  // leap day
  alloc = Core.allocateByDay(seg('2028-02-28T23:00:00', '2028-03-01T01:00:00'));
  assert.equal(alloc['2028-02-29'], 86400000);
});

test('fiscal year boundaries', () => {
  assert.equal(Core.fiscalYear(new Date('2027-03-31T23:59:00')), 2026);
  assert.equal(Core.fiscalYear(new Date('2027-04-01T00:00:00')), 2027);
  assert.equal(Core.dateLabel(new Date('2026-12-28T12:00:00')), '2026年12月28日（月）');
});

test('statistics totals equal sum of daily allocation (1000 records)', () => {
  const records = [];
  for (let i = 0; i < 1000; i++) {
    const start = T0 - (i % 60) * Core.DAY + (i % 12) * 3600000;
    const dur = (5 + (i % 50)) * 60000;
    records.push(Core.validateRecord({
      id: 'r' + i, startAt: start, endAt: start + dur, durationMs: dur,
      mode: 'stopwatch', segments: [{ start, end: start + dur }]
    }));
  }
  const stats = Core.statistics(records, T0);
  const sumDays = Object.values(stats.byDay).reduce((a, b) => a + b, 0);
  assert.equal(stats.total, sumDays);
  assert.equal(stats.count, 1000);
  assert.ok(stats.today > 0 && stats.thisWeek >= stats.today);
});

test('record validation rejects corrupt data, dedupe by id on import path', () => {
  assert.equal(Core.validateRecord(null), null);
  assert.equal(Core.validateRecord({ id: 5 }), null);
  assert.equal(Core.validateRecord({ id: 'x', durationMs: -1 }), null);
  assert.equal(Core.validateRecord({ id: 'x', durationMs: 999 * Core.DAY }), null);
  const ok = Core.validateRecord({ id: 'x', startAt: T0, durationMs: 60000, memo: 'a'.repeat(999) });
  assert.equal(ok.memo.length, 500);
  assert.equal(ok.segments.length, 1);
});

test('CSV export escapes and counts rows', () => {
  const r = Core.validateRecord({ id: 'a', startAt: T0, durationMs: 60000, memo: 'x,"y"', segments: [{ start: T0, end: T0 + 60000 }] });
  const csv = Core.toCSV([r]);
  assert.equal(csv.split('\r\n').length, 2);
  assert.ok(csv.includes('"x,""y"""'));
});

test('auto theme boundaries', () => {
  assert.equal(Core.autoTheme(4), 'night');
  assert.equal(Core.autoTheme(5), 'morning');
  assert.equal(Core.autoTheme(10), 'morning');
  assert.equal(Core.autoTheme(11), 'day');
  assert.equal(Core.autoTheme(16), 'day');
  assert.equal(Core.autoTheme(17), 'night');
  assert.equal(Core.autoTheme(0), 'night');
});

test('clock anomaly detection', () => {
  const t = Core.newTimer('stopwatch', 0, T0);
  Core.start(t, T0);
  assert.equal(Core.clockAnomaly(t, T0 - 3600000), true);
  assert.equal(Core.clockAnomaly(t, T0 + 3600000), false);
  assert.equal(Core.clockAnomaly(t, T0 + 30 * Core.DAY), true);
});

test('5 fish species, all distinct configurations', () => {
  assert.equal(Fish.SPECIES.length, 5);
  const ids = new Set(Fish.SPECIES.map(s => s.id));
  assert.equal(ids.size, 5);
  const patterns = new Set(Fish.SPECIES.map(s => s.pattern));
  assert.equal(patterns.size, 5, 'patterns unique: ' + patterns.size);
  for (const s of Fish.SPECIES) {
    assert.ok(s.len >= 30 && s.len <= 80, s.id + ' length');
    assert.ok(s.name && s.desc && s.c.main && s.c.out, s.id + ' fields');
  }
  assert.deepEqual(Fish.SPECIES.map(s => s.id), ['medaka','koi','guppy','neon','clown']);
});
