(() => {
  const { url, key } = window.CFG, $ = s => document.querySelector(s), L = localStorage;
  const read = k => { try { return JSON.parse(L.getItem(k)); } catch { return null; } };
  const say = t => { const m = $('#msg'); if (m) m.textContent = t; };
  class Auth extends Error {}
  let ses = read('app.ses'), refreshing = null;
  const keep = j => { ses = { a: j.access_token, r: j.refresh_token, id: j.user.id, exp: Date.now() + (j.expires_in - 60) * 1e3 }; L.setItem('app.ses', JSON.stringify(ses)); };

  async function token(kind, body) {
    const r = await fetch(`${url}/auth/v1/token?grant_type=${kind}`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status == 400 || r.status == 401 || r.status == 403) throw new Auth();
    if (!r.ok) throw new Error('auth ' + r.status);
    keep(await r.json());
  }
  const refresh = () => refreshing ??= token('refresh_token', { refresh_token: ses.r }).finally(() => refreshing = null);
  async function api(path, o = {}, again = true) {
    if (Date.now() > ses.exp) await refresh();
    const r = await fetch(`${url}/rest/v1/${path}`, { cache: 'no-store', ...o, headers: { apikey: key, Authorization: 'Bearer ' + ses.a, 'Content-Type': 'application/json', ...o.headers } });
    if (r.status == 401 && again) { await refresh(); return api(path, o, false); }
    if (!r.ok) throw new Error('api ' + r.status);
    return r.status == 204 || o.method == 'POST' ? null : r.json();
  }
  const upsert = (t, row) => api(t, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: ses.id, ...row }) });

  // La misma interfaz que usa el panel dentro de Claude, sobre Supabase.
  let cb, er, last, writes = 0, busy = false;
  const fail = e => { last = null; er?.(e); if (e instanceof Auth) { L.removeItem('app.ses'); location.reload(); } };
  async function poll() {
    if (busy || !cb || document.visibilityState == 'hidden') return;
    busy = true;
    const w = writes;
    try {
      const rows = await api('marks?select=day,data&order=day'), s = JSON.stringify(rows);
      if (w == writes && s != last) { last = s; cb({ docs: rows.map(x => ({ id: x.day, data: () => x.data })), metadata: { fromCache: false } }); }
    } catch (e) { fail(e); } finally { busy = false; }
  }
  const db = {
    doc: p => ({ async set(v) { writes++; try { await upsert('marks', { day: p.split('/').pop(), data: v }); } catch (e) { fail(e); throw e; } finally { writes++; } } }),
    collection: () => ({ onSnapshot(f, g) { cb = f; er = g; poll(); setInterval(poll, 20000); addEventListener('focus', poll); addEventListener('online', poll); document.addEventListener('visibilitychange', poll); return () => { cb = null; }; } })
  };

  function out() {
    const n = Object.keys(read('p27.dirty') || {}).length;
    if (!confirm(n ? 'Hay cambios sin subir y se perderán. ¿Cerrar sesión?' : '¿Cerrar sesión en este dispositivo?')) return;
    if (ses) fetch(`${url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + ses.a }, keepalive: true }).catch(() => 0);
    Object.keys(L).filter(k => /^(p27|app)\./.test(k)).forEach(k => L.removeItem(k));
    location.reload();
  }
  function open(html) {
    window.claude = { use: async n => n == 'db' ? db : n == 'user' ? { id: async () => ses.id } : null };
    window.appOut = out;
    window.appNew = () => { sessionStorage.setItem('app.up', '1'); location.reload(); };
    const head = [...document.head.querySelectorAll('meta[name],link')].map(e => e.outerHTML).join('') +
      '<style>body{padding-top:env(safe-area-inset-top)}@media(max-width:820px){#bg{height:100lvh}}.appf{display:flex;gap:10px;justify-content:center;padding:0 14px 20px}@media(max-width:820px){.appf{padding-bottom:110px}main{padding-bottom:24px!important}}.appf button{font-size:14px}</style>';
    const foot = '<script>{const f=document.createElement("div");f.className="appf bar";f.innerHTML="<button>Cambiar archivo del panel</button><button>Cerrar sesión</button>";f.children[0].onclick=()=>appNew();f.children[1].onclick=()=>appOut();document.querySelector(".col")?.append(f)}<\/script>';
    html = html.replace(/<meta name="viewport"[^>]*>/, '').replace(/<head>(<meta charset="utf-8">)?/, m => m + head);
    const i = html.lastIndexOf('</body>');
    document.open(); document.write(i < 0 ? html + foot : html.slice(0, i) + foot + html.slice(i)); document.close();
  }

  const show = (id, t) => { $('#login').hidden = id != 'login'; $('#up').hidden = id != 'up'; $('#sub').textContent = t; };
  async function start() {
    if (!url || !key) return show('', 'Falta terminar la configuración.');
    if (!ses) return show('login', 'Entra para ver tu panel.');
    if (sessionStorage.getItem('app.up')) { sessionStorage.removeItem('app.up'); return show('up', 'Elige el archivo nuevo del panel.'); }
    const old = read('app.panel');
    const fresh = async () => {
      const [m] = await api('panel?select=updated_at');
      if (!m) return null;
      if (old?.u == m.updated_at) return old;
      const [p] = await api('panel?select=html,updated_at'), v = { u: p.updated_at, h: p.html };
      try { L.setItem('app.panel', JSON.stringify(v)); } catch { L.removeItem('app.panel'); }
      return v;
    };
    if (old) { open(old.h); fresh().then(v => { if (v && v.u != old.u && read('app.panel')?.u == v.u) location.reload(); }).catch(e => { if (e instanceof Auth) fail(e); }); return; }
    try { const v = await fresh(); v ? open(v.h) : show('up', 'Ya estás dentro. Elige el archivo del panel.'); }
    catch (e) { if (e instanceof Auth) { L.removeItem('app.ses'); ses = null; show('login', 'Vuelve a entrar.'); } else { show('', 'No se pudo cargar el panel.'); say('Comprueba tu conexión y vuelve a abrir la app.'); } }
  }
  const form = (id, f) => $(id).onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; say(''); try { await f(); } catch (x) { say(x instanceof Auth ? 'Email o contraseña incorrectos.' : x.msg || 'No ha funcionado. Comprueba tu conexión e inténtalo otra vez.'); } finally { b.disabled = false; } };
  form('#login', async () => { await token('password', { email: $('#em').value.trim(), password: $('#pw').value }); await start(); });
  form('#up', async () => {
    const h = await $('#file').files[0].text();
    if (!/^\s*<!DOCTYPE html>/i.test(h) || !h.includes('id="data"')) throw { msg: 'Ese archivo no es el panel.' };
    await upsert('panel', { html: h, updated_at: new Date().toISOString() });
    L.removeItem('app.panel'); await start();
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => 0);
  // Se espera a que la página termine de cargar: antes, document.open() no la reemplaza y se mezclan los estilos.
  addEventListener('load', () => setTimeout(start));
})();
