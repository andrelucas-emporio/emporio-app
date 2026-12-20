import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, updateDoc, writeBatch, increment, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyABiISNgG-M1zFl1AGn3DwCP7HfiaoAyu8",
  authDomain: "emporio-app-e1783.firebaseapp.com",
  projectId: "emporio-app-e1783",
  storageBucket: "emporio-app-e1783.firebasestorage.app",
  messagingSenderId: "785038410435",
  appId: "1:785038410435:web:43983a0ca27bdfc8c75876"
});
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});
const auth = getAuth(app);

if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
let installEvt = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; if (user) renderTopExtras(); });

const $ = s => document.querySelector(s);
const R = $("#r");
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = v => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const pid = c => String(c).trim().replace(/\//g, "_");
const toast = t => {
  const e = $("#t"); e.textContent = t; e.className = "toast on";
  clearTimeout(toast.h); toast.h = setTimeout(() => e.className = "toast", 3200);
};

let user = null, P = [], V = [], META = {}, unsubs = [], mes = "", fromCache = true, loaded = false;
let q = "", srt = { k: "d", a: 1 }, onlyLow = false, cat = "", tab = "d";
const isLow = p => (p.e || 0) <= 0 || (p.e || 0) < (p.m || 0);

/* ---------- login ---------- */
onAuthStateChanged(auth, u => {
  user = u;
  unsubs.forEach(f => f()); unsubs = [];
  P = []; V = []; META = {}; loaded = false;
  if (!u) { login(); return; }
  unsubs.push(onSnapshot(collection(db, "produtos"), { includeMetadataChanges: true }, s => {
    P = s.docs.map(d => ({ id: d.id, ...d.data() }));
    fromCache = s.metadata.fromCache; loaded = true; refresh();
  }, e => toast("Erro de sincronização: " + e.message)));
  unsubs.push(onSnapshot(doc(db, "meta", "sync"), s => { META = s.data() || {}; updBanner(); }, () => {}));
  unsubs.push(onSnapshot(collection(db, "vendas_dia"), s => {
    V = s.docs.map(d => ({ id: d.id, ...d.data() })); refresh();
  }, e => toast("Erro de sincronização: " + e.message)));
  route();
});

function login() {
  R.innerHTML = `<div class="lg"><form class="card lc" id="lf"><h2>Empório Gestão</h2><div class="lbl">Entre com o seu e-mail e senha</div>
  <div class="fld"><label for="em">E-mail</label><input id="em" type="email" autocomplete="username" required></div>
  <div class="fld"><label for="pw">Senha</label><input id="pw" type="password" autocomplete="current-password" required></div>
  <button class="btn" id="en" style="width:100%;padding:12px">Entrar</button></form></div>`;
  $("#lf").onsubmit = async e => {
    e.preventDefault();
    const b = $("#en"); b.disabled = true;
    try { await signInWithEmailAndPassword(auth, $("#em").value.trim(), $("#pw").value); }
    catch (x) {
      b.disabled = false;
      toast(["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email"].includes(x.code)
        ? "E-mail ou senha incorretos." : "Não foi possível entrar. Verifique a internet e tente de novo.");
    }
  };
}

/* ---------- lista ---------- */
function updBanner() {
  const e = $("#upd"); if (!e) return;
  const d = x => (x && x.toDate ? x.toDate() : null);
  const f = x => x.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", " às");
  const ok = d(META.em), er = d(META.erro_em);
  let cls = "upd", t;
  if (er && (!ok || er > ok)) { cls += " err"; t = `⚠ Falha na atualização em ${f(er)}${META.erro_msg ? ": " + esc(META.erro_msg) : ""}${META.erro_pc && !String(META.erro_msg || "").includes(META.erro_pc) ? " [PC " + esc(META.erro_pc) + "]" : ""}. Últimos dados: ${ok ? f(ok) : "nenhum"}`; }
  else if (!ok) t = "Aguardando a primeira atualização automática do Hiper";
  else if (Date.now() - ok > 26 * 3600 * 1000) { cls += " warn"; t = `Dados desatualizados. Última atualização em ${f(ok)}`; }
  else t = `Dados do Hiper atualizados em ${f(ok)}`;
  e.className = cls; e.textContent = t;
}
function nav(a) {
  const n = insights().filter(x => x.s <= 1).length;
  return `<div id="upd" class="upd"></div><div class="tabs main" role="tablist"><button role="tab" data-n="" class="${a === "p" ? "on" : ""}">Produtos</button><button role="tab" data-n="estatisticas" class="${a === "s" ? "on" : ""}">Estatísticas</button><button role="tab" data-n="avisos" class="${a === "a" ? "on" : ""}">Avisos${n ? ` <span class="bd">${n}</span>` : ""}</button></div>`;
}
/* ---------- avisos / sugestões ---------- */
let avf = "", sel = new Set();
function wireSum(dias) {
  const box = $("#sum"), ids = dias.map(d => d.id); [...sel].forEach(i => { if (!ids.includes(i)) sel.delete(i); });
  const upd = () => {
    const it = dias.filter(d => sel.has(d.id)), t = it.reduce((a, d) => a + d.t, 0), n = it.reduce((a, d) => a + (d.n || 0), 0);
    document.querySelectorAll(".dd tbody tr").forEach(r => { const on = sel.has(r.dataset.id); r.classList.toggle("sl", on); r.querySelector(".sk").checked = on; });
    const sa = $("#sa"); if (sa) { sa.checked = it.length > 0 && it.length === dias.length; sa.indeterminate = it.length > 0 && it.length < dias.length; }
    box.hidden = !it.length;
    box.innerHTML = it.length ? `<div><b>${brl(t)}</b><span class="lbl"> · ${it.length} dia${it.length > 1 ? "s" : ""} · ${n ? num(n) + " vendas · TM " + brl(t / n) : ""}</span></div><button class="btn o" id="sc">Limpar</button>` : "";
    if (it.length) $("#sc").onclick = () => { sel.clear(); upd(); };
  };
  document.querySelectorAll(".dd tbody tr").forEach(r => r.onclick = e => { if (e.target.tagName !== "INPUT") sel.has(r.dataset.id) ? sel.delete(r.dataset.id) : sel.add(r.dataset.id); else e.target.checked ? sel.add(r.dataset.id) : sel.delete(r.dataset.id); upd(); });
  if ($("#sa")) $("#sa").onchange = e => { sel = e.target.checked ? new Set(ids) : new Set(); upd(); };
  upd();
}
const sd = v => v ? v.slice(8, 10) + "/" + v.slice(5, 7) : "";
function insights() {
  const now = new Date(), y = now.getFullYear(), mo = now.getMonth(), de = now.getDate();
  const key = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  const cur = key(now), pv = [1, 2, 3].map(i => { const d = new Date(y, mo - i, 1); return { k: key(d), n: new Date(y, mo - i + 1, 0).getDate() }; });
  const q = (p, k) => (+(p.h || {})[k] || 0) + (+(p.hn || {})[k] || 0), fv = (p, k) => (+(p.f || {})[k] || 0) + (+(p.fn || {})[k] || 0);
  const out = [], cg = new Map(), dias = pv.reduce((a, m) => a + m.n, 0);
  P.forEach(p => {
    const gg = p.g || "SEM CATEGORIA", u = p.u === "Kg" ? "kg" : "un", un = n => `${num(Math.round(n * 10) / 10)} ${u}`;
    const c = cg.get(gg) || { b: 0, c: 0 }; c.b += pv.reduce((a, m) => a + fv(p, m.k), 0) / dias; c.c += fv(p, cur) / de; cg.set(gg, c);
    const s7 = p.s7, s7a = p.s7a; if (!s7) return;
    const base = pv.reduce((a, m) => a + q(p, m.k), 0) / dias * 7, act = pv.filter(m => q(p, m.k) > 0).length, w = +s7.q || 0, wa = s7a ? +s7a.q || 0 : null;
    const b1 = { id: p.id, d: p.d, g: gg, w, f: +s7.f || 0 };
    const tr = wa === null ? "" : wa > 0 ? ` (semana anterior: ${un(wa)})` : " (semana anterior: nenhuma)";
    const alta = act >= 2 && base >= 2 && w >= 5 && w >= base * 1.5;
    if (!alta && w > 0 && (w >= 5 || b1.f >= 100)) out.push({ ...b1, t: "d", s: 3, h: `Vendeu ${un(w)} nos últimos 7 dias`, x: `${brl(b1.f)} em vendas${tr}.` });
    if (alta) out.push({ ...b1, t: "a", s: 1, h: `Vendeu ${un(w)} nos últimos 7 dias`, x: `Bem acima do normal: nos últimos 3 meses a média é ${un(base)} por semana. Não deixe faltar.` });
    if (act >= 2 && base >= 5 && w <= base * 0.4 && w > 0) out.push({ ...b1, t: "q", s: 3, h: `Vendeu só ${un(w)} nos últimos 7 dias`, x: `A média dos últimos 3 meses é ${un(base)} por semana.` });
    if (act >= 2 && base >= 3 && w === 0) out.push({ ...b1, t: "z", s: 2, h: "Não vendeu nos últimos 7 dias", x: `Normalmente vende ${un(base)} por semana${wa === 0 ? " e também não vendeu na semana anterior" : ""}. Vale conferir se está em falta ou se o estoque está errado.` });
  });
  if (de >= 7) cg.forEach((c, g) => { if (c.b * 30 >= 500 && c.c >= c.b * 1.15) out.push({ id: "", d: g, g, t: "g", s: 3, h: `Categoria ${g} em alta`, x: `Faturamento ${Math.round((c.c / c.b - 1) * 100)}% acima da média diária dos últimos 3 meses.` }); });
  return out.sort((a, b) => a.s - b.s || (b.f || 0) - (a.f || 0));
}
function avisos() {
  const all = insights(), T = { "": "Todos", d: "Mais vendidos da semana", a: "Em alta", q: "Em queda", z: "Sem venda", g: "Categorias" };
  const f = avf ? all.filter(x => x.t === avf) : all, ref = P.find(p => p.s7)?.s7;
  R.innerHTML = `<main>${topbar(`<div><h1>Avisos</h1><div class="crumb">Empório &nbsp;›&nbsp; Vendas recentes</div></div>`)}${nav("a")}
  <div class="cats" id="avc" role="tablist">${Object.entries(T).map(([k, n]) => `<button role="tab" data-f="${k}" class="${k === avf ? "on" : ""}">${n}<span>${k ? all.filter(x => x.t === k).length : all.length}</span></button>`).join("")}</div>
  <div class="pad one">${ref ? `<div class="card full lbl">Janela dos avisos: últimos 7 dias, de ${sd(ref.de)} a ${sd(ref.ate)}. Os avisos usam só as vendas, não o estoque.</div>` : ""}
  ${f.length ? f.map(x => `<div class="card full al s${x.s}" ${x.id ? `data-id="${esc(x.id)}" role="link" tabindex="0"` : ""}><div class="ah">${esc(x.h)}</div><div class="an">${esc(x.d)}${x.t === "g" ? "" : ` <span class="lbl">· ${esc(x.g)}</span>`}</div><div class="lbl">${esc(x.x)}</div></div>`).join("") : `<div class="card full lbl">${loaded ? (ref ? "Nenhum aviso por enquanto. Eles são recalculados a cada atualização do Hiper." : "Os avisos das vendas dos últimos dias aparecem depois da próxima atualização automática do Hiper.") : "Carregando…"}</div>`}</div></main>`;
  wireNav(); renderTopExtras();
  document.querySelectorAll("#avc button").forEach(b => b.onclick = () => { avf = b.dataset.f; avisos(); });
  document.querySelectorAll(".al[data-id]").forEach(c => { const go = () => location.hash = "p-" + encodeURIComponent(c.dataset.id); c.onclick = go; c.onkeydown = e => { if (e.key === "Enter") go(); }; });
}
function wireNav() {
  updBanner();
  document.querySelectorAll(".tabs.main button").forEach(b => b.onclick = () => location.hash = b.dataset.n);
}
const LOGO = `<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M27 33H10v34h17M10 50h14"/><path d="M62 38a16 16 0 1 0 0 24"/><path d="M70 67V33h9a8.5 8.5 0 0 1 0 17h-9M80 50l8 17"/></svg>`;
function topbar(inner) {
  return `<div class="top"><button class="av" id="av" aria-label="Menu" aria-haspopup="true">${LOGO}</button>${inner}<div class="tx" id="tx"></div></div>`;
}
const gf = (id, daily) => { let i = document.getElementById(id); if (!i) { i = document.createElement("input"); i.type = "file"; i.id = id; i.accept = ".csv,text/csv,text/plain"; i.hidden = true; i.onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) readCsv(f, daily); }; document.body.appendChild(i); } return i; };
function closeMenu() { const m = $("#mnu"); if (m) m.remove(); }
function openMenu() {
  if ($("#mnu")) return closeMenu();
  const m = document.createElement("div"); m.id = "mnu"; m.className = "mnu"; m.setAttribute("role", "menu");
  m.innerHTML = `<div class="mh"><span class="lgo">${LOGO}</span><div><b>Empório Coisas da Roça</b><div class="lbl">${esc(user && user.email || "")}</div></div></div>
  <button role="menuitem" id="m1">Importar produtos (CSV)</button><button role="menuitem" id="m2">Importar vendas diárias (CSV)</button>
  ${installEvt ? `<button role="menuitem" id="m3">Instalar app</button>` : ""}<button role="menuitem" id="m4" class="dg">Sair</button>`;
  document.body.appendChild(m);
  $("#m1").onclick = () => { closeMenu(); gf("fl", false).click(); };
  $("#m2").onclick = () => { closeMenu(); gf("fd", true).click(); };
  if ($("#m3")) $("#m3").onclick = async () => { closeMenu(); installEvt.prompt(); await installEvt.userChoice; installEvt = null; };
  $("#m4").onclick = () => { closeMenu(); signOut(auth); };
  setTimeout(() => { const h = e => { if (!e.target.closest("#mnu, #av")) { closeMenu(); } if (!$("#mnu")) removeEventListener("click", h); }; addEventListener("click", h); }, 0);
}
addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
function renderTopExtras() {
  const t = $("#tx"); if (!t) return;
  t.innerHTML = `<span class="chip ${fromCache && !navigator.onLine ? "off" : ""}" id="sy">${navigator.onLine ? (fromCache && !loaded ? "Conectando…" : "Sincronizado") : "Offline"}</span>` +
    "";
  const a = $("#av"); if (a) a.onclick = openMenu;
}
addEventListener("online", () => renderTopExtras());
addEventListener("offline", () => renderTopExtras());

function list() {
  R.innerHTML = `<main>${topbar(`<div><h1>Lista de Produtos</h1><div class="crumb">Empório</div></div>
  <div class="search"><input id="q" placeholder="Buscar por código ou descrição" aria-label="Buscar por código ou descrição" autocomplete="off"></div>`)}
  ${nav("p")}<div class="cats" id="cats" role="tablist" aria-label="Filtrar por categoria"></div>
  <div class="tb"><label><input type="checkbox" id="lw"> Estoque baixo</label><label>Ordenar <select id="so2"><option value="d">Descrição</option><option value="c">Código</option><option value="p">Preço</option><option value="e">Estoque</option><option value="m">Mínimo</option></select></label><span class="lbl" id="cnt"></span></div>
  <div class="wrap"><table><thead><tr id="h"></tr></thead><tbody id="b"></tbody></table></div></main>`;
  $("#q").value = q; $("#lw").checked = onlyLow; $("#so2").value = srt.k;
  $("#q").oninput = e => { q = e.target.value; rows(); };
  $("#lw").onchange = e => { onlyLow = e.target.checked; rows(); };
  $("#so2").onchange = e => { srt = { k: e.target.value, a: 1 }; rows(); };
  wireNav(); rows(); renderTopExtras();
}

function rows() {
  const cats = [...new Set(P.map(p => p.g).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  $("#cats").innerHTML = [""].concat(cats).map(g => {
    const n = g ? P.filter(p => p.g === g).length : P.length;
    return `<button role="tab" data-g="${esc(g)}" class="${cat === g ? "on" : ""}">${esc(g || "Todas")} <span>${n}</span></button>`;
  }).join("");
  document.querySelectorAll("#cats button").forEach(b => b.onclick = () => { cat = b.dataset.g; rows(); });

  const cols = [["c", "Código"], ["d", "Descrição"], ["p", "Preço"], ["e", "Estoque atual"], ["m", "Estoque mínimo"]];
  $("#h").innerHTML = cols.map(c => `<th tabindex="0" data-k="${c[0]}">${c[1]}<span class="ar">${srt.k === c[0] ? (srt.a > 0 ? "▲" : "▼") : "↕"}</span></th>`).join("") + "<th>Estoque baixo</th>";
  document.querySelectorAll("#h th[data-k]").forEach(h => {
    const f = () => { const k = h.dataset.k; srt = srt.k === k ? { k, a: -srt.a } : { k, a: 1 }; $("#so2").value = srt.k; rows(); };
    h.onclick = f; h.onkeydown = e => { if (e.key === "Enter") f(); };
  });

  const t = q.trim().toLowerCase();
  const a = P.filter(p => (!t || String(p.c).toLowerCase().includes(t) || String(p.d).toLowerCase().includes(t)) && (!onlyLow || isLow(p)) && (!cat || p.g === cat));
  a.sort((x, y) => {
    const u = x[srt.k] ?? "", v = y[srt.k] ?? "";
    return (typeof u === "number" && typeof v === "number" ? u - v : String(u).localeCompare(String(v), "pt-BR", { numeric: true })) * srt.a;
  });
  $("#cnt").textContent = `${a.length} produto(s)`;
  $("#b").innerHTML = a.length ? a.map(p => {
    const l = isLow(p);
    return `<tr data-id="${esc(p.id)}"><td class="c" data-l="Cód.">${esc(p.c)}</td><td class="dsc">${esc(p.d)}</td><td class="c" data-l="Preço">${brl(p.p)}</td><td data-l="Estoque">${num(p.e)} ${esc(p.u || "")}</td><td data-l="Mín.">${num(p.m)}</td><td class="${l ? "sim" : "nao"}"><span class="dot"></span>${l ? "Baixo" : "Ok"}</td></tr>`;
  }).join("") : `<tr><td colspan="6" class="empty">${loaded ? (P.length ? "Nenhum produto encontrado. Tente outro código ou descrição." : "Ainda não há produtos. Use o menu (logo no canto superior esquerdo) para importar o CSV.") : "Carregando produtos…"}</td></tr>`;
  document.querySelectorAll("#b tr[data-id]").forEach(r => r.onclick = () => { tab = "d"; location.hash = "p-" + encodeURIComponent(r.dataset.id); });
}

/* ---------- estatísticas (vendas do dia a dia) ---------- */
const dkey = id => id.slice(0, 7);
function stats() {
  const ms = [...new Set(V.map(v => dkey(v.id)).concat(new Date().toISOString().slice(0, 7)))].sort().reverse();
  if (!mes || !ms.includes(mes)) mes = ms[0];
  const sum = k => { const d = V.filter(v => dkey(v.id) === k); return { d, t: d.reduce((a, x) => a + (+x.t || 0), 0), n: d.reduce((a, x) => a + (+x.n || 0), 0) }; };
  const cur = sum(mes), i = ms.indexOf(mes), prev = ms[i + 1] ? sum(ms[i + 1]) : null;
  const dias = cur.d.slice().sort((a, b) => b.id.localeCompare(a.id));
  const tm = cur.n ? cur.t / cur.n : 0;
  const ml = k => new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const mk = (k, o) => { const d = new Date(+k.slice(0, 4), +k.slice(5) - 1 + o, 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  const now = new Date(), hoje = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  const dimes = new Date(+mes.slice(0, 4), +mes.slice(5), 0).getDate();
  let D = dimes;
  if (mes === hoje.slice(0, 7)) { const u = dias.length ? dias[0].id : ""; D = u ? +u.slice(8) - (u === hoje ? 1 : 0) : 0; D = Math.min(Math.max(D, 0), dimes); }
  const upto = k => { const d = V.filter(v => dkey(v.id) === k && +v.id.slice(8) <= D); return { t: d.reduce((a, x) => a + (+x.t || 0), 0), n: d.reduce((a, x) => a + (+x.n || 0), 0), c: d.length }; };
  const cp = upto(mes), pm = upto(mk(mes, -1)), p3 = [-1, -2, -3].map(o => upto(mk(mes, o))).filter(x => x.t > 0);
  const per = D >= dimes ? "mês inteiro" : `dias 1–${D}`;
  const ab = (a, b) => b > 0 ? (a / b - 1) * 100 : null;
  const pc = v => v === null ? "" : `${v >= 0 ? "▲" : "▼"} ${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const cmpL = f => {
    if (!D || !cp.c) return "";
    const g = o => f === "t" ? o.t : f === "n" ? o.n : (o.n ? o.t / o.n : 0);
    const a = g(cp), m1 = pm.c ? ab(a, g(pm)) : null, m3 = p3.length ? ab(a, p3.reduce((s2, o) => s2 + g(o), 0) / p3.length) : null;
    return (m1 === null ? "" : `<div class="lbl cmp ${m1 >= 0 ? "up" : "dn"}">${pc(m1)} vs mês anterior</div>`) + (m3 === null ? "" : `<div class="lbl cmp ${m3 >= 0 ? "up" : "dn"}">${pc(m3)} vs média de ${p3.length} ${p3.length > 1 ? "meses" : "mês"}</div>`);
  };
  const perL = D ? `<div class="hint lbl">Comparação do mesmo período (${per}) nos meses anteriores.</div>` : "";
  R.innerHTML = `<main>${topbar(`<div><h1>Estatísticas</h1><div class="crumb">Empório &nbsp;›&nbsp; Vendas</div></div>`)}${nav("s")}
  <div class="mn"><button id="pv" aria-label="Mês anterior" ${i >= ms.length - 1 ? "disabled" : ""}>‹</button><b>${ml(mes)}</b><button id="nx" aria-label="Próximo mês" ${i <= 0 ? "disabled" : ""}>›</button></div>
  <div class="pad"><div class="kpis"><div class="card"><div class="lbl">Faturamento</div><div class="kv teal">${brl(cur.t)}</div>${cmpL("t")}${perL}</div>
  <div class="card"><div class="lbl">Quantidade de vendas</div><div class="kv">${cur.n ? num(cur.n) : "—"}</div>${cmpL("n")}</div>
  <div class="card"><div class="lbl">Ticket médio</div><div class="kv">${cur.n ? brl(tm) : "—"}</div>${cmpL("tm")}</div></div>
  <div class="card full"><h3>Vendas por dia</h3>${dias.length ? `<table class="dd"><thead><tr><th><input type="checkbox" id="sa" aria-label="Selecionar todos os dias"></th><th>Dia</th><th>Faturamento</th><th>Vendas</th><th>TM</th></tr></thead><tbody>${dias.map(d => {
    const dt = new Date(+d.id.slice(0, 4), +d.id.slice(5, 7) - 1, +d.id.slice(8, 10));
    return `<tr data-id="${d.id}" class="${sel.has(d.id) ? "sl" : ""}"><td><input type="checkbox" class="sk" ${sel.has(d.id) ? "checked" : ""} aria-label="Somar este dia"></td><td>${dt.toLocaleDateString("pt-BR", { day: "2-digit" })} <span class="lbl">${dt.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}</span></td><td>${brl(d.t)}</td><td>${d.n ? num(d.n) : "—"}</td><td>${d.n ? brl(d.t / d.n) : "—"}</td></tr>`;
  }).join("")}</tbody><tfoot><tr><td></td><td>Total</td><td>${brl(cur.t)}</td><td>${cur.n ? num(cur.n) : "—"}</td><td>${cur.n ? brl(tm) : "—"}</td></tr></tfoot></table>` : `<p class="lbl">${loaded ? "Ainda não há vendas diárias neste mês. Elas chegam pela importação automática ou pelo menu (logo no canto superior esquerdo)." : "Carregando…"}</p>`}</div>
</div><div class="sum" id="sum" hidden></div></main>`;
  wireNav(); renderTopExtras(); wireSum(dias);
  $("#pv").onclick = () => { mes = ms[i + 1]; stats(); };
  $("#nx").onclick = () => { mes = ms[i - 1]; stats(); };
}

/* ---------- produto ---------- */
function monthsBack(n) {
  const out = [], now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ k: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"), l: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""), y: d.getFullYear() });
  }
  return out;
}
function statsView(p) {
  const h = p.h || {}, f = p.f || {}, hn = p.hn || {}, fn = p.fn || {}, ms = monthsBack(12).map(m => ({ ...m, q: (+h[m.k] || 0) + (+hn[m.k] || 0), v: (+f[m.k] || 0) + (+fn[m.k] || 0) }));
  if (!ms.some(m => [h, f, hn, fn].some(o => o[m.k] !== undefined))) {
    return `<div class="pad"><div class="card full"><h3>Vendas mês a mês</h3><p class="lbl">Ainda não há vendas registradas para este produto. Elas aparecem aqui depois da primeira importação do relatório de vendas.</p></div></div>`;
  }
  const W = 640, H = 240, L = 56, Rr = 40, T = 14, B = 28, pw = W - L - Rr, ph = H - T - B, bw = pw / 12;
  const mv = Math.max(...ms.map(m => m.v)) || 1, mq = Math.max(...ms.map(m => m.q)) || 1;
  let s = "";
  for (let i = 0; i <= 4; i++) {
    const y = T + ph - ph * i / 4;
    s += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${brl(mv * i / 4).replace(",00", "")}</text><text x="${W - Rr + 6}" y="${y + 4}">${num(Math.round(mq * i / 4 * 10) / 10)}</text>`;
  }
  ms.forEach((m, i) => {
    const x0 = L + i * bw + bw * .15, w = bw * .34, h1 = ph * m.v / mv, h2 = ph * m.q / mq;
    s += `<rect x="${x0}" y="${T + ph - h1}" width="${w}" height="${h1}" fill="var(--teal)"><title>${m.l}/${m.y}: ${brl(m.v)}</title></rect><rect x="${x0 + w + 2}" y="${T + ph - h2}" width="${w}" height="${h2}" fill="var(--bar2)"><title>${m.l}/${m.y}: ${num(m.q)} ${esc(p.u || "")}</title></rect><text x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${m.l}</text>`;
  });
  const tq = ms.reduce((a, m) => a + m.q, 0), tv = ms.reduce((a, m) => a + m.v, 0), u = esc(p.u || "");
  return `<div class="pad"><div class="card"><h3>Gráfico de vendas</h3><div class="lbl">vendas e faturamento mês a mês</div><div class="leg"><span><i style="background:var(--teal)"></i>Faturamento</span><span><i style="background:var(--bar2)"></i>Quantidade (${u})</span></div><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Vendas e faturamento mês a mês">${s}</svg></div>
  <div class="card"><h3>Vendas mês a mês</h3><table class="mm"><thead><tr><th>Mês</th><th>Qtd.</th><th>Faturamento</th></tr></thead><tbody>${ms.slice().reverse().map(m => `<tr><td>${m.l}/${String(m.y).slice(2)}</td><td>${num(m.q)} ${u}</td><td>${brl(m.v)}</td></tr>`).join("")}</tbody></table><div class="lbl" style="margin-top:10px">12 meses: <b>${num(Math.round(tq * 1000) / 1000)} ${u}</b> · <b>${brl(tv)}</b></div></div></div>`;
}

function detail(id) {
  const p = P.find(x => x.id === id);
  if (!p) { R.innerHTML = `<main>${topbar(`<div><h1><a class="back" id="bk" role="button" tabindex="0">←</a>Produto</h1></div>`)}<div class="pad"><div class="card full lbl">${loaded ? "Produto não encontrado." : "Carregando…"}</div></div></main>`; wireBack(); renderTopExtras(); return; }
  const step = p.u === "Kg" ? "0.001" : "1";
  let body;
  if (tab === "s") body = statsView(p);
  else body = `<div class="pad"><div class="card"><div class="g2"><div><div class="lbl">Descrição</div><div class="val">${esc(p.d)}</div></div><div><div class="lbl">Código</div><div class="val">${esc(p.c)}</div></div></div><div class="lbl">Categoria</div><div class="val" style="margin-bottom:0">${esc(p.g || "—")}</div></div>
  <div class="card acc"><div class="lbl">Preço</div><div class="val teal">${brl(p.p)}</div><div class="lbl">Preço de custo</div><div class="val" style="margin-bottom:0">${brl(p.k)}</div></div>
  <div class="card full"><div class="g3"><div><div class="lbl">Estoque mínimo</div><div class="val" style="margin-bottom:0" id="vm">${num(p.m)}</div></div><div><div class="lbl">Estoque atual (Hiper)</div><div class="val" style="margin-bottom:0" id="ve">${num(p.e)}</div></div><div><div class="lbl">Unidade de medida</div><div class="val" style="margin-bottom:0">${esc(p.u || "Un")}</div></div></div></div>
  <div class="card full"><h3>Ajustar estoque no Hiper</h3><div class="adj"><select id="mt" aria-label="Motivo"><option>Compra</option><option>Perda</option><option>Devolução</option><option>Contagem</option></select><input type="number" id="qt" step="${step}" min="0" placeholder="Quantidade" aria-label="Quantidade"><button class="btn" id="sa">Enviar ao Hiper</button></div>
  <div class="hint lbl" id="hq">Compra e Devolução somam, Perda subtrai, Contagem define o valor exato. O ajuste vai para o Hiper na próxima atualização automática.</div><div id="pj">${pendHtml(p)}</div></div>
  <div class="card full"><h3>Estoque mínimo</h3><div class="adj"><label class="lbl" for="mi">Avisar quando ficar abaixo de</label><input type="number" id="mi" step="${step}" min="0" value="${p.m || 0}"><button class="btn o" id="sm">Salvar mínimo</button></div>
  <div class="hint lbl">O mínimo também é enviado ao Hiper.</div></div></div>`;
  R.innerHTML = `<main>${topbar(`<div><h1><a class="back" id="bk" role="button" tabindex="0" aria-label="Voltar">←</a>${esc(p.d)}</h1><div class="crumb">Empório &nbsp;›&nbsp; <a id="cl">Lista de Produtos</a> &nbsp;›&nbsp; ${esc(p.d)}</div></div>`)}
  <div class="tabs" role="tablist"><button role="tab" data-t="d" class="${tab === "d" ? "on" : ""}">Detalhes do produto</button><button role="tab" data-t="s" class="${tab === "s" ? "on" : ""}">Estatísticas</button></div>${body}</main>`;
  wireBack(); renderTopExtras();
  $("#cl").onclick = () => location.hash = "";
  document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => { tab = b.dataset.t; detail(id); });
  if (tab === "d") {
    $("#sm").onclick = () => {
      const v = +$("#mi").value;
      if (isNaN(v) || v < 0) return toast("Informe um estoque mínimo válido.");
      updateDoc(doc(db, "produtos", p.id), { m: v, mp: true }).catch(e => toast("Erro ao salvar: " + e.message));
      toast("Estoque mínimo salvo");
    };
    $("#mt").onchange = () => { $("#qt").placeholder = $("#mt").value === "Contagem" ? "Quantidade contada" : "Quantidade"; };
    $("#sa").onclick = () => adjust(p.id);
    wirePend(p);
  }
}
const dt2 = t => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const sinal = (t, q) => t === "Contagem" ? "= " + num(q) : (t === "Perda" ? "−" : "+") + num(q);
function previsto(p) {
  let e = p.e || 0;
  for (const a of p.aj || []) e = a.t === "Contagem" ? a.q : e + (a.t === "Perda" ? -a.q : a.q);
  return Math.round(e * 1000) / 1000;
}
function pendHtml(p) {
  const aj = p.aj || [], h = (p.ajh || []).slice(0, 5);
  let s = "";
  if (aj.length) s += `<h4 class="lbl" style="margin:12px 0 4px">Pendente para o Hiper</h4><ul class="hist">${aj.map((a, i) => `<li><span>${dt2(a.em)} · ${esc(a.t)}</span><b>${sinal(a.t, a.q)}</b> <a role="button" tabindex="0" class="cx" data-i="${i}">cancelar</a></li>`).join("")}</ul><div class="lbl">Estoque previsto depois do envio: <b>${num(previsto(p))}</b></div>${p.aje ? `<div class="lbl neg">Última tentativa falhou: ${esc(p.aje)}</div>` : ""}`;
  if (p.mp) s += `<div class="lbl" style="margin-top:6px">Estoque mínimo ${num(p.m)} pendente para o Hiper.</div>`;
  if (h.length) s += `<h4 class="lbl" style="margin:12px 0 4px">Últimos envios</h4><ul class="hist">${h.map(a => `<li><span>${dt2(a.em)} · ${esc(a.t)} ${sinal(a.t, a.q)}${a.st === "ok" ? ` (${num(a.antes)} → ${num(a.depois)})` : ` · <span class="neg">erro: ${esc(a.msg || "")}</span>`}</span><b class="${a.st === "ok" ? "pos" : "neg"}">${a.st === "ok" ? "OK" : "Erro"}</b></li>`).join("")}</ul>`;
  return s;
}
function wirePend(p) {
  document.querySelectorAll("#pj .cx").forEach(x => x.onclick = () => {
    const a = (p.aj || [])[+x.dataset.i]; if (!a) return;
    updateDoc(doc(db, "produtos", p.id), { aj: arrayRemove(a) }).then(() => toast("Ajuste cancelado")).catch(e => toast("Erro: " + e.message));
  });
}
function wireBack() {
  const b = $("#bk"); if (!b) return;
  b.onclick = () => location.hash = ""; b.onkeydown = e => { if (e.key === "Enter") location.hash = ""; };
}
function adjust(id) {
  const p = P.find(x => x.id === id); if (!p) return;
  const t = $("#mt").value, q = Math.round(Math.abs(+$("#qt").value) * 1000) / 1000;
  if ($("#qt").value === "" || isNaN(q) || (!q && t !== "Contagem")) return toast("Informe a quantidade.");
  const a = { i: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t, q, em: Date.now() };
  updateDoc(doc(db, "produtos", id), { aj: arrayUnion(a) }).catch(e => toast("Erro ao salvar: " + e.message));
  $("#qt").value = "";
  toast("Ajuste na fila para o Hiper");
}

/* ---------- importar CSV ---------- */
const nh = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function pn(s) {
  s = String(s ?? "").replace(/[^\d,.\-]/g, ""); if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return parseFloat(s);
}
function parseCsv(t, d) {
  const r = []; let row = [], f = "", inq = false;
  t = t.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inq) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else inq = false; } else f += ch; }
    else if (ch === '"') inq = true;
    else if (ch === d) { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some(x => x.trim())) r.push(row); row = []; }
    else f += ch;
  }
  row.push(f); if (row.some(x => x.trim())) r.push(row);
  return r;
}
function dlg(title, html, ok) {
  const m = document.createElement("div"); m.className = "mdl";
  m.innerHTML = `<div class="mb" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${html}<div class="row">${ok ? '<button class="btn o" id="mc">Cancelar</button><button class="btn" id="mo">Importar</button>' : '<button class="btn" id="mc">Fechar</button>'}</div></div>`;
  document.body.appendChild(m);
  const cl = () => m.remove();
  m.querySelector("#mc").onclick = cl;
  if (ok) m.querySelector("#mo").onclick = () => { ok(); cl(); };
  m.onclick = e => { if (e.target === m) cl(); };
  (m.querySelector("#mo") || m.querySelector("#mc")).focus();
}
function readCsv(f, daily) {
  const fr = new FileReader();
  fr.onload = () => {
    const b = fr.result; let t;
    try { t = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (x) { t = new TextDecoder("windows-1252").decode(b); }
    daily ? planDaily(t, f.name) : plan(t, f.name);
  };
  fr.readAsArrayBuffer(f);
}
function pdate(s) {
  s = String(s || "").trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : "";
}
function planDaily(t, nm) {
  const l = t.split(/\r?\n/)[0];
  const d = [";", ",", "\t"].sort((a, b) => l.split(b).length - l.split(a).length)[0];
  const rs = parseCsv(t, d), hd = (rs[0] || []).map(nh);
  const ci = hd.findIndex(h => /^data|^dia/.test(h)), vi = hd.findIndex(h => /valor|total|faturamento/.test(h)), ni = hd.findIndex(h => /numero|^qtd|vendas$/.test(h) && !/valor|total/.test(h));
  if (ci < 0 || vi < 0) return dlg("Colunas não encontradas", `<p>Preciso das colunas Data e Valor total. Colunas do arquivo: ${esc((rs[0] || []).join(", "))}.</p>`);
  const it = rs.slice(1).map(r => ({ id: pdate(r[ci]), t: pn(r[vi]), n: ni >= 0 ? pn(r[ni]) : NaN })).filter(o => o.id && !isNaN(o.t));
  if (!it.length) return dlg("Arquivo vazio", "<p>Não encontrei linhas com data e valor válidos.</p>");
  dlg("Importar vendas diárias", `<p>${esc(nm)}: <b>${it.length}</b> dias, total <b>${brl(it.reduce((a, o) => a + o.t, 0))}</b>. Dias que já existem serão atualizados.</p>`, async () => {
    try {
      for (let i = 0; i < it.length; i += 400) {
        const b = writeBatch(db);
        it.slice(i, i + 400).forEach(o => b.set(doc(db, "vendas_dia", o.id), isNaN(o.n) ? { t: o.t } : { t: o.t, n: o.n }, { merge: true }));
        await b.commit();
      }
      toast("Vendas diárias importadas");
    } catch (e) { toast("Erro na importação: " + e.message); }
  });
}
function plan(t, nm) {
  const l = t.split(/\r?\n/)[0];
  const d = [";", ",", "\t"].sort((a, b) => l.split(b).length - l.split(a).length)[0];
  const rs = parseCsv(t, d);
  if (rs.length < 2) return dlg("Arquivo vazio", "<p>Não encontrei produtos. Confira se o arquivo tem o cabeçalho e ao menos uma linha.</p>");
  const rx = [["o", /^mes$|^competencia$/], ["m", /minim/], ["k", /custo/], ["v", /quantidade vendida|qtd.* vendid|qtde.* vendid|vendid.*qtd/], ["f", /valor total|faturamento|total vendido/], ["e", /estoque|saldo|^quantidade$|^qtd/], ["c", /codigo|^cod|sku|^ean|barras|referencia/], ["d", /descri|nome|produto/], ["g", /categ|grupo|depart|secao/], ["u", /unid|medida|^un$/], ["p", /preco|valor/]];
  const map = {};
  rs[0].map(nh).forEach((h, i) => { for (const [k, re] of rx) { if (re.test(h) && map[k] === undefined) { map[k] = i; break; } } });
  if (map.c === undefined || map.d === undefined) {
    return dlg("Colunas não encontradas", `<p>Preciso de ao menos as colunas Código e Descrição (ou Produto). Colunas do arquivo: ${esc(rs[0].join(", "))}.</p><p>Opcionais: Preço, Custo, Categoria, Unidade, Estoque, Estoque mínimo e, para vendas, Quantidade vendida e Valor total vendido.</p>`);
  }
  const sales = map.v !== undefined || map.f !== undefined;
  const ex = new Map(P.map(p => [String(p.c), p])), seen = new Set(), it = [];
  rs.slice(1).forEach(r => {
    const c = (r[map.c] || "").trim(); if (!c) return;
    const mo = map.o !== undefined ? (r[map.o] || "").trim() : "";
    if (map.o !== undefined) { if (!/^\d{4}-\d{2}$/.test(mo)) return; const k = c + "|" + mo; if (seen.has(k)) return; seen.add(k); }
    else { if (seen.has(c)) return; seen.add(c); }
    const o = { c, d: (r[map.d] || "").trim(), mo };
    for (const k of ["p", "k", "e", "m", "v", "f"]) if (map[k] !== undefined) { const v = pn(r[map[k]]); if (!isNaN(v)) o[k] = v; }
    for (const k of ["g", "u"]) if (map[k] !== undefined) { const v = (r[map[k]] || "").trim(); if (v) o[k] = k === "u" ? v.replace(/^un.*$/i, "Un").replace(/^kg.*$/i, "Kg") : v.toUpperCase(); }
    it.push(o);
  });
  if (map.o !== undefined) {
    const g = new Map();
    it.forEach(o => { let a = g.get(o.c); if (!a) { a = { ...o, mv: {}, mf: {} }; g.set(o.c, a); } if (o.v !== undefined) a.mv[o.mo] = o.v; if (o.f !== undefined) a.mf[o.mo] = o.f; });
    it.length = 0; g.forEach(a => it.push(a));
  }
  const nmo = map.o !== undefined ? new Set(rs.slice(1).map(r => (r[map.o] || "").trim()).filter(x => /^\d{4}-\d{2}$/.test(x))).size : 0;
  const exN = new Map(); P.forEach(p => { const k = nh(p.d); if (!exN.has(k)) exN.set(k, p); });
  const find = o => ex.get(o.c) || exN.get(nh(o.d));
  const nw = it.filter(o => !find(o) && o.d), up = it.filter(o => find(o));
  const used = new Set(it.map(o => find(o)?.id).filter(Boolean));
  const gone = P.filter(p => !used.has(p.id));
  const hasE = map.e !== undefined && !sales;
  const now = new Date(), pm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const defM = pm.getFullYear() + "-" + String(pm.getMonth() + 1).padStart(2, "0");
  dlg("Importar produtos",
    `<p>${esc(nm)}: <b>${it.length}</b> produtos no arquivo, <b>${nw.length}</b> novos e <b>${up.length}</b> já cadastrados.</p>` +
    (sales ? `<p>Relatório de vendas: grava a quantidade e o faturamento ${nmo ? `de <b>${nmo} meses</b> (coluna Mês)` : "do mês escolhido"} em cada produto. Preço e dados já cadastrados não mudam.</p>${nmo ? "" : `<label>Mês das vendas <input type="month" id="om" value="${defM}"></label>`}<label><input type="checkbox" id="onx" ${nmo ? "checked" : ""}> Histórico do Nex (anterior ao Hiper): soma com o que veio do Hiper</label>`
      : (hasE ? '<label><input type="checkbox" id="oe" checked> Atualizar o estoque com os valores do arquivo</label>' : "<p>O arquivo não tem coluna de estoque: o estoque atual será mantido.</p>") +
        `<label><input type="checkbox" id="onw"> Cadastrar também os ${nw.length} produtos novos (sem preço e com estoque zero)</label><label><input type="checkbox" id="orm"> Apagar os ${gone.length} produtos que não estão no arquivo</label>`),
    () => applyImport({ it, find, map, sales, gone, oe: !!$("#oe")?.checked, nonew: !sales && !$("#onw")?.checked, rm: !!$("#orm")?.checked, month: $("#om")?.value, nex: !!$("#onx")?.checked }));
}
async function applyImport({ it, find, map, sales, gone, oe, rm, month, nex, nonew }) {
  const hk = nex ? "hn" : "h", fk = nex ? "fn" : "f";
  const multi = it.some(o => o.mv);
  if (sales && !multi && !/^\d{4}-\d{2}$/.test(month || "")) return toast("Escolha o mês das vendas.");
  const ops = [];
  it.forEach(o => {
    const e = find(o), ref = doc(db, "produtos", pid(o.c));
    if (!e) {
      if (!o.d || nonew) return;
      const frac = o.mv ? Object.values(o.mv).some(x => x % 1 !== 0) : o.v !== undefined && o.v % 1 !== 0;
      const data = { c: o.c, d: o.d, p: o.p ?? 0, k: o.k ?? 0, g: o.g || "SEM CATEGORIA", u: o.u || (frac ? "Kg" : "Un"), e: o.e ?? 0, m: o.m ?? 0 };
      if (sales && o.mv) { if (Object.keys(o.mv).length) data[hk] = o.mv; if (Object.keys(o.mf).length) data[fk] = o.mf; }
      else { if (sales && o.v !== undefined) data[hk] = { [month]: o.v }; if (sales && o.f !== undefined) data[fk] = { [month]: o.f }; }
      ops.push({ ref, data, merge: false });
    } else if (sales) {
      const data = {};
      if (o.mv) { if (Object.keys(o.mv).length) data[hk] = o.mv; if (Object.keys(o.mf).length) data[fk] = o.mf; }
      else { if (o.v !== undefined) data[hk] = { [month]: o.v }; if (o.f !== undefined) data[fk] = { [month]: o.f }; }
      if (Object.keys(data).length) ops.push({ ref: doc(db, "produtos", e.id), data, merge: true });
    } else {
      const data = {};
      for (const k of ["d", "p", "k", "g", "u", "m"]) if (o[k] !== undefined && o[k] !== "") data[k] = o[k];
      if (oe && o.e !== undefined) data.e = o.e;
      if (Object.keys(data).length) ops.push({ ref: doc(db, "produtos", e.id), data, merge: true });
    }
  });
  if (rm) gone.forEach(p => ops.push({ ref: doc(db, "produtos", p.id), del: true }));
  toast("Importando " + ops.length + " alterações…");
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const b = writeBatch(db);
      ops.slice(i, i + 400).forEach(o => o.del ? b.delete(o.ref) : b.set(o.ref, o.data, { merge: o.merge }));
      await b.commit();
    }
    toast("Importação concluída");
  } catch (e) { toast("Erro na importação: " + e.message); }
}

/* ---------- rotas ---------- */
function route() {
  if (!user) return;
  window.scrollTo(0, 0);
  const h = location.hash.slice(1);
  if (h.startsWith("p-")) detail(decodeURIComponent(h.slice(2))); else if (h === "estatisticas") stats(); else if (h === "avisos") avisos(); else list();
}
function refresh() {
  if (!user) return;
  const h = location.hash.slice(1);
  if (h === "estatisticas") { stats(); return; }
  if (h === "avisos") { avisos(); return; }
  if (!h.startsWith("p-")) { if ($("#b")) rows(); else list(); return; }
  const id = decodeURIComponent(h.slice(2)), p = P.find(x => x.id === id);
  if (!p || !$("#ve") && tab === "d" || tab === "s") { if (!document.activeElement || !/INPUT|SELECT/.test(document.activeElement.tagName)) detail(id); return; }
  $("#ve").textContent = num(p.e); $("#vm").textContent = num(p.m);
  const pj = $("#pj"); if (pj) { pj.innerHTML = pendHtml(p); wirePend(p); }
  const sy = $("#sy"); if (sy) renderTopExtras();
}
addEventListener("hashchange", route);
