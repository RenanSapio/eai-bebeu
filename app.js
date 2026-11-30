// Controle de Água · app (GitHub Pages + Supabase)
{
const CFG = window.AGUA_CONFIG || {};
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('pt-BR');
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const CUPS = [{ ml: 200, n: 'Copo' }, { ml: 300, n: 'Caneca' }, { ml: 500, n: 'Garrafa' }];
const DEF = { goal: 2000, wake: 8, sleep: 22, remind: 60, plan: [{ h: 10, ml: 500 }, { h: 13, ml: 1000 }, { h: 16, ml: 1500 }, { h: 19, ml: 2000 }] };
const hhmm = h => { const H = Math.floor(h), M = Math.round((h - H) * 60); return H + 'h' + (M ? pad(M) : ''); };
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let sb = null, user = null;
let cfg = JSON.parse(JSON.stringify(DEF));
let regs = []; // {id, ml, t}
let undoFn = null, toastTimer = null, modoCriar = false, recuperando = false;

const configurado = CFG.SUPABASE_URL && !/COLE_AQUI/.test(CFG.SUPABASE_URL) && CFG.SUPABASE_ANON_KEY && !/COLE_AQUI/.test(CFG.SUPABASE_ANON_KEY);

// ---------- cálculo do ritmo ----------
const sum = l => l.reduce((a, e) => a + e.ml, 0);
const doDia = d => regs.filter(r => key(new Date(r.t)) === key(d));
function points() {
  const p = [{ h: cfg.wake, ml: 0 }]; let mx = 0;
  cfg.plan.filter(x => x.h > cfg.wake && x.h < cfg.sleep).sort((a, b) => a.h - b.h)
    .forEach(x => { const ml = Math.min(cfg.goal, Math.max(mx, x.ml)); mx = ml; p.push({ h: x.h, ml }); });
  p.push({ h: cfg.sleep, ml: cfg.goal }); return p;
}
function expected(h) { const p = points(); if (h <= p[0].h) return 0; for (let i = 1; i < p.length; i++) { if (h <= p[i].h) { const a = p[i - 1], b = p[i]; return a.ml + (b.ml - a.ml) * (h - a.h) / (b.h - a.h); } } return cfg.goal; }
function pace() { const now = new Date(), h = now.getHours() + now.getMinutes() / 60, tot = sum(doDia(now)), exp = Math.round(expected(h) / 10) * 10; return { h, tot, exp, diff: tot - exp, awake: h >= cfg.wake && h < cfg.sleep }; }

// ---------- tela ----------
$('cups').innerHTML = CUPS.map((c, i) => `<button class="cup" type="button" data-i="${i}"><b>+${c.ml}</b><span>${c.n} · ml</span></button>`).join('');
$('marcas').innerHTML = [1, 2, 3].map(i => { const y = 312 - i * (312 - 60) / 4; return `<line x1="128" x2="146" y1="${y}" y2="${y}"/>`; }).join('');

function render() {
  const now = new Date(), g = cfg.goal;
  $('hoje').textContent = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const list = doDia(now).sort((a, b) => a.t - b.t), tot = sum(list);
  $('tot').textContent = fmt(tot);
  $('pct').textContent = Math.round(tot / g * 100) + '% da meta de ' + fmt(g) + ' ml';
  $('falta').textContent = tot >= g ? 'Meta batida hoje. Muito bem!' : 'Faltam ' + fmt(g - tot) + ' ml.';
  const lvl = Math.min(1, tot / g); $('agua').style.transform = `translateY(${312 - (312 - 60) * lvl - 8}px)`;
  $('lista').innerHTML = list.length ? list.slice().reverse().map(e => { const d = new Date(e.t);
    return `<li><span class="t">${pad(d.getHours())}:${pad(d.getMinutes())}</span><span class="m">${fmt(e.ml)} ml</span><button type="button" data-del="${e.id}" aria-label="Remover ${fmt(e.ml)} ml">Remover</button></li>`; }).join('')
    : '<li class="empty">Nenhum registro ainda. Toque em um copo para começar.</li>';
  const days = []; for (let i = 6; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); days.push({ d, v: sum(doDia(d)), today: i === 0 }); }
  const max = Math.max(g, ...days.map(x => x.v));
  $('semana').innerHTML = days.map(x => `<div class="day${x.today ? ' today' : ''}"><span class="v">${x.v ? (x.v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' L' : '–'}</span><div class="bar${x.v >= g ? ' hit' : ''}" style="height:${Math.max(2, x.v / max * 120)}px"></div><span class="n">${x.today ? 'hoje' : DIAS[x.d.getDay()]}</span></div>`).join('');
  const com = days.filter(x => x.v > 0);
  $('mediaTxt').textContent = com.length ? 'Média dos dias com registro: ' + fmt(com.reduce((a, x) => a + x.v, 0) / com.length) + ' ml · azul-escuro = meta batida' : 'Azul-escuro = meta batida';
  let s = 0; const d = new Date(now); if (tot < g) d.setDate(d.getDate() - 1);
  while (sum(doDia(d)) >= g && s < 7) { s++; d.setDate(d.getDate() - 1); }
  $('streak').textContent = s ? `Sequência: ${s}${s >= 7 ? '+' : ''} dia${s > 1 ? 's' : ''} seguido${s > 1 ? 's' : ''} batendo a meta` : '';
  if (document.activeElement !== $('meta')) $('meta').value = g;
  renderRitmo();
}
function renderRitmo() {
  const P = pace(), g = cfg.goal, r = $('ritmo');
  let pts = points().slice(1); if (pts.length > 1 && pts[pts.length - 2].ml >= g) pts = pts.slice(0, -1);
  let st = '', tx = '', cls = '';
  const prox = pts.find(x => x.h > P.h && x.ml > P.tot);
  if (P.tot >= g) { st = 'Meta do dia batida'; tx = 'Objetivo de hoje cumprido.'; cls = 'ok'; }
  else if (P.h < cfg.wake) { st = 'Seu dia ainda não começou'; tx = `O plano começa às ${hhmm(cfg.wake)}. Primeiro marco: ${fmt(pts[0].ml)} ml até as ${hhmm(pts[0].h)}.`; }
  else if (!P.awake) { st = 'Fim do horário do plano'; tx = `Ficaram faltando ${fmt(g - P.tot)} ml hoje.`; cls = 'atras'; }
  else {
    if (P.diff >= 0) { st = P.diff >= 50 ? `No ritmo · ${fmt(P.diff)} ml à frente` : 'No ritmo'; cls = 'ok'; }
    else { st = `Atrasado · faltam ${fmt(-P.diff)} ml para o ritmo de agora`; cls = 'atras'; }
    if (prox) { const falta = prox.ml - P.tot, horas = Math.max(prox.h - P.h, 0.25), copos = Math.ceil(falta / 200);
      tx = `Próximo marco: <b>${fmt(prox.ml)} ml até as ${hhmm(prox.h)}</b>. Beba mais <b>${fmt(falta)} ml</b> (cerca de ${copos} copo${copos > 1 ? 's' : ''} de 200 ml), uns ${fmt(Math.round(falta / horas / 10) * 10)} ml por hora.`; }
  }
  r.className = 'ritmo ' + cls; r.innerHTML = `<span class="st">${st}</span>${tx}`;
  const atras = P.awake && P.tot < g && P.diff <= -150;
  $('alerta').hidden = !atras;
  if (atras) $('alertaTxt').textContent = ` Você está ${fmt(-P.diff)} ml atrás do ritmo das ${pad(new Date().getHours())}:${pad(new Date().getMinutes())}.`;
  $('marcos').innerHTML = pts.map(x => { const feito = P.tot >= x.ml, passou = P.h >= x.h, agora = prox === x;
    const s = feito ? 'Batido' : passou ? `Não batido · faltou ${fmt(x.ml - P.tot)} ml` : agora ? `Agora · faltam ${fmt(x.ml - P.tot)} ml` : `Faltam ${fmt(x.ml - P.tot)} ml`;
    return `<div class="marco${feito ? ' feito' : passou ? ' perdido' : agora ? ' agora' : ''}"><div class="h">até ${hhmm(x.h)}</div><div class="q">${fmt(x.ml)} ml</div><div class="s">${s}</div></div>`; }).join('');
  $('planoNota').textContent = `Plano das ${hhmm(cfg.wake)} às ${hhmm(cfg.sleep)}. Entre um marco e outro o ritmo sobe aos poucos. O lembrete chega quando você fica 150 ml ou mais atrás do ritmo, no máximo a cada ${cfg.remind >= 60 ? (cfg.remind / 60).toLocaleString('pt-BR') + 'h' : cfg.remind + ' min'}.`;
}
function toast(txt, undo) { undoFn = undo || null; $('desfazer').style.display = undo ? '' : 'none'; $('toastTxt').textContent = txt; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 4000); }
const status = t => { $('status').textContent = t; };
const isAndroid = /Android/i.test(navigator.userAgent);
const podeInstalar = !standalone && (isIOS || isAndroid);
let promptInstalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalar = e; });
function mostrarInstalar() { $('instalarAviso').hidden = !podeInstalar; }
function abrirConvite(direto) {
  $('passo1').hidden = !!direto; $('passo2').hidden = !direto;
  $('passosIOS').hidden = !isIOS; $('passosAndroid').hidden = isIOS;
  $('passosNota').hidden = !isIOS;
  $('convite').hidden = false;
}
const fecharConvite = () => { $('convite').hidden = true; };
function talvezConvidar() {
  if (!podeInstalar) return;
  let ate = 0; try { ate = Number(localStorage.getItem('agua-convite-ate')) || 0; } catch (_) {}
  if (Date.now() > ate) setTimeout(() => abrirConvite(false), 600);
}
$('conviteSim').addEventListener('click', async () => {
  if (promptInstalar) { promptInstalar.prompt(); try { await promptInstalar.userChoice; } catch (_) {} promptInstalar = null; fecharConvite(); return; }
  abrirConvite(true);
});
$('conviteNao').addEventListener('click', () => { try { localStorage.setItem('agua-convite-ate', String(Date.now() + 3 * 864e5)); } catch (_) {} fecharConvite(); });
$('conviteFechar').addEventListener('click', fecharConvite);
$('conviteOk').addEventListener('click', fecharConvite);
$('convite').addEventListener('click', e => { if (e.target === $('convite')) fecharConvite(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('convite').hidden) fecharConvite(); });
$('instalarVer').addEventListener('click', () => abrirConvite(true));
$('comoInstalar').hidden = !podeInstalar;
$('comoInstalar').addEventListener('click', () => abrirConvite(true));
talvezConvidar();

// ---------- dados ----------
async function carregar() {
  const desde = new Date(); desde.setDate(desde.getDate() - 8); desde.setHours(0, 0, 0, 0);
  const [p, r] = await Promise.all([
    sb.from('perfil').select('*').maybeSingle(),
    sb.from('registros').select('id,ml,t').gte('t', desde.toISOString()).order('t')
  ]);
  if (p.error || r.error) { status('Não consegui carregar: ' + (p.error || r.error).message); return; }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  if (!p.data) { const ins = await sb.from('perfil').insert({ tz }).select().single(); if (!ins.error) aplicaPerfil(ins.data); }
  else { aplicaPerfil(p.data); if (p.data.tz !== tz) sb.from('perfil').update({ tz }).eq('user_id', user.id).then(() => {}); }
  regs = r.data.map(x => ({ id: x.id, ml: x.ml, t: new Date(x.t).getTime() }));
  status('Sincronizado · aparece em qualquer aparelho em que você entrar.');
  render(); pronto(); guardarCache();
}
let abriuEm = Date.now();
function pronto(imediato) {
  $('app').classList.remove('carregando');
  const sp = $('abrindo'); if (sp.hidden) return;
  if (imediato) { sp.hidden = true; return; }
  const espera = Math.max(0, 700 - (Date.now() - abriuEm)); // a gota aparece pelo menos 0,7 s, para não piscar
  setTimeout(() => { sp.classList.add('cheia'); setTimeout(() => { sp.classList.add('sai'); setTimeout(() => { sp.hidden = true; sp.classList.remove('cheia', 'sai'); }, 300); }, 380); }, espera);
}
const cacheKey = () => 'agua-cache-' + (user ? user.id : '');
function guardarCache() { try { localStorage.setItem(cacheKey(), JSON.stringify({ dia: key(new Date()), cfg, regs: regs.filter(r => typeof r.id === 'number') })); } catch (_) {} }
function lerCache() { try { const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null'); if (c && c.dia === key(new Date()) && c.cfg && Array.isArray(c.regs)) { cfg = c.cfg; regs = c.regs; return true; } } catch (_) {} return false; }
function aplicaPerfil(p) { cfg = { goal: p.goal, wake: p.wake, sleep: p.sleep, remind: p.remind, plan: Array.isArray(p.plan) ? p.plan : DEF.plan }; }
async function salvarPerfil(campos) { guardarCache(); const { error } = await sb.from('perfil').update({ ...campos, updated_at: new Date().toISOString() }).eq('user_id', user.id); if (error) toast('Não consegui salvar: ' + error.message); }

async function add(ml, t) {
  ml = Math.round(Number(ml)); if (!(ml >= 10 && ml <= 3000)) return;
  const tmp = { id: 'tmp' + Math.random(), ml, t: t || Date.now() }; regs.push(tmp); render();
  const { data, error } = await sb.from('registros').insert({ ml, t: new Date(tmp.t).toISOString() }).select('id').single();
  if (error) { regs = regs.filter(x => x !== tmp); render(); toast('Não consegui salvar: ' + error.message); return null; }
  tmp.id = data.id; guardarCache(); return tmp;
}
async function remover(id) {
  const r = regs.find(x => String(x.id) === String(id)); if (!r) return;
  regs = regs.filter(x => x !== r); render();
  const { error } = await sb.from('registros').delete().eq('id', r.id);
  if (error) { regs.push(r); render(); toast('Não consegui remover: ' + error.message); return; }
  guardarCache(); toast(fmt(r.ml) + ' ml removido', () => add(r.ml, r.t));
}

// ---------- eventos ----------
$('cups').addEventListener('click', async e => { const b = e.target.closest('[data-i]'); if (!b) return; const ml = CUPS[b.dataset.i].ml; const r = await add(ml); if (r) toast('+' + fmt(ml) + ' ml registrado', () => remover(r.id)); });
$('fOutro').addEventListener('submit', async e => { e.preventDefault(); const ml = $('outro').value; $('outro').value = ''; const r = await add(ml); if (r) toast('+' + fmt(r.ml) + ' ml registrado', () => remover(r.id)); });
$('alertaBtn').addEventListener('click', async () => { const r = await add(200); if (r) toast('+200 ml registrado', () => remover(r.id)); });
$('lista').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) remover(b.dataset.del); });
$('desfazer').addEventListener('click', () => { if (!undoFn) return; const f = undoFn; undoFn = null; $('toast').classList.remove('on'); f(); });
$('salvarMeta').addEventListener('click', () => { const v = Math.round(Number($('meta').value)); if (v >= 500 && v <= 6000) { cfg.goal = v; render(); salvarPerfil({ goal: v }); toast('Meta: ' + fmt(v) + ' ml por dia'); } else toast('Use uma meta entre 500 e 6.000 ml'); });

function draftRows(plan) { $('edMarcos').innerHTML = plan.map((x, i) => `<div class="ed" data-row="${i}"><label>Até</label><input type="number" inputmode="numeric" min="5" max="23" value="${Number(x.h)}" data-k="h" aria-label="Hora do marco ${i + 1}"><label>h, total de</label><input type="number" inputmode="numeric" min="50" step="50" value="${Number(x.ml)}" data-k="ml" aria-label="Mililitros do marco ${i + 1}"><label>ml</label><button type="button" class="ghost" data-rm="${i}">Remover</button></div>`).join(''); }
const readRows = () => [...$('edMarcos').querySelectorAll('[data-row]')].map(r => ({ h: Math.round(Number(r.querySelector('[data-k=h]').value)), ml: Math.round(Number(r.querySelector('[data-k=ml]').value)) }));
$('editar').addEventListener('toggle', () => { if ($('editar').open) { $('acorda').value = cfg.wake; $('dorme').value = cfg.sleep; $('lembrete').value = String(cfg.remind); draftRows(cfg.plan); } });
$('addMarco').addEventListener('click', () => { const rows = readRows(); const last = rows[rows.length - 1] || { h: cfg.wake, ml: 0 }; rows.push({ h: Math.min(last.h + 2, cfg.sleep - 1), ml: Math.min(cfg.goal, last.ml + 500) }); draftRows(rows); });
$('edMarcos').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; const rows = readRows(); rows.splice(Number(b.dataset.rm), 1); draftRows(rows); });
$('salvarPlano').addEventListener('click', () => {
  const w = Math.round(Number($('acorda').value)), sl = Math.round(Number($('dorme').value));
  if (!(w >= 4 && w <= 14 && sl >= 15 && sl <= 24 && sl > w)) return toast('Confira os horários: começo entre 4h e 14h, fim entre 15h e 24h.');
  const rows = readRows().sort((a, b) => a.h - b.h);
  for (let i = 0; i < rows.length; i++) { const x = rows[i];
    if (!(x.h > w && x.h < sl)) return toast(`O marco das ${x.h}h precisa ficar entre ${w}h e ${sl}h.`);
    if (!(x.ml > 0 && x.ml <= cfg.goal)) return toast(`O marco das ${x.h}h precisa ter até ${fmt(cfg.goal)} ml (a meta diária).`);
    if (i && x.h === rows[i - 1].h) return toast('Há dois marcos no mesmo horário.');
    if (i && x.ml < rows[i - 1].ml) return toast('Cada marco precisa ter um total maior ou igual ao anterior.'); }
  cfg.wake = w; cfg.sleep = sl; cfg.plan = rows; cfg.remind = Number($('lembrete').value) || 60;
  render(); salvarPerfil({ wake: w, sleep: sl, plan: rows, remind: cfg.remind }); $('editar').open = false; toast('Plano salvo');
});

// ---------- notificações ----------
const b64ToBytes = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function estadoPush() {
  const txt = $('pushTxt'), btn = $('pushBtn'), teste = $('testeBtn');
  btn.hidden = true; teste.hidden = true;
  if (isIOS && !standalone) { txt.textContent = 'No iPhone, os lembretes só funcionam com o app instalado na Tela de Início (veja o aviso no topo).'; return; }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { txt.textContent = 'Este navegador não aceita notificações. No iPhone, use o app pela Tela de Início (iOS 16.4 ou mais novo).'; return; }
  if (Notification.permission === 'denied') { txt.textContent = 'As notificações estão bloqueadas. Libere em Ajustes → Notificações → Água, e abra o app de novo.'; return; }
  const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') { await guardarSub(sub); txt.textContent = 'Lembretes ativos neste aparelho. O aviso "Ei, venha beber!" chega mesmo com o app fechado.'; teste.hidden = false; }
  else { txt.textContent = 'Ative para receber "Ei, venha beber!" quando ficar atrás do ritmo, mesmo com o app fechado.'; btn.hidden = false; }
}
async function guardarSub(sub) { const j = sub.toJSON(); await sb.from('push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_id: user.id }); }
$('pushBtn').addEventListener('click', async () => {
  try {
    const perm = await Notification.requestPermission(); if (perm !== 'granted') return estadoPush();
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CFG.VAPID_PUBLIC_KEY) });
    await guardarSub(sub); toast('Lembretes ativados'); estadoPush();
  } catch (e) { $('pushTxt').textContent = 'Não consegui ativar: ' + (e && e.message || e); }
});
$('testeBtn').addEventListener('click', async () => {
  $('testeBtn').disabled = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(CFG.SUPABASE_URL + '/functions/v1/lembrete', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token, apikey: CFG.SUPABASE_ANON_KEY }, body: JSON.stringify({ teste: true }) });
    const j = await r.json().catch(() => ({}));
    toast(r.ok ? (j.enviados ? 'Teste enviado: a notificação deve chegar em instantes' : 'Nenhum aparelho com lembretes ativos') : 'Falhou: ' + (j.erro || r.status));
  } catch (e) { toast('Falhou: ' + (e && e.message || e)); }
  $('testeBtn').disabled = false;
});

// ---------- login ----------
$('trocar').addEventListener('click', () => { modoCriar = !modoCriar; $('entrar').textContent = modoCriar ? 'Criar conta' : 'Entrar'; $('trocar').textContent = modoCriar ? 'Já tenho conta: entrar' : 'Primeira vez? Criar conta'; $('senha').autocomplete = modoCriar ? 'new-password' : 'current-password'; $('loginErro').textContent = ''; });
$('fLogin').addEventListener('submit', async e => {
  e.preventDefault(); $('loginErro').textContent = ''; $('entrar').disabled = true;
  const email = $('email').value.trim(), password = $('senha').value;
  const res = modoCriar ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } }) : await sb.auth.signInWithPassword({ email, password });
  $('entrar').disabled = false;
  if (res.error) { $('loginErro').textContent = /Invalid login/i.test(res.error.message) ? 'E-mail ou senha incorretos.' : /confirm/i.test(res.error.message) ? 'Confirme seu e-mail pelo link que enviamos e tente de novo.' : res.error.message; return; }
  if (modoCriar && !res.data.session) { $('loginErro').textContent = 'Conta criada! Abra o e-mail de confirmação, toque no link e depois entre aqui.'; $('trocar').click(); }
});
$('sair').addEventListener('click', async () => { await sb.auth.signOut(); });
$('esqueci').addEventListener('click', async () => {
  const email = $('email').value.trim();
  if (!email) { $('loginErro').textContent = 'Digite seu e-mail acima e toque de novo em "Esqueci minha senha".'; $('email').focus(); return; }
  $('esqueci').disabled = true;
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
  $('esqueci').disabled = false;
  $('loginErro').textContent = error ? 'Não consegui enviar: ' + error.message : 'Enviamos um e-mail com o link para criar uma nova senha. Confira também o spam.';
});
$('fNova').addEventListener('submit', async e => {
  e.preventDefault(); $('salvarSenha').disabled = true;
  const { error } = await sb.auth.updateUser({ password: $('novaSenha').value });
  $('salvarSenha').disabled = false;
  if (error) { $('novaErro').textContent = 'Não consegui salvar: ' + error.message; return; }
  recuperando = false; $('fNova').hidden = true; $('fLogin').hidden = false; mostrar(true); toast('Senha alterada');
});

function mostrar(logado) { if (recuperando) logado = false; $('login').hidden = logado; $('app').hidden = !logado; if (logado) mostrarInstalar(); }

// ---------- início ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (!configurado || !window.supabase) {
  mostrar(false); $('abrindo').hidden = true; $('fLogin').hidden = true;
  $('loginSub').textContent = !configurado ? 'Falta configurar: preencha a Project URL e a chave anon no arquivo config.js.' : 'Não consegui carregar a biblioteca do Supabase. Confira a internet e abra de novo.';
} else {
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { recuperando = true; $('login').hidden = false; $('app').hidden = true; $('fLogin').hidden = true; $('fNova').hidden = false; $('loginSub').textContent = 'Criar nova senha'; }
    const novo = session && session.user;
    if (novo && (!user || user.id !== novo.id)) { user = novo; mostrar(true); if (lerCache()) { render(); pronto(true); status('Atualizando…'); } else { const sp = $('abrindo'); if (sp.hidden) { sp.hidden = false; abriuEm = Date.now(); } status('Carregando seus registros…'); } setTimeout(() => carregar().then(estadoPush), 0); }
    else if (!novo) { user = null; regs = []; mostrar(false); $('abrindo').hidden = true; }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && user) carregar(); });
  setInterval(() => { if (user) render(); }, 60000);
}
}
