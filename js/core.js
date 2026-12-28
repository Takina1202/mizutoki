/* MIZUTOKI core — pure timer / calendar / statistics logic.
   No DOM. UMD so the same code runs in the browser and in Node tests. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.MizutokiCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DAY = 86400000;

  function pad(n, w) { n = String(Math.floor(Math.abs(n))); while (n.length < (w || 2)) n = '0' + n; return n; }

  /* Format milliseconds as HH:MM:SS (hours may exceed 99). */
  function formatHMS(ms) {
    if (!isFinite(ms) || ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }
  /* Human Japanese duration: 1時間23分 / 45分 / 30秒 */
  function formatJP(ms) {
    var s = Math.round(Math.max(0, ms) / 1000);
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
    if (h > 0) return h + '時間' + (m ? m + '分' : '');
    if (m > 0) return m + '分' + (sec && m < 10 ? sec + '秒' : '');
    return sec + '秒';
  }

  /* Japanese fiscal year: Apr 1 – Mar 31. */
  function fiscalYear(d) { return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; }
  var WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
  function dateLabel(d) {
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日（' + WEEKDAYS[d.getDay()] + '）';
  }
  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function startOfDay(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
  /* Monday-based week start. */
  function startOfWeek(ts) {
    var t = startOfDay(ts), dow = new Date(t).getDay();
    return t - ((dow + 6) % 7) * DAY;
  }

  /* ---- Timer state machine -------------------------------------------
     state: { status: IDLE|RUNNING|PAUSED|COMPLETED, mode: stopwatch|countdown,
              targetMs, segments: [{start,end|null}], pausedMs, pauseStartedAt,
              createdAt, completedAt }
     Elapsed is always derived from wall-clock timestamps, never incremented. */
  function newTimer(mode, targetMs, now) {
    return {
      status: 'IDLE', mode: mode || 'stopwatch', targetMs: targetMs || 0,
      segments: [], pausedMs: 0, pauseStartedAt: null,
      createdAt: now, completedAt: null, sessionId: null
    };
  }
  function elapsedMs(t, now) {
    var sum = 0;
    for (var i = 0; i < t.segments.length; i++) {
      var s = t.segments[i];
      sum += Math.max(0, (s.end == null ? now : s.end) - s.start);
    }
    if (t.mode === 'countdown' && t.targetMs > 0) sum = Math.min(sum, t.targetMs);
    return sum;
  }
  function remainingMs(t, now) {
    if (t.mode !== 'countdown') return 0;
    return Math.max(0, t.targetMs - elapsedMs(t, now));
  }
  function start(t, now) {
    if (t.status === 'RUNNING') return t;               // double-tap guard
    if (t.status === 'COMPLETED') return t;
    if (t.mode === 'countdown' && t.targetMs <= 0) return t;
    if (t.status === 'PAUSED' && t.pauseStartedAt != null) {
      t.pausedMs += Math.max(0, now - t.pauseStartedAt);
      t.pauseStartedAt = null;
    }
    t.segments.push({ start: now, end: null });
    t.status = 'RUNNING';
    return t;
  }
  function pause(t, now) {
    if (t.status !== 'RUNNING') return t;
    closeOpenSegment(t, now);
    t.pauseStartedAt = now;
    t.status = 'PAUSED';
    return t;
  }
  function closeOpenSegment(t, now) {
    var last = t.segments[t.segments.length - 1];
    if (last && last.end == null) last.end = Math.max(last.start, now);
  }
  /* Finish (manual stop or countdown expiry). For countdown expiry the final
     segment is trimmed so recorded time never exceeds the target, even if the
     app was backgrounded past the deadline. Returns true only once. */
  function finish(t, now) {
    if (t.status === 'COMPLETED' || t.status === 'IDLE') return false;
    if (t.status === 'PAUSED' && t.pauseStartedAt != null) {
      t.pausedMs += Math.max(0, now - t.pauseStartedAt);
      t.pauseStartedAt = null;
    }
    closeOpenSegment(t, now);
    if (t.mode === 'countdown' && t.targetMs > 0) {
      var over = elapsedRaw(t) - t.targetMs;
      if (over > 0) {
        var last = t.segments[t.segments.length - 1];
        if (last) last.end = Math.max(last.start, last.end - over);
      }
    }
    t.status = 'COMPLETED';
    t.completedAt = t.segments.length ? t.segments[t.segments.length - 1].end : now;
    return true;
  }
  function elapsedRaw(t) {
    var sum = 0;
    for (var i = 0; i < t.segments.length; i++) {
      var s = t.segments[i];
      if (s.end != null) sum += Math.max(0, s.end - s.start);
    }
    return sum;
  }
  function isExpired(t, now) {
    return t.status === 'RUNNING' && t.mode === 'countdown' && elapsedMs(t, now) >= t.targetMs;
  }
  /* Sanity check after restore: detect a device clock moved wildly. */
  function clockAnomaly(t, now) {
    if (!t || !t.segments || !t.segments.length) return false;
    var last = t.segments[t.segments.length - 1];
    if (last.start > now + 60000) return true;                 // clock set back
    if (t.status === 'RUNNING' && now - last.start > 7 * DAY) return true;
    return false;
  }

  /* Allocate segment milliseconds to local calendar days (pause excluded
     because pauses are simply gaps between segments). */
  function allocateByDay(segments) {
    var out = {};
    (segments || []).forEach(function (s) {
      if (s.end == null || s.end <= s.start) return;
      var cur = s.start;
      while (cur < s.end) {
        var next = startOfDay(cur) + DAY;
        // DST-safe: recompute next midnight from the date object
        var d = new Date(cur); d.setHours(24, 0, 0, 0); next = d.getTime();
        var chunk = Math.min(s.end, next) - cur;
        var k = dayKey(cur);
        out[k] = (out[k] || 0) + chunk;
        cur += chunk;
      }
    });
    return out;
  }

  function recordFromTimer(t, meta, now) {
    var segs = t.segments.filter(function (s) { return s.end != null && s.end > s.start; })
      .map(function (s) { return { start: s.start, end: s.end }; });
    return {
      id: (meta && meta.id) || ('s' + now.toString(36) + Math.random().toString(36).slice(2, 8)),
      version: 1,
      startAt: segs.length ? segs[0].start : now,
      endAt: segs.length ? segs[segs.length - 1].end : now,
      durationMs: segs.reduce(function (a, s) { return a + (s.end - s.start); }, 0),
      pausedMs: t.pausedMs || 0,
      mode: t.mode, targetMs: t.targetMs || 0,
      completed: t.mode === 'countdown' ? elapsedRaw(t) >= t.targetMs - 500 : true,
      fish: (meta && meta.fish) || 'kingyo',
      theme: (meta && meta.theme) || 'day',
      purpose: (meta && meta.purpose) || '',
      memo: (meta && meta.memo) || '',
      edited: false,
      segments: segs,
      tz: (meta && meta.tz) || ''
    };
  }

  function validateRecord(r) {
    if (!r || typeof r !== 'object') return null;
    if (typeof r.id !== 'string' || !r.id) return null;
    var segs = Array.isArray(r.segments) ? r.segments.filter(function (s) {
      return s && isFinite(s.start) && isFinite(s.end) && s.end > s.start && s.end - s.start < 40 * DAY;
    }) : [];
    var dur = isFinite(r.durationMs) && r.durationMs >= 0 ? r.durationMs
      : segs.reduce(function (a, s) { return a + s.end - s.start; }, 0);
    if (dur <= 0 || dur > 40 * DAY) return null;
    if (!segs.length && isFinite(r.startAt)) segs = [{ start: r.startAt, end: r.startAt + dur }];
    return {
      id: r.id, version: 1,
      startAt: isFinite(r.startAt) ? r.startAt : (segs[0] ? segs[0].start : 0),
      endAt: isFinite(r.endAt) ? r.endAt : (segs.length ? segs[segs.length - 1].end : 0),
      durationMs: dur, pausedMs: isFinite(r.pausedMs) ? r.pausedMs : 0,
      mode: r.mode === 'countdown' ? 'countdown' : 'stopwatch',
      targetMs: isFinite(r.targetMs) ? r.targetMs : 0,
      completed: !!r.completed,
      fish: typeof r.fish === 'string' ? r.fish : 'kingyo',
      theme: typeof r.theme === 'string' ? r.theme : 'day',
      purpose: typeof r.purpose === 'string' ? r.purpose.slice(0, 40) : '',
      memo: typeof r.memo === 'string' ? r.memo.slice(0, 500) : '',
      edited: !!r.edited, segments: segs,
      tz: typeof r.tz === 'string' ? r.tz : ''
    };
  }

  /* Aggregate statistics. Totals are built from per-day allocation so the
     sum of daily values always equals the grand total. */
  function statistics(records, now) {
    var byDay = {}, total = 0, longest = 0;
    records.forEach(function (r) {
      var alloc = allocateByDay(r.segments && r.segments.length ? r.segments
        : [{ start: r.startAt, end: r.startAt + r.durationMs }]);
      var recTotal = 0;
      Object.keys(alloc).forEach(function (k) { byDay[k] = (byDay[k] || 0) + alloc[k]; recTotal += alloc[k]; });
      total += recTotal;
      if (r.durationMs > longest) longest = r.durationMs;
    });
    function sumRange(from, to) {
      var s = 0;
      Object.keys(byDay).forEach(function (k) {
        var t = new Date(k + 'T12:00:00').getTime();
        if (t >= from && t < to) s += byDay[k];
      });
      return s;
    }
    var today = startOfDay(now), d = new Date(now);
    var monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    var nextMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    var yearStart = new Date(d.getFullYear(), 0, 1).getTime();
    var fy = fiscalYear(d);
    var fyStart = new Date(fy, 3, 1).getTime(), fyEnd = new Date(fy + 1, 3, 1).getTime();
    var weekday = [0, 0, 0, 0, 0, 0, 0], weekdayDays = [0, 0, 0, 0, 0, 0, 0];
    Object.keys(byDay).forEach(function (k) {
      var wd = new Date(k + 'T12:00:00').getDay();
      weekday[wd] += byDay[k]; weekdayDays[wd]++;
    });
    var hourBuckets = [0, 0, 0, 0]; // 深夜 / 朝 / 昼 / 夜
    records.forEach(function (r) {
      (r.segments || []).forEach(function (s) {
        var h = new Date(s.start).getHours();
        hourBuckets[h < 5 ? 0 : h < 11 ? 1 : h < 17 ? 2 : 3] += Math.max(0, s.end - s.start);
      });
    });
    return {
      byDay: byDay, total: total, count: records.length,
      average: records.length ? total / records.length : 0, longest: longest,
      today: byDay[dayKey(now)] || 0,
      yesterday: byDay[dayKey(today - DAY / 2)] || 0,
      thisWeek: sumRange(startOfWeek(now), startOfWeek(now) + 7 * DAY),
      thisMonth: sumRange(monthStart, nextMonth),
      thisYear: sumRange(yearStart, new Date(d.getFullYear() + 1, 0, 1).getTime()),
      thisFiscalYear: sumRange(fyStart, fyEnd),
      weekdayAvg: weekday.map(function (v, i) { return weekdayDays[i] ? v / weekdayDays[i] : 0; }),
      hourBuckets: hourBuckets
    };
  }

  function toCSV(records) {
    function esc(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var rows = [['id', 'start', 'end', 'duration_seconds', 'paused_seconds', 'mode', 'target_seconds', 'completed', 'fish', 'theme', 'purpose', 'memo', 'edited']];
    records.forEach(function (r) {
      rows.push([r.id, new Date(r.startAt).toISOString(), new Date(r.endAt).toISOString(),
        Math.round(r.durationMs / 1000), Math.round((r.pausedMs || 0) / 1000), r.mode,
        Math.round((r.targetMs || 0) / 1000), r.completed ? 1 : 0, r.fish, r.theme, r.purpose, r.memo, r.edited ? 1 : 0]);
    });
    return rows.map(function (r) { return r.map(esc).join(','); }).join('\r\n');
  }

  /* Theme by local hour: 05-10 morning, 11-16 day, else night. */
  function autoTheme(hour) { return hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : 'night'; }

  return {
    DAY: DAY, pad: pad, formatHMS: formatHMS, formatJP: formatJP,
    fiscalYear: fiscalYear, dateLabel: dateLabel, dayKey: dayKey,
    startOfDay: startOfDay, startOfWeek: startOfWeek, WEEKDAYS: WEEKDAYS,
    newTimer: newTimer, elapsedMs: elapsedMs, remainingMs: remainingMs,
    start: start, pause: pause, finish: finish, isExpired: isExpired,
    clockAnomaly: clockAnomaly, allocateByDay: allocateByDay,
    recordFromTimer: recordFromTimer, validateRecord: validateRecord,
    statistics: statistics, toCSV: toCSV, autoTheme: autoTheme
  };
});
