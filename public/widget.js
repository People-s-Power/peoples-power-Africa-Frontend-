/**
 * People Power Chat Widget Loader
 * Usage:
 *   <script>window.__PP_WIDGET_ORG__ = 'your-org-slug';</script>
 *   <script src="https://peoplespower.live/widget.js" async></script>
 *
 * Optional config (set before the script tag):
 *   window.__PP_WIDGET_BASE_URL__ = 'https://peoplespower.live'; // override host
 *   window.__PP_WIDGET_API_URL__ = 'https://...';                 // override API host
 * The ExpertHub names (__EH_WIDGET_ORG__ etc.) are accepted too.
 */
(function () {
  var orgSlug = window.__PP_WIDGET_ORG__ || window.__EH_WIDGET_ORG__;
  if (!orgSlug) return;

  var baseUrl = (window.__PP_WIDGET_BASE_URL__ || window.__EH_WIDGET_BASE_URL__ || 'https://peoplespower.live').replace(/\/$/, '');

  var DEFAULT_COLOR = '#0B6E4F';
  // The shared backend's stored default is ExpertHub amber; show People Power green instead.
  var LEGACY_DEFAULT_COLOR = '#FDC332';
  var isOpen = false;
  var primaryColor = DEFAULT_COLOR;
  var unreadCount = 0;
  var badge;

  // ─── Fetch config for brand color ──────────────────────────────────────────
  var apiBase = 'https://people-powapi-v5-5ifxz.ondigitalocean.app';
  // Allow override via window.__PP_WIDGET_API_URL__ (or __EH_WIDGET_API_URL__)
  if (window.__PP_WIDGET_API_URL__ || window.__EH_WIDGET_API_URL__) {
    apiBase = String(window.__PP_WIDGET_API_URL__ || window.__EH_WIDGET_API_URL__).replace(/\/$/, '');
  }

  function fetchColor() {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', apiBase + '/api/v5/chat-widget/' + encodeURIComponent(orgSlug) + '/config', true);
      xhr.onload = function () {
        if (xhr.status === 200) {
          try {
            var cfg = JSON.parse(xhr.responseText);
            if (cfg && cfg.enabled === false) {
              // Widget disabled — remove everything
              cleanup();
              return;
            }
            if (cfg && cfg.primaryColor) {
              primaryColor =
                String(cfg.primaryColor).toUpperCase() === LEGACY_DEFAULT_COLOR ? DEFAULT_COLOR : cfg.primaryColor;
              applyColor();
            }
          } catch (e) {
            console.error('People Power Chat Widget config error:', e);
          }
        }
      };
      xhr.send();
    } catch (e) {
      console.error('People Power Chat Widget init error:', e);
    }
  }

  // ─── DOM elements ──────────────────────────────────────────────────────────
  var container, iframe, bubble, closeBtn;

  function build() {
    // Outer container
    container = document.createElement('div');
    container.id = 'eh-chat-widget';
    setContainerStyle(false);

    // Iframe
    iframe = document.createElement('iframe');
    iframe.src = baseUrl + '/embed/' + encodeURIComponent(orgSlug);
    iframe.title = 'Chat with us';
    iframe.allow = 'microphone';
    Object.assign(iframe.style, {
      width: '100%',
      height: '100%',
      border: 'none',
      borderRadius: '20px',
      display: 'block',
    });
    container.appendChild(iframe);

    // Floating bubble
    bubble = document.createElement('button');
    bubble.id = 'eh-chat-bubble';
    setBubbleStyle();
    bubble.setAttribute('aria-label', 'Open chat');
    bubble.innerHTML = chatIcon();
    bubble.addEventListener('click', toggle);

    // Close button (inside widget frame)
    closeBtn = document.createElement('button');
    closeBtn.id = 'eh-chat-close';
    setCloseBtnStyle();
    closeBtn.setAttribute('aria-label', 'Close chat');
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', toggle);

    document.body.appendChild(container);
    document.body.appendChild(bubble);
    document.body.appendChild(closeBtn);

    // Badge element for unread count
    badge = document.createElement('span');
    badge.id = 'eh-chat-badge';
    Object.assign(badge.style, {
      position: 'absolute',
      top: '-4px',
      right: '-4px',
      minWidth: '18px',
      height: '18px',
      borderRadius: '9px',
      background: '#ef4444',
      color: '#fff',
      fontSize: '11px',
      fontWeight: '700',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '0 4px',
      lineHeight: '18px',
      fontFamily: 'sans-serif',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      zIndex: '2147483649',
    });
    // bubble is position:fixed so badge needs to be relative to it
    bubble.style.position = 'fixed';
    bubble.style.overflow = 'visible';
    bubble.appendChild(badge);

    // Listen for messages from the embedded iframe
    window.addEventListener('message', function (event) {
      if (!event.data || event.data.type !== 'EH_NEW_MESSAGE') return;
      if (!isOpen) {
        unreadCount += 1;
        badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
        badge.style.display = 'flex';
        // Auto-open the widget
        openWidget();
      }
    });

    applyColor();
  }

  function setContainerStyle(open) {
    Object.assign(container.style, {
      position: 'fixed',
      bottom: '90px',
      right: '24px',
      width: open ? '380px' : '0',
      height: open ? '600px' : '0',
      maxHeight: open ? 'calc(100vh - 120px)' : '0',
      maxWidth: open ? 'calc(100vw - 48px)' : '0',
      zIndex: '2147483640',
      overflow: 'hidden',
      borderRadius: '20px',
      boxShadow: open ? '0 24px 64px rgba(0,0,0,0.18)' : 'none',
      transition: 'width 0.25s ease, height 0.25s ease, opacity 0.2s ease, box-shadow 0.25s ease',
      opacity: open ? '1' : '0',
      pointerEvents: open ? 'auto' : 'none',
    });
  }

  function setBubbleStyle() {
    Object.assign(bubble.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      width: '58px',
      height: '58px',
      borderRadius: '50%',
      border: 'none',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: '2147483647',
      boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
      transition: 'transform 0.2s ease, box-shadow 0.2s ease',
      background: primaryColor,
    });
    bubble.addEventListener('mouseenter', function () {
      bubble.style.transform = 'scale(1.08)';
      bubble.style.boxShadow = '0 12px 32px rgba(0,0,0,0.25)';
    });
    bubble.addEventListener('mouseleave', function () {
      bubble.style.transform = 'scale(1)';
      bubble.style.boxShadow = '0 8px 24px rgba(0,0,0,0.2)';
    });
  }

  function setCloseBtnStyle() {
    Object.assign(closeBtn.style, {
      position: 'fixed',
      bottom: '86px',
      right: '18px',
      width: '28px',
      height: '28px',
      borderRadius: '50%',
      border: '2px solid #e5e7eb',
      background: '#fff',
      color: '#6b7280',
      cursor: 'pointer',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: '2147483648',
      fontSize: '18px',
      lineHeight: '1',
      padding: '0',
      boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
      fontFamily: 'sans-serif',
    });
  }

  function applyColor() {
    if (bubble) bubble.style.background = primaryColor;
  }

  function toggle() {
    if (isOpen) {
      closeWidget();
    } else {
      openWidget();
    }
  }

  function openWidget() {
    isOpen = true;
    setContainerStyle(true);
    bubble.innerHTML = closeIcon();
    bubble.appendChild(badge);
    closeBtn.style.display = 'flex';
    bubble.setAttribute('aria-label', 'Close chat');
    // Clear badge
    unreadCount = 0;
    badge.textContent = '';
    badge.style.display = 'none';
  }

  function closeWidget() {
    isOpen = false;
    setContainerStyle(false);
    bubble.innerHTML = chatIcon();
    bubble.appendChild(badge);
    closeBtn.style.display = 'none';
    bubble.setAttribute('aria-label', 'Open chat');
  }

  function cleanup() {
    if (container) container.remove();
    if (bubble) bubble.remove();
    if (closeBtn) closeBtn.remove();
  }

  function chatIcon() {
    var light = isLightHex(primaryColor);
    var stroke = light ? '#000000' : '#ffffff';
    return '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="' + stroke + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';
  }

  function closeIcon() {
    return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  }

  function isLightHex(hex) {
    try {
      var c = hex.replace('#', '');
      if (c.length === 3) c = c[0]+c[0]+c[1]+c[1]+c[2]+c[2];
      var r = parseInt(c.substring(0,2),16);
      var g = parseInt(c.substring(2,4),16);
      var b = parseInt(c.substring(4,6),16);
      return (r*299 + g*587 + b*114)/1000 > 150;
    } catch(e) { return true; }
  }

  // ─── Init ──────────────────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { fetchColor(); build(); });
  } else {
    fetchColor();
    build();
  }
})();
