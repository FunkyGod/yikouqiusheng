/*
 * TapTap 开发者平台 H5 激励视频接入（仅注入 dist/taptap-platform/ 包，不入主版本/其它平台包）。
 * 官方接入依据：
 *  - taptap-cli development integrate ads --check --app-id 1216336 --dev-id 588792
 *    （status=active，selected_space_id=1065042，screen_orientation=1）
 *  - taptap-cli development template ad-manager
 *  - 官方文档 /dev/tutorial/open-capabilities/ad/rewarded-video-ad/
 * 规则：玩家主动点击、观看完整（onClose.result.isEnded === true）才发奖；
 *      取消/失败/无 SDK 静默降级，不自动弹广告、不阻断游玩。
 */
(function () {
  'use strict';

  // ── generated from live TapTap ad configuration (app 1216336 / space 1065042 / portrait) ──
  const AD_CONFIG = Object.freeze({
    appId: '1216336',
    spaceId: '1065042',
    orientation: 1,
  });

  function createAdManager(createRewardedVideoAd) {
    if (typeof createRewardedVideoAd !== 'function') {
      throw new Error('createRewardedVideoAd from the current runtime SDK is required');
    }
    const rewarded = createRewardedVideoAd({ adUnitId: AD_CONFIG.spaceId });
    let closeHandlerInstalled = false;
    let pending = null;
    let showing = false;

    function settle(result) {
      const current = pending;
      pending = null;
      if (current) current.resolve(Boolean(result && result.isEnded));
    }

    function installCloseHandler() {
      if (closeHandlerInstalled || typeof rewarded.onClose !== 'function') return;
      closeHandlerInstalled = true;
      rewarded.onClose((result) => settle(result));
      if (typeof rewarded.onError === 'function') {
        rewarded.onError((error) => {
          const current = pending;
          pending = null;
          if (current) current.reject(error);
        });
      }
    }

    return {
      config: AD_CONFIG,
      async showRewarded() {
        if (showing) throw new Error('rewarded ad is already showing');
        showing = true;
        try {
          await rewarded.load();
          installCloseHandler();
          return await new Promise((resolve, reject) => {
            pending = { resolve, reject };
            Promise.resolve()
              .then(() => rewarded.show())
              .catch((error) => {
                if (pending && pending.reject === reject) pending = null;
                reject(error);
              });
          });
        } finally {
          showing = false;
        }
      },
    };
  }
  // ── end generated template ──

  const KEY_AWARDED_DATE = 'onebite.tap.reward.date.v1';
  const KEY_SHIELD = 'onebite.reward.shield.v1';
  const SAFE_NO_SDK = '暂无可看视频，正常游玩不受影响';

  function todayKey() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function readStore(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function removeStore(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      /* ignore */
    }
  }

  function getSdk() {
    const sdk = window.tap;
    if (sdk && typeof sdk.createRewardedVideoAd === 'function') return sdk;
    return null;
  }

  function createToast() {
    let el = document.getElementById('ad-toast');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'ad-toast';
    el.className = 'ad-toast hidden';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    return el;
  }

  let toastTimer = 0;
  function toast(text, duration) {
    const el = createToast();
    el.textContent = text;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.add('hidden'), duration || 2200);
  }

  function isAwardedToday() {
    return readStore(KEY_AWARDED_DATE) === todayKey();
  }

  function hasPendingShield() {
    return !!readStore(KEY_SHIELD);
  }

  function updateButton(btn) {
    if (!btn) return;
    btn.classList.remove('hidden');
    if (isAwardedToday()) {
      btn.disabled = true;
      btn.classList.add('claimed');
      btn.textContent = hasPendingShield() ? '护胃盾已就绪 · 本局开局生效' : '今日已领护胃盾 · 明天再来';
      return;
    }
    btn.disabled = false;
    btn.classList.remove('claimed');
    btn.textContent = '看视频领护胃盾（每日1次）';
  }

  function init() {
    const btn = document.getElementById('btn-ad-reward');
    const sdk = getSdk();
    let manager = null;
    let busy = false;

    if (!btn) return;
    if (!sdk) {
      // 无 TapTap SDK：保持入口隐藏，主玩法完全不受影响
      btn.classList.add('hidden');
      console.info('[TapTapAds] 未检测到 tap.createRewardedVideoAd，已降级为不展示广告入口');
      window.__tapAds = {
        available: false,
        config: AD_CONFIG,
        async showRewarded() {
          return false;
        },
      };
      return;
    }

    try {
      manager = createAdManager(sdk.createRewardedVideoAd.bind(sdk));
    } catch (e) {
      btn.classList.add('hidden');
      console.warn('[TapTapAds] 初始化失败，已降级:', e && e.message);
      window.__tapAds = { available: false, config: AD_CONFIG };
      return;
    }

    updateButton(btn);
    window.__tapAds = {
      available: true,
      config: manager.config,
      isAwardedToday,
      hasPendingShield,
    };

    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (busy || btn.disabled || isAwardedToday()) return;
      busy = true;
      btn.disabled = true;
      btn.textContent = '视频加载中…';
      try {
        const ended = await manager.showRewarded();
        if (ended) {
          writeStore(KEY_AWARDED_DATE, todayKey());
          writeStore(KEY_SHIELD, todayKey());
          updateButton(btn);
          toast('观看完成，护胃盾已到账！开局自动生效');
        } else {
          btn.disabled = false;
          btn.textContent = '看视频领护胃盾（每日1次）';
          toast('需要看完整段视频才能领取护胃盾');
        }
      } catch (err) {
        const code = Number((err && (err.errCode !== undefined ? err.errCode : err.errno)) || 0);
        console.warn('[TapTapAds] 激励视频失败，已平稳降级:', code || (err && err.errMsg) || err);
        btn.disabled = false;
        btn.textContent = '看视频领护胃盾（每日1次）';
        toast(code === 1004 ? '暂时没有可看的视频，稍后再试' : SAFE_NO_SDK);
      } finally {
        busy = false;
      }
    });

    // 奖励被消耗后（开局后回到主页），按钮文案自动刷新
    window.addEventListener('focus', () => updateButton(btn));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) updateButton(btn);
    });
    void removeStore;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
