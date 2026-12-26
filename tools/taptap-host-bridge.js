/*
 * TapTap Play host bridge for 《一口求生》
 * - classic script loaded before the game scripts
 * - talks to the host only via postMessage (__h from host, __g to host)
 * - provides a localStorage shim backed by the host feedStore when inside the feed
 * - maps host safe area to CSS variables --tap-t / --tap-b / --tap-r / --tap-l
 * - sends ready + state heartbeat so the host does not reload the game
 */
(function () {
  'use strict';
  var IN_FEED = window.parent !== window;
  var host = { inFeed: IN_FEED, mode: 'human', running: !IN_FEED, muted: false, safe: { top: 0, bottom: 0, right: 0, left: 0 }, ready: false };
  window.__TAP_PLAY__ = host;

  function send(type, payload) {
    if (!IN_FEED) return;
    try {
      var msg = { __g: 1, type: type };
      if (payload) {
        for (var k in payload) { if (Object.prototype.hasOwnProperty.call(payload, k)) msg[k] = payload[k]; }
      }
      parent.postMessage(msg, '*');
    } catch (e) {}
  }

  var feedStore = {};
  if (IN_FEED) { try { feedStore = (JSON.parse(window.name || '{}').feedStore) || {}; } catch (e) { feedStore = {}; } }
  if (IN_FEED) {
    var shim = {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(feedStore, key) ? feedStore[key] : null; },
      setItem: function (key, val) { feedStore[key] = String(val); send('store', { data: feedStore }); },
      removeItem: function (key) { delete feedStore[key]; send('store', { data: feedStore }); },
      clear: function () { feedStore = {}; send('store', { data: feedStore }); },
      key: function (i) { var keys = Object.keys(feedStore); return i >= 0 && i < keys.length ? keys[i] : null; }
    };
    try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return shim; } }); }
    catch (e) { try { window.localStorage = shim; } catch (e2) {} }
  }

  function applySafe(s) {
    s = s || {};
    host.safe = { top: Number(s.top) || 0, bottom: Number(s.bottom) || 0, right: Number(s.right) || 0, left: Number(s.left) || 0 };
    var st = document.documentElement.style;
    st.setProperty('--tap-t', host.safe.top + 'px');
    st.setProperty('--tap-b', host.safe.bottom + 'px');
    st.setProperty('--tap-r', host.safe.right + 'px');
    st.setProperty('--tap-l', host.safe.left + 'px');
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }

  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || m.__h !== 1 || (IN_FEED && e.source !== window.parent)) return;
    switch (m.type) {
      case 'init': if (m.safe) applySafe(m.safe); host.mode = m.mode || 'human'; host.muted = !!m.muted; break;
      case 'run': host.running = !!m.on; break;
      case 'mode': host.mode = m.mode || 'human'; break;
      case 'safe': applySafe(m.safe || {}); break;
      case 'mute': host.muted = !!m.muted; break;
      case 'unlock': break;
      case 'restart': break;
    }
  });

  function markReady() {
    if (host.ready) return;
    host.ready = true;
    send('ready', { state: 'start' });
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(markReady, 0);
  else window.addEventListener('DOMContentLoaded', markReady);

  setInterval(function () { if (!IN_FEED || !host.ready || !host.running) return; send('state', { state: 'playing' }); }, 1000);
})();
