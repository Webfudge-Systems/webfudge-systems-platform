/*! Fudge Connect website chat widget v1. One script tag, no dependencies, Shadow DOM.
 *  <script src="https://connect.example.com/widget.js?v=1" data-key="wk_..." data-api="https://api.example.com" async></script>
 *  Visitor input and widget settings are only ever rendered with textContent / setAttribute (never innerHTML). */
(function () {
  'use strict';
  if (window.__fudgeConnectChat) return;
  var script = document.currentScript || (function () {
    var all = document.getElementsByTagName('script');
    for (var i = all.length - 1; i >= 0; i--) if (all[i].getAttribute('data-key')) return all[i];
    return null;
  })();
  if (!script) return;
  var KEY = script.getAttribute('data-key') || '';
  var API = (script.getAttribute('data-api') || 'https://api.webfudge.in').replace(/\/+$/, '') + '/api/connect-webchat/public';
  if (!/^wk_[0-9a-f]{32}$/.test(KEY)) return;
  window.__fudgeConnectChat = true;

  var STORE = 'wfc:' + KEY.slice(3, 15) + ':' + location.hostname;
  var UTM_STORE = 'wfc-utm:' + location.hostname;
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  var cfg = null, state = load(), es = null, pollTimer = null, open = false, unread = 0, seen = {}, lastId = state.lastId || 0, ui = {};

  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save() { state.lastId = lastId; try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ } }

  // First-touch attribution: UTM params + referrer survive page changes and later visits on this site.
  function attribution() {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(UTM_STORE)) || {}; } catch (e) { /* none */ }
    var q = new URLSearchParams(location.search), utm = saved.utm || {}, fresh = false;
    UTM_KEYS.forEach(function (k) { if (q.get(k)) { utm[k] = q.get(k).slice(0, 120); fresh = true; } });
    if (fresh || !saved.referrer) saved = { utm: utm, referrer: saved.referrer && !fresh ? saved.referrer : document.referrer || '' };
    try { localStorage.setItem(UTM_STORE, JSON.stringify(saved)); } catch (e) { /* ignore */ }
    return saved;
  }

  // text/plain keeps these "simple" CORS requests (no preflight); the server parses the JSON body.
  function api(method, path, body) {
    var opts = { method: method, credentials: 'omit' };
    if (body) { opts.body = JSON.stringify(body); opts.headers = { 'Content-Type': 'text/plain;charset=UTF-8' }; }
    return fetch(API + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error((j.error && j.error.message) || 'Request failed'); e.status = r.status; throw e; } return j.data; });
    });
  }

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') n.textContent = props[k];
      else if (k === 'class') n.className = props[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  var CSS = ':host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '.launcher{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;background:var(--c);color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}' +
    '.launcher:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible,a:focus-visible{outline:3px solid #2563eb;outline-offset:2px}' +
    '.launcher svg{width:26px;height:26px;fill:#fff}.badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#dc2626;color:#fff;font-size:12px;line-height:20px;text-align:center;font-weight:600}' +
    '.panel{position:fixed;right:20px;bottom:88px;z-index:2147483000;width:360px;max-width:calc(100vw - 24px);height:520px;max-height:calc(100vh - 108px);background:#fff;color:#111827;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden}' +
    '.hidden{display:none!important}header{background:var(--c);color:#fff;padding:12px 14px;display:flex;align-items:center;gap:10px}header img{width:32px;height:32px;border-radius:50%;object-fit:cover;background:#fff}' +
    'header h2{flex:1;margin:0;font-size:15px;font-weight:600}header button{background:transparent;border:0;color:#fff;font-size:22px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:6px}' +
    '.body{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f9fafb}' +
    '.msg{max-width:82%;padding:8px 11px;border-radius:12px;font-size:14px;line-height:1.4;white-space:pre-wrap;overflow-wrap:anywhere}.msg.in{align-self:flex-start;background:#fff;border:1px solid #e5e7eb}' +
    '.msg.out{align-self:flex-end;background:var(--c);color:#fff}.msg.fail{opacity:.7;cursor:pointer}.note{font-size:12px;color:#6b7280;text-align:center}' +
    'form{display:flex;flex-direction:column;gap:8px}label{font-size:13px;font-weight:600;display:flex;flex-direction:column;gap:3px}' +
    'input[type=text],input[type=tel],input[type=email],textarea{font-size:16px;padding:9px 10px;border:1px solid #d1d5db;border-radius:8px;width:100%;background:#fff;color:#111827}' +
    '.row{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:#4b5563;line-height:1.35}.row input{margin-top:2px}.hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;opacity:0}' +
    '.btn{background:var(--c);color:#fff;border:0;border-radius:8px;padding:10px 14px;font-size:15px;font-weight:600;cursor:pointer;text-align:center;text-decoration:none;display:block}.btn.alt{background:#16a34a}' +
    '.err{color:#b91c1c;font-size:13px}.compose{display:flex;flex-direction:row;align-items:flex-start;gap:8px;padding:10px;border-top:1px solid #e5e7eb;background:#fff}.compose textarea{resize:none;height:42px}.compose .btn{padding:0 14px}' +
    '.opts{align-self:flex-start;display:flex;flex-wrap:wrap;gap:6px;max-width:92%}.opts.list{flex-direction:column;align-items:stretch;min-width:60%}.opt{background:#fff;color:var(--c);border:1px solid var(--c);border-radius:16px;padding:7px 12px;font-size:14px;cursor:pointer;text-align:left}.opt:hover{background:var(--c);color:#fff}' +
    '@media(max-width:480px){.panel{inset:0;right:0;bottom:0;width:100%;max-width:100%;height:100%;max-height:100%;border-radius:0}.launcher{right:14px;bottom:14px}}' +
    '@media(prefers-reduced-motion:no-preference){.panel{animation:pop .15s ease-out}@keyframes pop{from{opacity:0;transform:translateY(8px)}}}';

  var ICON = 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z';

  function build() {
    var host = el('div', { id: 'wf-connect-chat' });
    var root = host.attachShadow({ mode: 'open' });
    var color = /^#[0-9a-fA-F]{6}$/.test(cfg.brandColor) ? cfg.brandColor : '#f97316';
    host.style.setProperty('--c', color);
    var style = el('style'); style.textContent = CSS;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', ICON); svg.appendChild(path);
    ui.badge = el('span', { class: 'badge hidden', 'aria-hidden': 'true' });
    ui.launcher = el('button', { class: 'launcher', type: 'button', 'aria-label': 'Open chat', 'aria-expanded': 'false', onclick: toggle }, [svg, ui.badge]);
    var logo = cfg.logoUrl && /^https:\/\//.test(cfg.logoUrl) ? el('img', { src: cfg.logoUrl, alt: '' }) : null;
    ui.close = el('button', { type: 'button', 'aria-label': 'Close chat', text: '×', onclick: toggle });
    ui.body = el('div', { class: 'body', role: 'log', 'aria-live': 'polite', 'aria-label': 'Chat messages' });
    ui.compose = el('form', { class: 'compose hidden', onsubmit: onSend });
    ui.input = el('textarea', { 'aria-label': 'Type your message', placeholder: 'Type a message', maxlength: '2000', rows: '1' });
    ui.input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(e); } });
    ui.compose.appendChild(ui.input);
    ui.compose.appendChild(el('button', { class: 'btn', type: 'submit', text: 'Send' }));
    ui.panel = el('div', { class: 'panel hidden', role: 'dialog', 'aria-label': cfg.title || 'Chat', onkeydown: function (e) { if (e.key === 'Escape') toggle(); } },
      [el('header', {}, [logo, el('h2', { text: cfg.title || 'Chat with us' }), ui.close]), ui.body, ui.compose]);
    root.appendChild(style); root.appendChild(ui.launcher); root.appendChild(ui.panel);
    (document.body || document.documentElement).appendChild(host);
    ui.root = root;
  }

  function bubble(m, cls) {
    var b = el('div', { class: 'msg ' + (cls || (m.direction === 'outbound' ? 'in' : 'out')), text: m.body || '' });
    ui.body.appendChild(b); ui.body.scrollTop = ui.body.scrollHeight; return b;
  }
  function waLink() {
    if (!cfg.whatsapp) return null;
    var t = cfg.whatsapp.text + (state.name ? ' (' + state.name + ')' : '');
    return 'https://wa.me/' + encodeURIComponent(cfg.whatsapp.number) + '?text=' + encodeURIComponent(t);
  }
  function waButton() {
    var href = waLink();
    return href ? el('a', { class: 'btn alt', href: href, target: '_blank', rel: 'noopener noreferrer', text: 'Continue on WhatsApp' }) : null;
  }

  function showForm() {
    ui.body.textContent = ''; ui.compose.classList.add('hidden');
    ui.body.appendChild(el('div', { class: 'msg in', text: cfg.online ? cfg.greeting : cfg.offlineMessage }));
    var wa = !cfg.online && waButton();
    if (wa) ui.body.appendChild(wa);
    var err = el('div', { class: 'err', role: 'alert' });
    var name = el('input', { type: 'text', name: 'name', required: 'required', maxlength: '80', autocomplete: 'name' });
    var phone = el('input', { type: 'tel', name: 'phone', required: 'required', maxlength: '24', autocomplete: 'tel', placeholder: '+91 98765 43210' });
    var email = el('input', { type: 'email', name: 'email', maxlength: '120', autocomplete: 'email' });
    var hp = el('input', { type: 'text', name: 'website', class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    var consent = el('input', { type: 'checkbox', required: 'required', id: 'wf-consent' });
    var priv = el('span', { text: cfg.privacyText + ' ' });
    if (cfg.privacyUrl && /^https:\/\//.test(cfg.privacyUrl)) priv.appendChild(el('a', { href: cfg.privacyUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Privacy notice' }));
    var submit = el('button', { class: 'btn', type: 'submit', text: cfg.online ? 'Start chat' : 'Leave a message' });
    var form = el('form', { novalidate: 'novalidate' }, [
      el('label', { text: 'Your name' }, [name]), el('label', { text: 'Phone number' }, [phone]), el('label', { text: 'Email (optional)' }, [email]), hp,
      el('div', { class: 'row' }, [consent, el('label', { for: 'wf-consent', style: 'font-weight:400' }, [priv])]), err, submit]);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); err.textContent = '';
      if (!name.value.trim() || !phone.value.trim()) { err.textContent = 'Please enter your name and phone number.'; return; }
      if (!consent.checked) { err.textContent = 'Please accept the privacy notice to continue.'; return; }
      submit.disabled = true;
      var a = attribution();
      api('POST', '/session', { key: KEY, name: name.value, phone: phone.value, email: email.value, website: hp.value, consent: true, utm: a.utm, pageUrl: location.href, referrer: a.referrer })
        .then(function (d) { state = { token: d.token, name: name.value.trim() }; lastId = 0; seen = {}; save(); showChat(true); })
        .catch(function (ex) { err.textContent = ex.message || 'Could not start the chat.'; submit.disabled = false; });
    });
    ui.body.appendChild(form);
    (name.focus && setTimeout(function () { name.focus(); }, 0));
  }

  function showChat(fresh) {
    ui.body.textContent = ''; ui.compose.classList.remove('hidden');
    bubble({ direction: 'outbound', body: cfg.online ? cfg.greeting : cfg.offlineMessage });
    if (!cfg.online) { var wa = waButton(); if (wa) ui.body.appendChild(wa); }
    api('GET', '/messages?token=' + encodeURIComponent(state.token) + '&after=0').then(function (rows) { rows.forEach(addMsg); connect(); }).catch(onAuthError);
    if (open) setTimeout(function () { ui.input.focus(); }, 0);
  }
  function onAuthError(e) { if (e && (e.status === 401 || e.status === 404)) { stop(); state = {}; save(); if (open) showForm(); } }

  // C13: quick replies. Only the newest bot message keeps its options; a click sends the title with the option id as a normal message.
  var optsEl = null;
  function clearOpts() { if (optsEl && optsEl.parentNode) optsEl.parentNode.removeChild(optsEl); optsEl = null; }
  function quick(m) {
    var it = m.interactive; if (!it || !it.options || !it.options.length) return;
    var g = el('div', { class: 'opts' + (it.kind === 'list' ? ' list' : ''), role: 'group', 'aria-label': 'Quick replies' });
    it.options.slice(0, 10).forEach(function (o) {
      if (!o || !o.id || !o.title) return;
      g.appendChild(el('button', { class: 'opt', type: 'button', text: String(o.title).slice(0, 40), onclick: function () { clearOpts(); sendText(String(o.title), String(o.id)); } }));
    });
    ui.body.appendChild(g); ui.body.scrollTop = ui.body.scrollHeight; optsEl = g;
  }
  function addMsg(m) {
    if (seen[m.id]) return; seen[m.id] = true; if (m.id > lastId) lastId = m.id; save();
    clearOpts();
    if (m.direction === 'inbound') { bubble(m); return; }
    bubble(m); quick(m);
    if (open) { state.readId = lastId; save(); } else { unread++; ui.badge.textContent = String(unread); ui.badge.classList.remove('hidden'); ui.launcher.setAttribute('aria-label', 'Open chat, ' + unread + ' unread'); }
  }

  function connect() {
    stop();
    if (!state.token) return;
    if (window.EventSource) {
      try {
        es = new EventSource(API + '/stream?token=' + encodeURIComponent(state.token) + '&after=' + lastId);
        es.addEventListener('message', function (ev) { try { addMsg(JSON.parse(ev.data)); } catch (e) { /* ignore */ } });
        es.onerror = function () { if (es && es.readyState === 2) { stop(); startPoll(); } };
      } catch (e) { startPoll(); }
    } else startPoll();
    // Safety net: poll slowly even while streaming, so a dropped connection never loses a reply.
    startPoll(es ? 20000 : 5000);
  }
  function startPoll(ms) {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (document.hidden || !state.token) return;
      api('GET', '/messages?token=' + encodeURIComponent(state.token) + '&after=' + lastId).then(function (rows) { rows.forEach(addMsg); }).catch(onAuthError);
    }, ms || 5000);
  }
  function stop() { if (es) { es.close(); es = null; } if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function onSend(e) {
    e.preventDefault();
    var text = ui.input.value.trim(); if (!text || !state.token) return;
    ui.input.value = '';
    sendText(text);
  }
  function sendText(text, payload) {
    if (!state.token) return;
    clearOpts();
    var node = bubble({ direction: 'inbound', body: text }), cid = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    (function attempt() {
      api('POST', '/messages', { token: state.token, body: text, clientId: cid, payload: payload })
        .then(function (m) { seen[m.id] = true; if (m.id > lastId) lastId = m.id; save(); node.classList.remove('fail'); })
        .catch(function (ex) {
          if (ex.status === 401 || ex.status === 404) return onAuthError(ex);
          node.classList.add('fail'); node.setAttribute('title', 'Not sent. Click to retry'); node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0');
          node.onclick = function () { node.onclick = null; node.classList.remove('fail'); attempt(); };
        });
    })();
  }

  function toggle() {
    open = !open;
    ui.panel.classList.toggle('hidden', !open);
    ui.launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      unread = 0; state.readId = lastId || state.readId || 0; save(); ui.badge.classList.add('hidden'); ui.launcher.setAttribute('aria-label', 'Close chat');
      if (!ui.ready) { ui.ready = true; if (state.token) showChat(); else showForm(); } else if (state.token) setTimeout(function () { ui.input.focus(); }, 0);
    } else { ui.launcher.setAttribute('aria-label', unread ? 'Open chat, ' + unread + ' unread' : 'Open chat'); ui.launcher.focus(); }
  }

  function init() {
    api('GET', '/config?key=' + encodeURIComponent(KEY)).then(function (c) {
      cfg = c; build();
      if (state.token) { // returning visitor: reconnect quietly so the unread badge works while the panel is closed
        api('GET', '/messages?token=' + encodeURIComponent(state.token) + '&after=' + lastId).then(function (rows) { rows.forEach(function (m) { if (m.direction === 'outbound' && m.id > (state.readId || 0)) unread++; });
          if (unread) { ui.badge.textContent = String(unread); ui.badge.classList.remove('hidden'); } connect(); }).catch(onAuthError);
      }
    }).catch(function () { /* chat unavailable on this site: stay invisible */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
