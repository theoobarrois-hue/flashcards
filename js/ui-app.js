/* Flashcards — écrans, navigation, actions */
(function () {
  'use strict';
  var FC = window.FC, UI = FC.ui;
  var $ = UI.$, $$ = UI.$$, esc = UI.esc, ic = UI.ic;

  var route = { v: 'lib' };
  var Q = '';
  var R = null;
  var pickDefaultFolder = null, pickTargetSet = null;
  var deferredInstall = null;

  /* ---------- Routage ---------- */
  function parseRoute() {
    var p = (location.hash || '').replace(/^#/, '').split('/').filter(Boolean);
    if (!p.length) return { v: 'lib' };
    if (p[0] === 'f' && p[1]) return { v: 'folder', id: p[1] };
    if (p[0] === 'c' && p[1]) return { v: 'cards', id: p[1] };
    if (p[0] === 's' && p[1]) return { v: 'set', id: p[1], tab: p[2] || null };
    if (p[0] === 'due') return p[1] ? { v: 'dueRun', key: p[1] === 'all' ? 'all' : p[1] + ':' + (p[2] || '') } : { v: 'due' };
    return { v: 'lib' };
  }
  function go(hash) {
    if (location.hash === hash || (hash === '#/' && !location.hash)) onRoute();
    else location.hash = hash;
  }
  var SHUF = { on: false, rank: {} };
  try { var sv = JSON.parse(localStorage.getItem('fc-shuf') || 'null'); if (sv && typeof sv === 'object') SHUF = { on: !!sv.on, rank: sv.rank || {} }; } catch (e) { /* ignore */ }
  var shufT = 0;
  function saveShuf() { clearTimeout(shufT); shufT = setTimeout(function () { try { localStorage.setItem('fc-shuf', JSON.stringify(SHUF)); } catch (e) { /* ignore */ } }, 300); }
  /* progression d'un tour (connues / erreurs / terminé) gardée par jeu et par chapitre */
  var RUNS = {};
  try { RUNS = JSON.parse(localStorage.getItem('fc-runs') || '{}') || {}; } catch (e) { RUNS = {}; }
  function runKey() { return R && R.kind === 'set' && !R.custom ? R.setId + '|' + R.tab : null; }
  function saveRun() {
    var k = runKey();
    if (!k) return;
    RUNS[k] = { ok: R.okN || 0, no: R.noN || 0, done: !!R.done, missed: (R.missed || []).map(function (e) { return e.cardId; }) };
    try { localStorage.setItem('fc-runs', JSON.stringify(RUNS)); } catch (e) { /* ignore */ }
  }
  function order(list) {
    if (!SHUF.on) return list;
    var add = false;
    list.forEach(function (e) { if (SHUF.rank[e.cardId] === undefined) { SHUF.rank[e.cardId] = Math.random(); add = true; } });
    if (add) saveShuf();
    return list.slice().sort(function (a, b) { return SHUF.rank[a.cardId] - SHUF.rank[b.cardId]; });
  }
  function entries(set, tab) {
    return order(FC.cardsOf(set, tab).map(function (c) { return { setId: set.id, cardId: c.id }; }));
  }
  function defaultTab(s) {
    var tabs = FC.tabsOf(s), valid = {};
    tabs.forEach(function (t) { valid[t.key] = t; });
    var want = route.tab || s.tab;
    if (want && valid[want] && (want !== 'recap' || valid[want].n || route.tab)) return want;
    return s.chapters.length ? s.chapters[0].id : 'recap';
  }
  function buildSession() {
    if (route.v === 'dueRun') {
      var dq = dueQuery(route.key);
      R = { kind: 'due', tab: 'due', title: dq.title, crumb: dq.crumb, base: dq.list.slice(), list: order(dq.list), idx: 0, flipped: false, sig: '', okN: 0, noN: 0 };
    } else if (route.v === 'errors') {
      R = { kind: 'errors', tab: 'errors', list: order(FC.allErrors()), idx: 0, flipped: false, sig: '' };
    } else {
      var s = FC.set(route.id), tab = defaultTab(s);
      var list = entries(s, tab);
      R = { kind: 'set', setId: s.id, tab: tab, list: list, idx: Math.min(Math.max(s.pos[tab] || 0, 0), Math.max(0, list.length - 1)), flipped: false, sig: '' };
      var rn = RUNS[s.id + '|' + tab];
      if (rn) {
        R.okN = rn.ok || 0; R.noN = rn.no || 0; R.done = !!rn.done && list.length > 0;
        R.missed = (rn.missed || []).filter(function (id) { return FC.findCard(s, id); }).map(function (id) { return { setId: s.id, cardId: id }; });
      }
    }
  }
  function onRoute() {
    if (UI.closeFeed) UI.closeFeed(true);
    route = parseRoute();
    if (route.v === 'folder' && !FC.folder(route.id)) { route = { v: 'lib' }; history.replaceState(null, '', '#/'); }
    if ((route.v === 'set' || route.v === 'cards') && !FC.set(route.id)) { route = { v: 'lib' }; history.replaceState(null, '', '#/'); }
    R = null;
    if (route.v === 'set' || route.v === 'errors' || route.v === 'dueRun') buildSession();
    if (route.v !== 'lib') Q = '';
    var openNow = activeFolders();
    for (var fid in openNow) delete SO[fid];
    renderAll();
    var m = $('#main');
    if (m) m.scrollTop = 0;
  }

  /* ---------- Rendu général ---------- */
  function renderAll() {
    document.body.dataset.view = route.v;
    renderSide();
    renderMain();
    renderTabbar();
  }

  function logo() {
    return '<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><rect x="3" y="7" width="20" height="16" rx="4" transform="rotate(-8 13 15)" fill="#d9ccb2"/><rect x="6" y="5" width="20" height="16" rx="4" fill="#8a2c47"/><path d="M11 11h10M11 15h6" stroke="#fffdf8" stroke-width="1.8" stroke-linecap="round"/></svg>';
  }

  function activeFolders() {
    var open = {};
    var id = null;
    if (route.v === 'folder') id = route.id;
    else if (route.v === 'set' || route.v === 'cards') id = (FC.set(route.id) || {}).folder;
    FC.path(id).forEach(function (f) { open[f.id] = true; });
    return open;
  }

  var SO = {}; /* dépliages de la barre latérale : par session, tout est replié sauf le chemin actif */
  function treeHTML(parent, depth, forceOpen) {
    var out = '';
    var st = FC.get();
    FC.children(parent).forEach(function (f) {
      var kids = FC.children(f.id), sets = FC.setsIn(f.id).filter(function (x) { return (route.v === 'set' || route.v === 'cards') && route.id === x.id; });
      var open = SO[f.id] !== undefined ? SO[f.id] : !!forceOpen[f.id];
      var on = route.v === 'folder' && route.id === f.id;
      var c = FC.colorOfFolder(f.id);
      var n = FC.counts(f.id).cards;
      out += '<div class="trow' + (on ? ' on' : '') + '" style="padding-left:' + (6 + depth * 16) + 'px">' +
        '<button type="button" class="tgl" data-act="toggle" data-id="' + f.id + '" aria-label="' + (open ? 'Replier' : 'Déplier') + ' ' + esc(f.name) + '" aria-expanded="' + open + '"' + (kids.length || sets.length ? '' : ' style="visibility:hidden"') + '><span class="chv' + (open ? ' open' : '') + '">' + ic('chevR', 12, 3) + '</span></button>' +
        '<button type="button" class="tname" data-act="openFolder" data-id="' + f.id + '" data-drop="folder"><span class="dot" style="background:' + c.front + '"></span><span class="tl">' + esc(f.name) + '</span><span class="tc">' + n + '</span></button></div>';
      if (open) {
        out += treeHTML(f.id, depth + 1, forceOpen);
        sets.forEach(function (s) {
          var son = route.v === 'set' && route.id === s.id;
          out += '<button type="button" class="trow tset' + (son ? ' on' : '') + '" style="padding-left:' + (26 + (depth + 1) * 16) + 'px" data-act="openSet" data-id="' + s.id + '"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="15" height="13" rx="3" transform="rotate(-8 10 12)" fill="' + c.front + '" opacity=".35"/><rect x="6" y="4" width="15" height="13" rx="3" fill="' + c.front + '"/></svg><span class="tl">' + esc(s.title) + '</span><span class="tc">' + s.cards.length + '</span></button>';
        });
      }
    });
    return out;
  }

  function renderSide() {
    var t = FC.totals();
    var h = '<div class="side-in"><div class="brand">' + logo() + '<span>Flashcards</span></div>' +
      '<button type="button" class="nav' + (route.v === 'lib' ? ' on' : '') + '" data-act="lib">' + ic('grid', 18) + '<span>Bibliothèque</span></button>' +
      '<button type="button" class="nav' + (route.v === 'due' || route.v === 'dueRun' ? ' on' : '') + '" data-act="due">' + ic('flip', 18) + '<span>À réviser</span>' + (FC.dueTotal() ? '<span class="cnt">' + FC.dueTotal() + '</span>' : '') + '</button>' +
      '<div class="side-h"><span>Dossiers</span><button type="button" class="iconbtn sm" data-act="newFolder" aria-label="Nouveau dossier">' + ic('plus', 16, 2.2) + '</button></div>' +
      '<div class="tree">' + (FC.children(null).length ? treeHTML(null, 0, activeFolders()) : '<p class="side-empty">Aucun dossier pour l’instant.</p>') +
      FC.setsIn(null).filter(function (s) { return (route.v === 'set' || route.v === 'cards') && route.id === s.id; }).map(function (s) {
        return '<button type="button" class="trow tset' + (route.v === 'set' && route.id === s.id ? ' on' : '') + '" style="padding-left:12px" data-act="openSet" data-id="' + s.id + '">' + ic('cards', 15) + '<span class="tl">' + esc(s.title) + '</span><span class="tc">' + s.cards.length + '</span></button>';
      }).join('') + '</div>' +
      '<div class="side-foot">' +
      (deferredInstall ? '<button type="button" class="btn block primary" data-act="install">Installer l’application</button>' : '') +
      '<button type="button" class="dashed" data-act="import" data-folder="">' + ic('download', 16) + 'Importer un HTML</button>' +
      '<button type="button" class="ghostrow" data-act="data">' + ic('gear', 16) + 'Données et sauvegarde</button>' +
      '<button type="button" class="syncrow" data-act="sync"><i class="sd ' + FC.sync.status.state + '"></i>' + UI.syncLabel() + '</button><div style="font-size:10px;opacity:.45;text-align:center;padding:6px 0 0">' + FC.VERSION + '</div></div></div>';
    $('#side').innerHTML = h;
  }

  function renderTabbar() {
    var t = FC.totals();
    $('#tabbar').innerHTML =
      '<button type="button" class="tb' + (route.v === 'lib' || route.v === 'folder' || route.v === 'set' ? ' on' : '') + '" data-act="lib">' + ic('grid', 24, 1.9) + '<span>Bibliothèque</span></button>' +
      '<button type="button" class="tb' + (route.v === 'due' || route.v === 'dueRun' ? ' on' : '') + '" data-act="due">' + ic('flip', 24, 1.9) + '<span>À réviser</span>' + (FC.dueTotal() ? '<i class="tbadge">' + FC.dueTotal() + '</i>' : '') + '</button>' +
      '<button type="button" class="tb" data-act="import" data-folder="">' + ic('download', 24, 1.9) + '<span>Importer</span></button>';
  }

  function renderMain() {
    var m = $('#main'), h = '';
    if (route.v === 'lib') h = libraryView();
    else if (route.v === 'folder') h = folderView(FC.folder(route.id));
    else if (route.v === 'due') h = dueView();
    else if (route.v === 'cards') h = cardsView(FC.set(route.id));
    else h = reviewView();
    m.innerHTML = h;
    if (route.v === 'lib') paintLibBody();
    if (route.v === 'set' || route.v === 'errors' || route.v === 'dueRun') { R.sig = ''; paintCard(); showTab(); }
    UI.typeset(m);
  }

  /* ---------- Bibliothèque ---------- */
  function libraryView() {
    var t = FC.totals();
    return '<div class="page"><header class="page-head"><div><h1>Bibliothèque</h1><div class="sub">' +
      (t.cards ? FC.plural(t.cards, 'carte') + ' · ' + FC.plural(t.folders, 'dossier') + ' · ' + FC.plural(t.sets, 'jeu', 'jeux') : 'Commence par créer un dossier ou importer un fichier HTML') + '</div></div>' +
      '<div class="head-actions"><div class="search">' + ic('search', 16, 2.2) + '<input type="search" id="q" aria-label="Rechercher une carte" placeholder="Rechercher une carte" autocomplete="off" value="' + esc(Q) + '"></div>' +
      '<button type="button" class="btn dark" data-act="newFolder">' + ic('plus', 15, 2.4) + '<span class="lbl">Nouveau dossier</span></button>' +
      '<button type="button" class="iconbtn only-m" data-act="data" aria-label="Données et sauvegarde">' + ic('gear', 20) + '</button></div></header>' +
      '<div id="libBody"></div></div>';
  }

  function needsBackup() {
    var st = FC.get();
    if (!st.sets.length) return false;
    var oldest = Infinity;
    st.sets.forEach(function (s) { if (s.order && s.order < oldest) oldest = s.order; });
    if (!st.lastExport) return Date.now() - oldest > 3 * 86400000;
    return Date.now() - st.lastExport > 30 * 86400000;
  }

  function folderTile(f) {
    var c = FC.color(FC.topFolder(f.id).color), n = FC.counts(f.id);
    var meta = n.sets || n.folders ? FC.plural(n.cards, 'carte') + ' · ' + FC.plural(n.sets, 'jeu', 'jeux') : 'Vide';
    return '<div class="ftile" draggable="true" data-dnd="folder" data-id="' + f.id + '"><button type="button" class="ftile-btn" data-act="openFolder" data-id="' + f.id + '" data-ctx="folderMenu" aria-label="Ouvrir ' + esc(f.name) + '">' +
      UI.folderSVG(c) + '<span class="ftxt"><span class="fname">' + esc(f.name) + '</span><span class="fmeta">' + meta + '</span></span>' +
      '</button>' +
      '<button type="button" class="kebab" data-act="folderMenu" data-id="' + f.id + '" aria-label="Actions du dossier ' + esc(f.name) + '">' + ic('more', 18) + '</button></div>';
  }

  function setRow(s, withPath) {
    var c = FC.colorOfSet(s), nerr = s.errors.length, pct = FC.progress(s);
    var meta = [];
    if (withPath && s.folder) meta.push(FC.pathNames(s.folder).join(' › '));
    meta.push(FC.plural(s.cards.length, 'carte'));
    var dn = s.srs && s.srs.on ? FC.dueEntries(s).length : -1;
    if (dn >= 0) meta.push(dn ? dn + ' à réviser' : 'à jour');
    return '<div class="srow" draggable="true" data-dnd="set" data-id="' + s.id + '"><button type="button" class="srow-main" data-act="openSet" data-id="' + s.id + '" data-ctx="setMenu">' + UI.stackIcon(c) +
      '<span class="stxt"><span class="stitle">' + esc(s.title) + '</span><span class="smeta">' + esc(meta.join(' · ')) + '</span>' +
      '<svg class="pbar" width="100%" height="5" viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="5" rx="2.5" fill="#e9dfcb"/><rect width="' + pct + '" height="5" rx="2.5" fill="' + c.front + '"/></svg></span>' +
      '<span class="schev">' + ic('chevR', 16, 2.6) + '</span></button>' +
      '<button type="button" class="kebab flat" data-act="setMenu" data-id="' + s.id + '" aria-label="Actions du jeu ' + esc(s.title) + '">' + ic('more', 18) + '</button></div>';
  }

  function paintLibBody() {
    var el = $('#libBody');
    if (!el) return;
    var st = FC.get();
    if (Q.trim().length >= 2) {
      var res = FC.search(Q);
      if (!res.length) { el.innerHTML = '<div class="empty-note">Aucune carte ne correspond à « ' + esc(Q) + ' ».</div>'; return; }
      el.innerHTML = '<div class="sec-h"><h3>' + FC.plural(res.length, 'résultat') + (res.length >= 60 ? ' (60 premiers)' : '') + '</h3></div><div class="results">' + res.map(function (r) {
        var meta = (r.set.folder ? FC.pathNames(r.set.folder).join(' › ') + ' › ' : '') + r.set.title;
        return '<button type="button" class="res" data-act="searchResult" data-set="' + r.set.id + '" data-card="' + r.card.id + '"><span class="rtxt">' + FC.safe(r.card.f) + '</span><span class="rmeta">' + esc(meta) + '</span></button>';
      }).join('') + '</div>';
      UI.typeset(el);
      return;
    }
    var t = FC.totals(), h = '';
    if (!st.sets.length && !st.folders.length) {
      el.innerHTML = '<div class="welcome"><svg width="72" height="72" viewBox="0 0 30 30" aria-hidden="true"><rect x="3" y="7" width="20" height="16" rx="4" transform="rotate(-8 13 15)" fill="#d9ccb2"/><rect x="6" y="5" width="20" height="16" rx="4" fill="#8a2c47"/><path d="M11 11h10M11 15h6" stroke="#fffdf8" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '<h2>Ta bibliothèque est vide</h2><p>Crée un dossier pour ranger tes jeux, puis importe un fichier HTML de flashcards ou ajoute des cartes à la main.</p>' +
        '<div class="row-btns"><button type="button" class="btn primary" data-act="newFolder">Créer un dossier</button><button type="button" class="btn" data-act="import" data-folder="">Importer un HTML</button></div></div>';
      return;
    }
    var last = st.last && FC.set(st.last.setId) ? st.last : null;
    h += '<div class="hero">';
    if (FC.get().sets.some(function (x) { return x.srs && x.srs.on; })) {
      var dt = FC.dueTotal();
      h += '<div class="hcard resume duecard"><div class="hmain"><div class="eyebrow">Aujourd’hui</div><div class="htitle">' + (dt ? FC.plural(dt, 'carte') + ' à réviser' : 'Tout est à jour') + '</div></div><button type="button" class="btn dark" data-act="due">' + (dt ? 'Réviser' : 'Voir') + '</button></div>';
    }
    if (last) {
      var ls = FC.set(last.setId), lt = FC.cardsOf(ls, last.tab), li = Math.min((ls.pos[last.tab] || 0) + 1, Math.max(lt.length, 1));
      var lc = FC.colorOfSet(ls);
      h += '<div class="hcard resume">' + UI.stackIcon(lc, 58) + '<div class="hmain"><div class="eyebrow">Reprendre</div><div class="htitle">' + esc(ls.title) + '</div><div class="hmeta"><svg width="100%" height="5" viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="5" rx="2.5" fill="#e6dcc8"/><rect width="' + (lt.length ? Math.round(100 * li / lt.length) : 0) + '" height="5" rx="2.5" fill="' + lc.front + '"/></svg><span>' + esc(ls.folder ? FC.pathNames(ls.folder).join(' › ') + ' · ' : '') + 'carte ' + li + ' / ' + lt.length + '</span></div></div>' +
        '<button type="button" class="btn dark" data-act="resume">Reprendre</button></div>';
    }
    h += '</div>';
    if (needsBackup()) h += '<div class="nag"><span>Tes données sont uniquement sur cet appareil. Pense à faire une sauvegarde.</span><button type="button" class="link" data-act="backup">Sauvegarder</button></div>';
    var top = FC.children(null);
    if (top.length) h += '<div class="sec-h"><h3>Mes dossiers</h3></div><div class="fgrid">' + top.map(folderTile).join('') + '</div>';
    var loose = FC.setsIn(null);
    if (loose.length) h += '<div class="sec-h"><h3>Jeux sans dossier</h3></div><div class="slist">' + loose.map(function (s) { return setRow(s); }).join('') + '</div>';
    el.innerHTML = h;
  }

  /* ---------- Dossier ---------- */
  function folderView(f) {
    var c = FC.colorOfFolder(f.id), n = FC.counts(f.id);
    var crumbs = '<nav class="crumbs" aria-label="Chemin"><button type="button" data-act="lib">Bibliothèque</button>' +
      FC.path(f.id).slice(0, -1).map(function (p) { return '<span aria-hidden="true">›</span><button type="button" data-act="openFolder" data-id="' + p.id + '">' + esc(p.name) + '</button>'; }).join('') + '</nav>';
    var up = f.parent ? f.parent : null;
    var h = '<div class="page">' +
      '<div class="mback"><button type="button" class="backbtn" data-act="' + (up ? 'openFolder' : 'lib') + '"' + (up ? ' data-id="' + up + '"' : '') + '>' + ic('chevL', 20, 2.6) + '<span>' + esc(up ? FC.folder(up).name : 'Bibliothèque') + '</span></button><button type="button" class="iconbtn" data-act="folderMenu" data-id="' + f.id + '" aria-label="Actions du dossier">' + ic('more', 22) + '</button></div>' +
      crumbs +
      '<header class="fhead"><div class="fmini">' + UI.folderSVG(c) + '</div><div class="fhead-t"><h1>' + esc(f.name) + '</h1><div class="sub">' + FC.plural(n.cards, 'carte') + ' · ' + FC.plural(n.sets, 'jeu', 'jeux') + '</div>' +
      '</div>' +
      '<button type="button" class="iconbtn only-d" data-act="folderMenu" data-id="' + f.id + '" aria-label="Actions du dossier">' + ic('more', 22) + '</button></header>';
    var kids = FC.children(f.id);
    var sets = FC.setsIn(f.id);
    h += '<div class="sec-h"><h3>Sous-dossiers</h3><span class="sec-acts"><button type="button" class="link" data-act="newFolder" data-parent="' + f.id + '">' + ic('plus', 13, 2.6) + ' Dossier</button></span></div>';
    if (kids.length) h += '<div class="fgrid">' + kids.map(folderTile).join('') + '</div>';
    else h += '<p class="quiet">Aucun sous-dossier.</p>';
    h += '<div class="sec-h"><h3>Jeux de cartes</h3><span class="sec-acts"><button type="button" class="link" data-act="newSet" data-folder="' + f.id + '">' + ic('plus', 13, 2.6) + ' Jeu</button><button type="button" class="link" data-act="import" data-folder="' + f.id + '">' + ic('upload', 13, 2.2) + ' Importer</button></span></div>';
    if (sets.length) h += '<div class="slist">' + sets.map(function (x) { return setRow(x); }).join('') + '</div>';
    else h += '<p class="quiet">Aucun jeu ici.</p>';
    return h + '</div>';
  }

  /* ---------- Révision ---------- */
  function tabsHTML(s) {
    return FC.tabsOf(s).map(function (t) {
      var long = esc(t.title), short = esc(t.short || t.title);
      return '<button type="button" class="seg' + (t.key === R.tab ? ' on' : '') + '" data-act="tab" data-tab="' + t.key + '" role="tab" aria-selected="' + (t.key === R.tab) + '"><span class="lg">' + long + '</span><span class="sh">' + short + '</span>' + (t.key === 'errors' && t.n ? '<i class="badge">' + t.n + '</i>' : '') + '</button>';
    }).join('');
  }

  function reviewView() {
    var set = R.kind === 'set' ? FC.set(R.setId) : null;
    var isDue = R.kind === 'due';
    var backAct = isDue ? 'due' : set ? (set.folder ? 'openFolder' : 'lib') : 'lib';
    var backId = set && set.folder ? ' data-id="' + set.folder + '"' : '';
    var backLabel = isDue ? 'À réviser' : set ? (set.folder ? FC.folder(set.folder).name : 'Bibliothèque') : 'Bibliothèque';
    var crumb = isDue ? R.crumb : set ? (set.folder ? FC.pathNames(set.folder).join(' › ') : 'Sans dossier') : '';
    var title = isDue ? R.title : set ? set.title : '';
    return '<div class="page rv" id="rv"><div class="rv-top"><button type="button" class="backbtn" data-act="' + backAct + '"' + backId + '>' + ic('chevL', 20, 2.6) + '<span>' + esc(backLabel) + '</span></button>' +
      '<div class="rv-crumb" id="rvSub">' + esc(crumb) + '</div>' +
      '<div class="rv-actions"><button type="button" class="btn sm feedbtn" data-act="feed" aria-label="Mode fil">' + ic('feed', 15, 2) + '<span>Fil</span></button><button type="button" class="btn sm" data-act="edit" aria-label="Modifier la carte">' + ic('edit', 15, 2) + '<span class="lbl">Modifier la carte</span></button>' +
      (set ? '<button type="button" class="btn sm" data-act="cardsList" aria-label="Liste des cartes">' + ic('cards', 15, 2) + '<span>Cartes</span></button><button type="button" class="btn sm" data-act="addCard" aria-label="Ajouter une carte">' + ic('plus', 14, 2.6) + '<span>Carte</span></button><button type="button" class="iconbtn" data-act="setMenu" data-id="' + set.id + '" aria-label="Actions du jeu">' + ic('more', 20) + '</button>' : '') + '</div></div>' +
      (set ? '<div class="segwrap"><div class="segs" id="rvTabs" role="tablist">' + tabsHTML(set) + '</div></div>' : '') +
      '<div class="rv-body"><div class="rv-title"><h1 id="rvTitle">' + esc(title) + '</h1><span class="rv-r"><button type="button" class="shufbtn' + (SHUF.on ? ' on' : '') + '" data-act="shuffle" id="shufBtn" aria-pressed="' + SHUF.on + '">' + ic('shuffle', 15, 2.2) + '<span>Mélanger</span></button><span id="counter" aria-live="polite"></span></span></div>' +
      '<div id="cardHost"></div>' +
      '<div class="controls"><button type="button" class="cbtn" data-act="prev" id="btnPrev" aria-label="Carte précédente">' + ic('chevL', 18, 2.4) + '<span>Précédente</span></button>' +
      '<button type="button" class="cbtn no" data-act="swNo" id="btnNo" aria-label="Erreur">' + ic('x', 20, 2.6) + '<span>Erreur</span></button>' +
      '<button type="button" class="cbtn dark" data-act="flip">' + ic('flip', 18, 2) + '<span>Retourner</span><kbd>Espace</kbd></button>' +
      '<button type="button" class="cbtn ok" data-act="swOk" id="btnOk" aria-label="Je connais">' + ic('check', 20, 2.6) + '<span>Je connais</span></button>' +
      '<button type="button" class="cbtn" data-act="next" id="btnNext" aria-label="Carte suivante"><span>Suivante</span>' + ic('chevR', 18, 2.4) + '</button></div>' +
      '<p class="swhelp">Glisse la carte : <b>à droite</b> = je connais · <b>à gauche</b> = erreur</p>' +
      '<div id="segInfo"></div></div></div>';
  }

  /* l'onglet du chapitre choisi reste visible dans la barre (elle ne revient pas au début) */
  function showTab() {
    var bar = $('#rvTabs'), on = bar && $('#rvTabs .seg.on');
    if (!on) return;
    var b = bar.getBoundingClientRect(), r = on.getBoundingClientRect();
    bar.scrollLeft += (r.left - b.left) - (b.width - r.width) / 2;
  }
  function cur() {
    var e = R && R.list[R.idx];
    if (!e) return null;
    var s = FC.set(e.setId), c = s && FC.findCard(s, e.cardId);
    return c ? { set: s, card: c } : null;
  }

  function cardHTML(c, set) {
    var note = c.n ? '<div class="note">' + FC.safe(c.n) + '</div>' : '';
    var nxt = '', ne = R && R.list[R.idx + 1];
    if (ne) {
      var ns = FC.set(ne.setId), nc = ns && FC.findCard(ns, ne.cardId);
      if (nc) nxt = '<div class="card nxt" aria-hidden="true"><div class="inner"><div class="face front"><span class="tag q"><i></i>Question</span><div class="content">' + FC.safe(nc.f) + '</div></div></div></div>';
    }
    return '<div class="stack s2" aria-hidden="true"></div><div class="stack s1" aria-hidden="true"></div>' + nxt +
      '<div class="card' + (R.flipped ? ' flipped' : '') + '" id="card" data-act="flip" tabindex="0" role="button" aria-label="Retourner la carte"><div class="inner">' +
      '<div class="face front"><span class="tag q"><i></i>Question</span><div class="content">' + FC.safe(c.f) + '</div></div>' +
      '<div class="face back"><span class="tag a"><i></i>Réponse</span><div class="content">' + FC.safe(c.b) + note + '</div></div></div>' +
      '<div class="tint"></div><div class="swipe-hint ok">Je connais</div><div class="swipe-hint no">Erreur</div></div>';
  }

  function segsHTML(set) {
    var n = R.list.length;
    if (n < 2) return '';
    var W = 752, seenN = 0, errN = 0, parts = [];
    var gap = n > 40 ? 1 : 4, w = (W - gap * (n - 1)) / n;
    R.list.forEach(function (e, i) {
      var s = FC.set(e.setId);
      var isErr = s && s.errors.indexOf(e.cardId) >= 0, isSeen = s && s.seen.indexOf(e.cardId) >= 0;
      if (isSeen) seenN++;
      if (isErr) errN++;
      var fill = i === R.idx ? '#231f1b' : isErr ? '#c4553f' : isSeen ? '#8a2c47' : '#dcd2bd';
      parts.push('<rect x="' + (i * (w + gap)).toFixed(2) + '" y="0" width="' + w.toFixed(2) + '" height="6" rx="' + Math.min(3, w / 2).toFixed(1) + '" fill="' + fill + '"/>');
    });
    return '<svg viewBox="0 0 ' + W + ' 6" width="100%" height="6" preserveAspectRatio="none" aria-hidden="true" class="segsvg">' + parts.join('') + '</svg>' +
      '<div class="seginfo"><span>' + FC.plural(seenN, 'vue') + (errN ? ' · ' + errN + ' à revoir' : '') + '</span><span>' + FC.plural(Math.max(n - seenN, 0), 'restante') + '</span></div>';
  }

  /* Cartes longues : la face défile verticalement au doigt (le glisser horizontal reste le swipe) */
  function markScroll() {
    $$('#cardHost .card:not(.nxt) .face').forEach(function (f) { f.dataset.sc = f.scrollHeight > f.clientHeight + 2 ? '1' : ''; });
    /* formules plus larges que la carte : défilement latéral au doigt */
    $$('#cardHost .card:not(.nxt) .katex-display').forEach(function (k) { k.dataset.sx = k.scrollWidth > k.clientWidth + 2 ? '1' : ''; });
    /* contenu plus large que la carte (formule en ligne, tableau…) : la face elle-même défile latéralement */
    $$('#cardHost .card:not(.nxt) .face').forEach(function (f) { f.dataset.sx = f.scrollWidth > f.clientWidth + 2 ? '1' : ''; });
  }
  var sxRO = null;
  function markScrollLater() {
    markScroll(); [200, 700, 1800, 4000].forEach(function (t) { setTimeout(markScroll, t); });
    /* la largeur des formules change quand les polices KaTeX finissent de charger : on suit leur taille */
    try {
      if (window.ResizeObserver) {
        if (!sxRO) sxRO = new ResizeObserver(function () { markScroll(); });
        sxRO.disconnect();
        $$('#cardHost .card:not(.nxt) .katex-display .katex, #cardHost .card:not(.nxt) .katex-display, #cardHost .card:not(.nxt) .content').forEach(function (k) { sxRO.observe(k); });
      }
    } catch (e) { /* ok */ }
  }
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', function () { markScroll(); });
  window.addEventListener('resize', function () { markScroll(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { markScroll(); });
  function paintCard() {
    var host = $('#cardHost');
    if (!host || !R) return;
    saveRun();
    var n = R.list.length;
    R.idx = Math.min(Math.max(R.idx, 0), Math.max(0, n - 1));
    var cc = cur();
    while (n && !cc) { R.list.splice(R.idx, 1); n = R.list.length; R.idx = Math.min(R.idx, Math.max(0, n - 1)); cc = cur(); }
    var set = R.kind === 'set' ? FC.set(R.setId) : null;
    if (R.done && n) {
      host.innerHTML = '<div class="empty-card done"><h2>Tour terminé</h2><p><b class="okn">' + FC.plural(R.okN || 0, 'carte connue', 'cartes connues') + '</b> · <b class="non">' + FC.plural(R.noN || 0, 'erreur') + '</b></p>' + ((R.missed || []).length ? '<button type="button" class="btn primary" data-act="redo">Refaire les ' + R.missed.length + ' erreur' + (R.missed.length > 1 ? 's' : '') + '</button>' : '') + (R.kind === 'due' ? '<button type="button" class="btn' + ((R.missed || []).length ? '' : ' primary') + '" data-act="due">Retour à « À réviser »</button>' : '<button type="button" class="btn" data-act="restart">Recommencer</button>') + '</div>';
      R.sig = '';
      $('#counter').textContent = n + ' cartes';
      $('#segInfo').innerHTML = segsHTML(set);
      ['btnNo', 'btnOk'].forEach(function (id) { var b = $('#' + id); if (b) b.disabled = true; });
      $$('.controls .cbtn.dark').forEach(function (b) { b.disabled = true; });
      var pv = $('#btnPrev'); if (pv) pv.disabled = false;
      return;
    }
    if (!cc) {
      var msg, cta = '';
      if (R.kind === 'due') { msg = '<h2>Rien à réviser</h2><p>Tout est à jour pour aujourd’hui.</p>'; cta = '<button type="button" class="btn primary" data-act="due">Retour</button>'; }
      else if (R.tab === 'errors') msg = '<h2>Aucune erreur dans ce jeu</h2><p>Glisse une carte vers la gauche pendant la révision pour la retrouver ici.</p>';
      else if (R.tab === 'recap') msg = '<h2>Le Récap est vide</h2><p>Coche « Ultra-important » dans une carte pour la placer ici.</p>';
      else { msg = '<h2>Ce chapitre est vide</h2><p>Ajoute ta première carte.</p>'; cta = '<button type="button" class="btn primary" data-act="addCard">' + ic('plus', 15, 2.4) + 'Ajouter une carte</button>'; }
      host.innerHTML = '<div class="empty-card">' + msg + cta + '</div>';
      R.sig = '';
      $('#counter').textContent = '';
      $('#segInfo').innerHTML = '';
      ['btnPrev', 'btnNo', 'btnOk', 'btnNext'].forEach(function (id) { var b = $('#' + id); if (b) b.disabled = true; });
      $$('.controls .cbtn.dark').forEach(function (b) { b.disabled = true; });
      return;
    }
    $$('.controls .cbtn').forEach(function (b) { b.disabled = false; });
    var c = cc.card, s = cc.set;
    var sig = c.id + '|' + c.f + '|' + c.b + '|' + c.n + '|' + (R.list[R.idx + 1] ? R.list[R.idx + 1].cardId : '');
    if (R.sig !== sig) {
      host.innerHTML = cardHTML(c, s);
      UI.typeset(host);
      markScrollLater();
      R.sig = sig;
      if (R.anim) { var ce = $('#card'); if (ce) { ce.classList.add('enter'); ce.addEventListener('animationend', function () { ce.classList.remove('enter'); }, { once: true }); } }
    }
    R.anim = false;
    $('#counter').textContent = 'Carte ' + (R.idx + 1) + ' sur ' + n;
    $('#btnPrev').disabled = R.idx === 0;
    $('#btnNext').disabled = R.idx === n - 1;
    FC.markSeen(s.id, c.id);
    $('#segInfo').innerHTML = segsHTML(s);
    if (R.kind === 'set') FC.remember(s.id, R.tab, R.idx);
  }

  function refreshReview() {
    if (!R) return;
    var curId = R.list[R.idx] && R.list[R.idx].cardId;
    if (R.kind === 'set' && R.custom) {
      R.list = R.list.filter(function (e) { var s0 = FC.set(e.setId); return s0 && FC.findCard(s0, e.cardId); });
    } else if (R.kind === 'set') {
      var s = FC.set(R.setId);
      if (!s) { go('#/'); return; }
      R.list = entries(s, R.tab);
      var tabs = $('#rvTabs');
      if (tabs) { var tsl = tabs.scrollLeft; tabs.innerHTML = tabsHTML(s); tabs.scrollLeft = tsl; }
      var tt = $('#rvTitle');
      if (tt) tt.textContent = s.title;
    } else if (R.kind === 'due') {
      R.list = R.list.filter(function (e) { var s = FC.set(e.setId); return s && FC.findCard(s, e.cardId); });
    } else {
      R.list = order(FC.allErrors());
    }
    var i = -1;
    R.list.forEach(function (e, k) { if (e.cardId === curId) i = k; });
    if (i < 0) R.flipped = false;
    R.idx = i >= 0 ? i : Math.min(R.idx, Math.max(0, R.list.length - 1));
    paintCard();
  }

  function toggleShuffle() {
    if (!R) return;
    SHUF.on = !SHUF.on;
    SHUF.rank = {};
    saveShuf();
    var curId = R.list[R.idx] && R.list[R.idx].cardId;
    if (R.kind === 'set' && !R.custom) R.list = entries(FC.set(R.setId), R.tab); else if (R.kind === 'due' || R.custom) R.list = order((R.base || R.list).filter(function (e) { var s = FC.set(e.setId); return s && FC.findCard(s, e.cardId); })); else R.list = order(FC.allErrors());
    var i = -1;
    R.list.forEach(function (e, k) { if (e.cardId === curId) i = k; });
    if (SHUF.on) { R.idx = 0; R.flipped = false; } else { R.idx = i >= 0 ? i : 0; }
    var b = $('#shufBtn');
    if (b) { b.classList.toggle('on', SHUF.on); b.setAttribute('aria-pressed', SHUF.on ? 'true' : 'false'); }
    paintCard();
    if (UI.toast) UI.toast(SHUF.on ? 'Cartes mélangées' : 'Ordre d’origine');
  }

  function openFeed() {
    if (!R || !R.list.length) return;
    var set = R.kind === 'set' ? FC.set(R.setId) : null;
    UI.openFeed(R.list, R.idx, {
      title: R.kind === 'due' ? R.title : set ? set.title : 'Mes erreurs',
      onClose: function (i) {
        if (!R) return;
        R.idx = Math.min(Math.max(i, 0), R.list.length - 1);
        R.flipped = false; R.done = false; R.sig = '';
        paintCard();
      }
    });
  }
  function nav(d) {
    if (!R) return;
    var i = R.idx + d;
    if (i < 0 || i > R.list.length - 1) return;
    R.idx = i;
    R.flipped = false;
    R.done = false;
    R.anim = true;
    R.sig = '';
    paintCard();
  }
  function redo() {
    if (!R || !(R.missed || []).length) return;
    R.list = R.missed.slice(); R.base = R.list.slice(); R.custom = true; R.missed = [];
    R.done = false; R.okN = 0; R.noN = 0; R.idx = 0; R.flipped = false; R.anim = true; R.sig = '';
    paintCard();
  }
  function restart() {
    if (!R) return;
    R.done = false; R.okN = 0; R.noN = 0; R.idx = 0; R.flipped = false; R.anim = true; R.sig = '';
    paintCard();
  }

  /* ---------- Glisser : droite = je connais, gauche = erreur ---------- */
  var busy = false, D = null, noClick = false;
  function hints(card, p) {
    var ok = $('.swipe-hint.ok', card), no = $('.swipe-hint.no', card), t = $('.tint', card);
    if (ok) ok.style.opacity = p > 0 ? Math.min(1, p * 1.2) : 0;
    if (no) no.style.opacity = p < 0 ? Math.min(1, -p * 1.2) : 0;
    if (t) t.style.background = p > 0 ? 'rgba(47,125,79,' + (0.2 * Math.min(1, p)).toFixed(3) + ')' : p < 0 ? 'rgba(196,85,63,' + (0.2 * Math.min(1, -p)).toFixed(3) + ')' : 'transparent';
  }
  function nextLayer(p) {
    var nx = $('#cardHost .card.nxt');
    if (!nx) return;
    p = Math.max(0, Math.min(1, p));
    nx.style.transform = 'scale(' + (0.955 + 0.045 * p).toFixed(4) + ') translateY(' + (10 * (1 - p)).toFixed(2) + 'px)';
  }
  function place(card, dx, dy) {
    card.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) rotate(' + (dx / 16).toFixed(2) + 'deg)';
  }
  function commit(kind, dx0, dy0, vy) {
    if (!R || busy || R.done) return;
    var cc = cur(), card = $('#card');
    if (!cc || !card) return;
    busy = true;
    var dir = kind === 'ok' ? 1 : -1, w = Math.max(window.innerWidth, 600) * 1.15;
    var hasNext = !!$('#cardHost .card.nxt');
    card.classList.remove('dragging');
    card.classList.add('leaving');
    hints(card, dir);
    nextLayer(1);
    var nx = $('#cardHost .card.nxt');
    if (nx) nx.style.transition = 'transform .26s ease-out';
    var ty = (dy0 || 0) + (vy || 0) * 200;
    card.style.transform = 'translate3d(' + (dir * w) + 'px,' + ty.toFixed(0) + 'px,0) rotate(' + (dir * 26) + 'deg)';
    card.style.opacity = '0';
    setTimeout(function () {
      busy = false;
      if (!R || !FC.findCard(cc.set, cc.card.id)) return;
      FC.setError(cc.set.id, cc.card.id, kind === 'no');
      FC.reviewResult(cc.set.id, cc.card.id, kind === 'ok');
      if (kind === 'ok') R.okN = (R.okN || 0) + 1; else R.noN = (R.noN || 0) + 1;
      R.missed = (R.missed || []).filter(function (e) { return e.cardId !== cc.card.id; });
      if (kind === 'no') R.missed.push({ setId: cc.set.id, cardId: cc.card.id });
      R.flipped = false; R.anim = !hasNext; R.sig = '';
      if (R.idx >= R.list.length - 1) R.done = true; else R.idx++;
      paintCard();
    }, 260);
  }
  function dragBind() {
    document.addEventListener('click', function (e) {
      if (noClick) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    var raf = 0;
    function frame() {
      raf = 0;
      if (!D || !D.drag) return;
      place(D.card, D.dx, D.dy);
      var p = Math.max(-1, Math.min(1, D.dx / 110));
      hints(D.card, p);
      nextLayer(Math.hypot(D.dx, D.dy) / 150);
    }
    /* défilement du contenu de la carte, géré ici (le natif se bat avec le swipe sur iPhone) */
    var inert = 0;
    function stopInert() { if (inert) { cancelAnimationFrame(inert); inert = 0; } }
    function glide(el, axis, v) {
      stopInert();
      var last = performance.now();
      (function step(now) {
        var dt = Math.min(32, now - last); last = now;
        if (Math.abs(v) < 0.02) { inert = 0; return; }
        if (axis === 'v') { var t0 = el.scrollTop; el.scrollTop -= v * dt; if (el.scrollTop === t0) { inert = 0; return; } }
        else { var l0 = el.scrollLeft; el.scrollLeft -= v * dt; if (el.scrollLeft === l0) { inert = 0; return; } }
        v *= Math.pow(0.996, dt);
        inert = requestAnimationFrame(step);
      })(last);
    }
    function visibleFace(card) { return card.querySelector(R && R.flipped ? '.face.back' : '.face.front'); }
    function hScrollers(target, face, x, y) {
      var start = target && face.contains(target) ? target : null;
      if (!start && document.elementsFromPoint) {
        var all = document.elementsFromPoint(x, y);
        for (var i = 0; i < all.length; i++) if (face.contains(all[i])) { start = all[i]; break; }
      }
      var out = [];
      for (var q = start || face; q; q = q.parentElement) {
        if (q.scrollWidth > q.clientWidth + 2) {
          var ox = getComputedStyle(q).overflowX;
          if (ox === 'auto' || ox === 'scroll') out.push(q);
        }
        if (q === face) break;
      }
      return out;
    }
    document.addEventListener('pointerdown', function (e) {
      if (!R || busy || R.done) return;
      var card = e.target.closest && e.target.closest('#card');
      if (!card || e.target.closest('a,button')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var wasGliding = !!inert;
      stopInert();
      var face = visibleFace(card);
      D = { face: face, vs: !!(face && face.scrollHeight > face.clientHeight + 2), hs: face ? hScrollers(e.target, face, e.clientX, e.clientY) : [],
        mode: null, el: null, st: 0, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, drag: false, card: card,
        lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0 };
      if (wasGliding) { noClick = true; setTimeout(function () { noClick = false; }, 300); }
    });
    document.addEventListener('pointermove', function (e) {
      if (!D || e.pointerId !== D.id) return;
      var dx = e.clientX - D.x, dy = e.clientY - D.y;
      var now = performance.now(), dt = now - D.lt;
      if (dt > 0) { D.vx = 0.6 * D.vx + 0.4 * ((e.clientX - D.lx) / dt); D.vy = 0.6 * D.vy + 0.4 * ((e.clientY - D.ly) / dt); }
      D.lx = e.clientX; D.ly = e.clientY; D.lt = now;
      if (!D.mode) {
        if (Math.hypot(dx, dy) < 7) return;
        if (Math.abs(dy) > Math.abs(dx) * 0.8) {
          if (D.vs) { D.mode = 'v'; D.el = D.face; D.st = D.face.scrollTop; }
        } else {
          for (var i = 0; i < D.hs.length; i++) {
            var q = D.hs[i], mx = q.scrollWidth - q.clientWidth - 1;
            if ((dx < 0 && q.scrollLeft < mx) || (dx > 0 && q.scrollLeft > 0)) { D.mode = 'h'; D.el = q; D.st = q.scrollLeft; break; }
          }
        }
        if (!D.mode) {
          D.mode = 'drag'; D.drag = true;
          D.card.classList.add('dragging');
          var nx = $('#cardHost .card.nxt'); if (nx) nx.style.transition = 'none';
        }
        try { D.card.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
        D.x0 = e.clientX; D.y0 = e.clientY;
      }
      if (e.cancelable) e.preventDefault();
      if (D.mode === 'v') { D.el.scrollTop = D.st - (e.clientY - D.y0); return; }
      if (D.mode === 'h') { D.el.scrollLeft = D.st - (e.clientX - D.x0); return; }
      D.dx = dx; D.dy = dy;
      if (!raf) raf = requestAnimationFrame(frame);
    });
    function end(e) {
      if (!D || e.pointerId !== D.id) return;
      var d = D; D = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (d.mode === 'v' || d.mode === 'h') {
        noClick = true; setTimeout(function () { noClick = false; }, 120);
        if (e.type === 'pointerup' && performance.now() - d.lt < 80) glide(d.el, d.mode, d.mode === 'v' ? d.vy : d.vx);
        return;
      }
      if (!d.drag) return;
      noClick = true; setTimeout(function () { noClick = false; }, 120);
      var fling = Math.abs(d.vx) > 0.55 && Math.abs(d.dx) > 40 && (d.vx > 0) === (d.dx > 0);
      if (Math.abs(d.dx) > 100 || fling) commit(d.dx > 0 ? 'ok' : 'no', d.dx, d.dy, d.vy);
      else {
        d.card.classList.remove('dragging');
        d.card.style.transform = '';
        hints(d.card, 0);
        var nx = $('#cardHost .card.nxt');
        if (nx) { nx.style.transition = ''; nx.style.transform = ''; }
      }
    }
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }
  function flip() {
    if (!R || !R.list.length) return;
    R.flipped = !R.flipped;
    var c = $('#card');
    if (c) c.classList.toggle('flipped', R.flipped);
  }
  /* ---------- Actions : dossiers, jeux, cartes ---------- */
  function createFolder(parent) {
    UI.askName(parent ? 'Nouveau sous-dossier' : 'Nouveau dossier', 'Nom', '', 'Créer').then(function (name) {
      if (!name) return;
      var f = FC.addFolder(name, parent || null);
      go('#/f/' + f.id);
    });
  }
  function createSet(folder) {
    UI.askName('Nouveau jeu de cartes', 'Nom du jeu', '', 'Créer').then(function (name) {
      if (!name) return;
      var s = FC.addSet(name, folder || null);
      go('#/s/' + s.id);
    });
  }

  function exportSet(id) {
    var s = FC.set(id);
    if (!s) return;
    FC.download(FC.slug(s.title) + '.html', FC.buildSetHTML(s));
    UI.toast('Fichier HTML enregistré.');
  }
  function exportFolder(id) {
    var ids = FC.descendants(id);
    var sets = FC.get().sets.filter(function (s) { return ids.indexOf(s.folder) >= 0; });
    if (!sets.length) { UI.toast('Ce dossier ne contient aucun jeu.'); return; }
    sets.forEach(function (s, i) { setTimeout(function () { FC.download(FC.slug(s.title) + '.html', FC.buildSetHTML(s)); }, i * 450); });
    UI.toast(sets.length > 1 ? sets.length + ' fichiers HTML enregistrés.' : 'Fichier HTML enregistré.');
  }
  function backup() {
    var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    FC.download('flashcards-sauvegarde-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.html', FC.buildLibraryHTML());
    FC.get().lastExport = Date.now();
    FC.touch();
    UI.toast('Sauvegarde enregistrée.');
  }

  /* ---------- Liste des cartes d'un jeu ---------- */
  var CV = { set: null, ch: 'all', q: '', sel: {}, open: {}, max: 60 };
  function cvReset(id) { if (CV.set !== id) { CV = { set: id, ch: 'all', q: '', sel: {}, open: {}, max: 60 }; } }
  function cvCards(set) {
    var rid = FC.recapChapter ? (function () { var r = null; set.chapters.forEach(function (c) { if (FC.isRecapCh(c)) r = c.id; }); return r; })() : null;
    var q = CV.q.trim().toLowerCase();
    return set.cards.filter(function (c) {
      var isR = c.ch === rid;
      if (CV.ch === 'all') { if (isR) return false; }
      else if (CV.ch === '__recap') { if (!isR) return false; }
      else if (c.ch !== CV.ch) return false;
      if (q && (c.f + ' ' + c.b).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function cvPlain(h) { return String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  function cardsView(set) {
    cvReset(set.id);
    var rid = null;
    set.chapters.forEach(function (c) { if (FC.isRecapCh(c)) rid = c.id; });
    var chs = set.chapters.filter(function (c) { return !FC.isRecapCh(c); });
    var nAll = set.cards.filter(function (c) { return c.ch !== rid; }).length;
    var nRec = rid ? set.cards.filter(function (c) { return c.ch === rid; }).length : 0;
    var chip = function (key, label, n) { return '<button type="button" class="chip' + (CV.ch === key ? ' on' : '') + '" data-act="cvFilter" data-ch="' + key + '">' + esc(label) + '<em>' + n + '</em></button>'; };
    var chips = chip('all', 'Toutes', nAll) + chs.map(function (c) { return chip(c.id, c.title, set.cards.filter(function (x) { return x.ch === c.id; }).length); }).join('') + (nRec ? chip('__recap', 'Récap', nRec) : '');
    var list = cvCards(set), ro = CV.ch === '__recap';
    var chName = {};
    set.chapters.forEach(function (c) { chName[c.id] = c.title; });
    var nsel = Object.keys(CV.sel).filter(function (k) { return CV.sel[k]; }).length;
    var rows = list.slice(0, CV.max).map(function (c, i) {
      var on = !!CV.sel[c.id], open = !!CV.open[c.id];
      return '<div class="cvrow' + (on ? ' sel' : '') + (open ? ' open' : '') + '">' +
        (ro ? '<span class="cvn">' + (i + 1) + '</span>' : '<button type="button" class="cvck" data-act="cvSel" data-card="' + c.id + '" role="checkbox" aria-checked="' + on + '" aria-label="Sélectionner">' + (on ? ic('check', 14, 3) : '') + '</button>') +
        '<button type="button" class="cvmain" data-act="cvOpen" data-card="' + c.id + '"><span class="cvq">' + FC.safe(c.f) + '</span>' +
        (CV.ch === 'all' ? '<span class="cvch">' + esc(chName[c.ch] || '') + '</span>' : '') + '</button>' +
        (open ? '<div class="cvans"><div class="cva">' + FC.safe(c.b) + '</div>' + (ro ? '' : '<div class="cvacts"><button type="button" class="btn sm" data-act="cvEdit" data-card="' + c.id + '">' + ic('edit', 14, 2) + '<span>Modifier</span></button><button type="button" class="btn sm" data-act="cvMove1" data-card="' + c.id + '">' + ic('move', 14, 2) + '<span>Déplacer</span></button></div>') + '</div>' : '') + '</div>';
    }).join('');
    var h = '<div class="page cv"><div class="mback"><button type="button" class="backbtn" data-act="openSet" data-id="' + set.id + '">' + ic('chevL', 20, 2.6) + '<span>' + esc(set.title) + '</span></button></div>' +
      '<header class="page-head"><div><h1>Cartes</h1><div class="sub">' + esc(set.title) + ' · ' + FC.plural(list.length, 'carte') + '</div></div>' +
      '<div class="head-actions"><div class="search">' + ic('search', 16, 2.2) + '<input type="search" id="cvq" aria-label="Filtrer" placeholder="Filtrer" autocomplete="off" value="' + esc(CV.q) + '"></div></div></header>' +
      '<div class="chips">' + chips + '</div>' +
      (ro ? '<p class="quiet">Le Récap est en lecture seule ici (retire une carte depuis la carte elle‑même).</p>' : '<div class="cvtools"><button type="button" class="link" data-act="cvAll">Tout sélectionner</button></div>') +
      '<div class="cvlist">' + (rows || '<p class="quiet">Aucune carte.</p>') + '</div>' +
      (list.length > CV.max ? '<button type="button" class="btn block" data-act="cvMore">Afficher plus (' + (list.length - CV.max) + ')</button>' : '') +
      (nsel ? '<div class="cvbar"><span>' + FC.plural(nsel, 'sélectionnée') + '</span><button type="button" class="btn dark sm" data-act="cvMove">' + ic('move', 14, 2) + '<span>Déplacer vers…</span></button><button type="button" class="btn sm danger" data-act="cvDel" aria-label="Supprimer">' + ic('trash', 14, 2) + '</button><button type="button" class="iconbtn" data-act="cvClear" aria-label="Annuler la sélection">' + ic('x', 18) + '</button></div>' : '') + '</div>';
    return h;
  }
  function cvSelect(id) { CV.sel[id] = !CV.sel[id]; if (!CV.sel[id]) delete CV.sel[id]; keepScroll(renderMain); }
  function cvSelectAll() {
    var set = FC.set(route.id), l = cvCards(set), all = l.every(function (c) { return CV.sel[c.id]; });
    l.forEach(function (c) { if (all) delete CV.sel[c.id]; else CV.sel[c.id] = true; });
    keepScroll(renderMain);
  }
  function keepScroll(fn) { var m = $('#main'), y = m ? m.scrollTop : 0; fn(); if (m) m.scrollTop = y; }
  function cvIds() { return Object.keys(CV.sel).filter(function (k) { return CV.sel[k]; }); }
  function cvMove() {
    var set = FC.set(route.id), ids = cvIds();
    if (!set || !ids.length) return;
    var chs = set.chapters.filter(function (c) { return !FC.isRecapCh(c); });
    var body = '<div class="menu">' + chs.map(function (c) {
      return '<button type="button" class="mrow" data-m="ch:' + c.id + '">' + ic('book', 18) + '<span>' + esc(c.title) + '</span></button>';
    }).join('') + '<button type="button" class="mrow" data-m="new">' + ic('plus', 18) + '<span>Nouveau chapitre…</span></button></div>';
    UI.modal({ title: 'Déplacer ' + FC.plural(ids.length, 'carte') + ' vers', body: body, sheet: true }).then(function (a) {
      if (!a) return;
      var done = function (chId) {
        FC.moveCards(set.id, ids, chId);
        CV.sel = {};
        UI.toast(FC.plural(ids.length, 'carte') + ' déplacée' + (ids.length > 1 ? 's' : '') + '.');
      };
      if (a === 'new') UI.askName('Nouveau chapitre', 'Nom', '', 'Créer').then(function (n) { if (n) done(FC.addChapter(set.id, n).id); });
      else if (String(a).indexOf('ch:') === 0) done(String(a).slice(3));
    });
  }
  function cvDelete() {
    var set = FC.set(route.id), ids = cvIds();
    if (!set || !ids.length) return;
    UI.confirm('Supprimer ' + FC.plural(ids.length, 'carte') + ' ?', 'Cette action est définitive.', 'Supprimer', true).then(function (ok) {
      if (!ok) return;
      ids.forEach(function (id) { FC.deleteCard(set.id, id); });
      CV.sel = {};
    });
  }

  function folderMenu(id) {
    var f = FC.folder(id);
    if (!f) return;
    var items = [
      { id: 'rename', label: 'Renommer', icon: 'edit' },
      { id: 'sub', label: 'Nouveau sous-dossier', icon: 'plus' },
      { id: 'set', label: 'Ajouter un jeu', icon: 'cards' },
      { id: 'import', label: 'Importer un HTML ici', icon: 'upload' }
    ];
    if (!f.parent) items.push({ id: 'color', label: 'Changer la couleur', icon: 'palette' });
    if (FC.canShift('folder', id, -1)) items.push({ id: 'prev', label: 'Placer avant le précédent', icon: 'chevL' });
    if (FC.canShift('folder', id, 1)) items.push({ id: 'next', label: 'Placer après le suivant', icon: 'chevR' });
    items.push({ id: 'move', label: 'Déplacer dans un autre dossier', icon: 'move' }, { id: 'export', label: 'Exporter en HTML', icon: 'download' }, { id: 'delete', label: 'Supprimer', icon: 'trash', danger: true });
    UI.menu(f.name, items).then(function (a) {
      if (!a) return;
      if (a === 'rename') UI.askName('Renommer le dossier', 'Nom', f.name).then(function (n) { if (n) FC.renameFolder(id, n); });
      else if (a === 'prev') FC.shiftItem('folder', id, -1);
      else if (a === 'next') FC.shiftItem('folder', id, 1);
      else if (a === 'sub') createFolder(id);
      else if (a === 'set') createSet(id);
      else if (a === 'import') pickFiles(id);
      else if (a === 'color') UI.pickColor(f.color).then(function (c) { if (c) FC.setFolderColor(id, c); });
      else if (a === 'move') UI.chooseFolder('Déplacer « ' + f.name + ' »', f.parent, FC.descendants(id)).then(function (r) {
        if (!r) return;
        var dest = UI.resolvePick(r.pick);
        if (!FC.moveFolder(id, dest)) UI.toast('Déplacement impossible.');
      });
      else if (a === 'export') exportFolder(id);
      else if (a === 'delete') {
        var n = FC.counts(id);
        UI.confirm('Supprimer « ' + f.name + ' » ?', 'Il contient ' + FC.plural(n.sets, 'jeu', 'jeux') + ' et ' + FC.plural(n.cards, 'carte') + '. Cette action est définitive. Pense à exporter avant si besoin.', 'Supprimer', true).then(function (ok) {
          if (!ok) return;
          var parent = f.parent;
          FC.deleteFolder(id);
          if (route.v === 'folder') go(parent ? '#/f/' + parent : '#/');
          else if (route.v === 'set' && !FC.set(route.id)) go('#/');
        });
      }
    });
  }

  function chaptersDialog(setId) {
    var s = FC.set(setId);
    if (!s) return;
    var body = '<div class="menu">' + s.chapters.filter(function (c) { return !FC.isRecapCh(c); }).map(function (c) {
      var n = s.cards.filter(function (x) { return x.ch === c.id; }).length;
      return '<div class="chrow"><span>' + esc(c.title) + '<em>' + FC.plural(n, 'carte') + '</em></span><button type="button" class="iconbtn" data-m="ren:' + c.id + '" aria-label="Renommer ' + esc(c.title) + '">' + ic('edit', 18) + '</button><button type="button" class="iconbtn" data-m="del:' + c.id + '" aria-label="Supprimer ' + esc(c.title) + '">' + ic('trash', 18) + '</button></div>';
    }).join('') + '<button type="button" class="mrow" data-m="add">' + ic('plus', 18) + '<span>Ajouter un chapitre</span></button></div>';
    UI.modal({ title: 'Chapitres de « ' + s.title + ' »', body: body, buttons: [{ id: 'cancel', label: 'Fermer' }] }).then(function (a) {
      if (!a) return;
      var p = String(a).split(':'), act = p[0], cid = p[1];
      if (act === 'add') UI.askName('Nouveau chapitre', 'Nom', '', 'Créer').then(function (n) { if (n) FC.addChapter(setId, n); chaptersDialog(setId); });
      else if (act === 'ren') {
        var ch = s.chapters.filter(function (c) { return c.id === cid; })[0];
        UI.askName('Renommer le chapitre', 'Nom', ch ? ch.title : '').then(function (n) { if (n) FC.renameChapter(setId, cid, n); chaptersDialog(setId); });
      } else if (act === 'del') {
        var ch2 = s.chapters.filter(function (c) { return c.id === cid; })[0];
        var cnt = s.cards.filter(function (x) { return x.ch === cid; }).length;
        UI.confirm('Supprimer le chapitre ?', '« ' + (ch2 ? ch2.title : '') + ' » et ses ' + FC.plural(cnt, 'carte') + ' seront supprimés.', 'Supprimer', true).then(function (ok) {
          if (ok) {
            FC.deleteChapter(setId, cid);
            if (R && R.kind === 'set' && R.tab === cid) go('#/s/' + setId);
          }
          chaptersDialog(setId);
        });
      }
    });
  }

  function setMenu(id) {
    var s = FC.set(id);
    if (!s) return;
    var sitems = [
      { id: 'cardsv', label: 'Parcourir / déplacer les cartes', icon: 'cards' },
      { id: 'rename', label: 'Renommer', icon: 'edit' },
      { id: 'addin', label: 'Importer des cartes dans ce jeu', icon: 'upload' },
      { id: 'srs', label: FC.srsOf(s).on ? 'Suivi activé — réglages' : 'Activer le suivi (rappels)', icon: 'flip' },
      { id: 'chapters', label: 'Gérer les chapitres', icon: 'book' },
      { id: 'move', label: 'Déplacer dans un autre dossier', icon: 'move' },
      { id: 'export', label: 'Exporter en HTML', icon: 'download' },
      { id: 'reset', label: 'Remettre la progression à zéro', icon: 'reset' },
      { id: 'delete', label: 'Supprimer', icon: 'trash', danger: true }
    ];
    if (FC.canShift('set', id, 1)) sitems.splice(2, 0, { id: 'next', label: 'Descendre dans la liste', icon: 'chevR' });
    if (FC.canShift('set', id, -1)) sitems.splice(2, 0, { id: 'prev', label: 'Monter dans la liste', icon: 'chevL' });
    UI.menu(s.title, sitems).then(function (a) {
      if (!a) return;
      if (a === 'cardsv') go('#/c/' + id);
      else if (a === 'prev') FC.shiftItem('set', id, -1);
      else if (a === 'next') FC.shiftItem('set', id, 1);
      else if (a === 'rename') UI.askName('Renommer le jeu', 'Nom', s.title).then(function (n) { if (n) FC.renameSet(id, n); });
      else if (a === 'addin') { pickFiles(s.folder); pickTargetSet = id; }
      else if (a === 'srs') srsDialog(id);
      else if (a === 'chapters') chaptersDialog(id);
      else if (a === 'move') UI.chooseFolder('Déplacer « ' + s.title + ' »', s.folder, null).then(function (r) { if (r) FC.moveSet(id, UI.resolvePick(r.pick)); });
      else if (a === 'export') exportSet(id);
      else if (a === 'reset') { FC.resetProgress(id); UI.toast('Progression remise à zéro.'); }
      else if (a === 'delete') {
        UI.confirm('Supprimer « ' + s.title + ' » ?', 'Les ' + FC.plural(s.cards.length, 'carte') + ' de ce jeu seront supprimées. Cette action est définitive. Pense à exporter avant si besoin.', 'Supprimer', true).then(function (ok) {
          if (!ok) return;
          var folder = s.folder;
          FC.deleteSet(id);
          if (route.v === 'set' && route.id === id) go(folder ? '#/f/' + folder : '#/');
        });
      }
    });
  }

  function editCard(setId, card, defaults) {
    var s = FC.set(setId);
    if (!s) return;
    UI.cardEditor(s, card, defaults).then(function (r) {
      if (!r) return;
      if (r.act === 'delete') {
        UI.confirm('Supprimer cette carte ?', 'Cette action est définitive.', 'Supprimer', true).then(function (ok) { if (ok) FC.deleteCard(setId, card.id); else editCard(setId, card, defaults); });
        return;
      }
      var ch = r.ch;
      if (r.ch === '__new') ch = FC.addChapter(setId, r.newCh).id;
      var star = false, rcid = FC.recapChapter(setId).id;
      if (r.ch === '__recap') ch = rcid;
      var inRecap = ch === rcid;
      var data = { f: r.f, b: r.b, n: r.n, star: inRecap, ch: ch };
      if (card) {
        var of = card.f, ob = card.b;
        FC.updateCard(setId, card.id, data); UI.toast('Carte modifiée.');
        if (!inRecap) { if (r.star) FC.addRecapCopy(setId, data); else FC.removeRecapCopy(setId, of, ob); }
      }
      else {
        var nc = FC.addCard(setId, data);
        if (r.star && !inRecap) FC.addRecapCopy(setId, data);
        UI.toast('Carte ajoutée.');
        if (r.act === 'saveadd') { editCard(setId, null, { ch: inRecap ? '__recap' : ch, star: false }); return; }
        if (R && R.kind === 'set' && R.setId === setId) {
          // se placer sur la carte créée si elle est dans l'onglet courant
          var i = -1;
          entries(FC.set(setId), R.tab).forEach(function (e, k) { if (e.cardId === nc.id) i = k; });
          if (i >= 0) { R.idx = i; R.flipped = false; paintCard(); }
        }
      }
    });
  }

  /* ---------- Import ---------- */
  function pickFiles(folder) {
    pickDefaultFolder = folder || null;
    pickTargetSet = null;
    var inp = $('#file');
    inp.value = '';
    inp.click();
  }
  function doImport(files, defFolder) {
    var target = pickTargetSet; pickTargetSet = null;
    files = Array.prototype.slice.call(files).filter(function (f) { return /\.html?$/i.test(f.name) || /html/.test(f.type); });
    if (!files.length) { UI.toast('Choisis un fichier .html.'); return; }
    var parsed = [], errs = [];
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () { return FC.parseFile(f); }).then(function (p) { parsed.push(p); }, function (e) { errs.push(f.name + ' : ' + ((e && e.message) || 'erreur')); });
    });
    chain.then(function () {
      if (!parsed.length) {
        return UI.modal({ title: 'Import impossible', body: '<p class="msg">' + errs.map(esc).join('<br>') + '</p>', buttons: [{ id: 'ok', label: 'OK', kind: 'primary' }] });
      }
      if (errs.length) UI.toast(errs.length + ' fichier(s) ignoré(s).');
      var tset = target && FC.set(target);
      if (tset && parsed.every(function (p) { return p.kind === 'set'; })) {
        var add = 0, skip = 0;
        parsed.forEach(function (p) { var u = FC.updateSetFromPortable(tset, p.data, 'merge'); add += u.added; skip += u.skipped; });
        UI.toast(FC.plural(add, 'carte ajoutée', 'cartes ajoutées') + (skip ? ' · ' + skip + ' déjà présente(s)' : '') + ' dans « ' + tset.title + ' ».');
        go('#/s/' + target);
        return;
      }
      return UI.importDialog(parsed, defFolder).then(function (r) {
        if (!r) return;
        var hasSet = parsed.some(function (p) { return p.kind === 'set'; });
        var dest = hasSet ? UI.resolvePick(r.pick) : null;
        var added = 0, nSets = 0, merged = 0, last = null;
        parsed.forEach(function (p, pi) {
          if (p.kind === 'set' && r.names && r.names[pi]) { var nd = {}; for (var nk in p.data) nd[nk] = p.data[nk]; nd.title = r.names[pi]; p = { kind: p.kind, data: nd }; }
          if (p.kind === 'library') {
            var o = FC.restoreLibrary(p.data, r.mode);
            nSets += o.sets; merged += o.merged;
            (p.data.sets || []).forEach(function (x) { added += (x.cards || []).length; });
          } else {
            var dup = FC.findDuplicate(p.data.title, dest);
            if (dup && r.mode !== 'both') {
              var u = FC.updateSetFromPortable(dup, p.data, r.mode);
              added += u.added; merged++; last = dup;
            } else {
              var d = {}; for (var k in p.data) d[k] = p.data[k];
              if (dup) d.title = p.data.title + ' (2)';
              last = FC.createSetFromPortable(d, dest);
              added += last.cards.length; nSets++;
            }
          }
        });
        var bits = [];
        if (nSets) bits.push(FC.plural(nSets, 'jeu importé', 'jeux importés'));
        if (merged) bits.push(FC.plural(merged, 'jeu mis à jour', 'jeux mis à jour'));
        UI.toast((bits.join(' · ') || 'Import terminé') + ' · ' + FC.plural(added, 'carte') + '.');
        if (hasSet && !parsed.some(function (p) { return p.kind === 'library'; })) go(dest ? '#/f/' + dest : '#/');
        else go('#/');
      });
    });
  }


  /* ---------- À réviser (jeux avec suivi) ---------- */
  function dueGroups() {
    var g = {}, keys = [];
    FC.get().sets.forEach(function (s) {
      if (!(s.srs && s.srs.on)) return;
      var tf = s.folder ? FC.topFolder(s.folder) : null, k = tf ? tf.id : '_';
      if (!g[k]) { g[k] = { id: k, name: tf ? tf.name : 'Sans dossier', color: tf ? FC.colorOfFolder(tf.id) : FC.color('ardoise'), sets: [] }; keys.push(k); }
      g[k].sets.push(s);
    });
    var ord = FC.children(null).map(function (f) { return f.id; });
    keys.sort(function (a, b) { var ia = ord.indexOf(a), ib = ord.indexOf(b); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); });
    return keys.map(function (k) { return g[k]; });
  }
  function dueQuery(key) {
    var groups = dueGroups(), list = [], title = 'À réviser', crumb = 'Toutes les matières';
    var p = String(key || 'all').split(':');
    if (p[0] === 'e' || p[0] === 'ef') {
      FC.get().sets.forEach(function (s) {
        if (p[0] === 'e' && s.id !== p[1]) return;
        if (p[0] === 'ef') { var tf = s.folder ? FC.topFolder(s.folder) : null; if ((tf ? tf.id : '_') !== p[1]) return; }
        list = list.concat(FC.errorEntries(s));
        if (p[0] === 'e') { title = s.title; crumb = 'Erreurs à refaire'; }
        else { title = tf ? tf.name : 'Sans dossier'; crumb = 'Erreurs à refaire'; }
      });
      return { list: list, title: title, crumb: crumb };
    }
    groups.forEach(function (gr) {
      if (p[0] === 'f' && gr.id !== p[1]) return;
      gr.sets.forEach(function (s) {
        if ((p[0] === 's' || p[0] === 'c') && s.id !== p[1]) return;
        list = list.concat(FC.dueEntries(s, p[0] === 'c' ? p[2] : null));
        if (p[0] === 's') { title = s.title; crumb = gr.name; }
        if (p[0] === 'c') { var cc = s.chapters.filter(function (x) { return x.id === p[2]; })[0]; title = cc ? cc.title : s.title; crumb = s.title; }
      });
      if (p[0] === 'f') { title = gr.name; crumb = 'À réviser'; }
    });
    return { list: list, title: title, crumb: crumb };
  }
  function dueView() {
    var groups = dueGroups(), total = 0;
    groups.forEach(function (gr) { gr.n = 0; gr.e = 0; gr.sets.forEach(function (s) { s.__n = FC.dueEntries(s).length; s.__e = FC.errorEntries(s).length; gr.n += s.__n; gr.e += s.__e; }); total += gr.n; });
    var h = '<div class="page due"><header class="fhead"><div class="fhead-t"><h1>À réviser aujourd’hui</h1><div class="sub">' + (total ? FC.plural(total, 'carte') + ' à revoir' : 'Tout est à jour') + '</div></div>' +
      (total ? '<button type="button" class="btn dark" data-act="dueRun" data-key="all">Tout réviser</button>' : '') + '</header>';
    if (!groups.length) {
      h += '<div class="empty-note">Aucun jeu n’a de suivi pour l’instant.<br>Ouvre un jeu, menu ⋯ → <b>Activer le suivi (rappels)</b>.</div>';
    }
    groups.forEach(function (gr) {
      h += '<section class="dgroup"><div class="dg-h"><span class="dot" style="background:' + gr.color.front + '"></span><h3>' + esc(gr.name) + '</h3><span class="dg-n">' + (gr.n || '✓') + '</span>' +
        (gr.e ? '<button type="button" class="btn sm errb" data-act="dueRun" data-key="ef:' + gr.id + '">' + gr.e + ' erreur' + (gr.e > 1 ? 's' : '') + '</button>' : '') +
        '<button type="button" class="btn sm" data-act="dueRun" data-key="f:' + gr.id + '"' + (gr.n ? '' : ' disabled') + '>Réviser</button></div><div class="dlist">';
      gr.sets.forEach(function (s) {
        var cfg = FC.srsOf(s), nd = FC.nextDue(s);
        var rhythm = cfg.mode === 'fixed' ? 'tous les ' + cfg.every + ' j' : cfg.steps.join(' · ') + ' j';
        var meta = s.__n ? FC.plural(s.__n, 'carte') + ' à réviser' : 'à jour' + (nd !== null ? ' · prochaine ' + (nd === 1 ? 'demain' : 'dans ' + nd + ' j') : '');
        var sub = s.folder ? FC.pathNames(s.folder).slice(1).join(' › ') : '';
        h += '<div class="drow"><button type="button" class="drow-main" data-act="dueRun" data-key="s:' + s.id + '"' + (s.__n ? '' : ' disabled') + '><span class="dt">' + esc(s.title) + '</span>' +
          '<span class="dm">' + esc((sub ? sub + ' · ' : '') + meta) + ' · ' + esc(rhythm) + '</span></button>' +
          (s.__e ? '<button type="button" class="errpill" data-act="dueRun" data-key="e:' + s.id + '" aria-label="Refaire les erreurs">' + s.__e + ' à refaire</button>' : '') +
          '<button type="button" class="kebab flat" data-act="srs" data-id="' + s.id + '" aria-label="Réglages du suivi">' + ic('gear', 16) + '</button></div>';
        var chs = FC.srsChapters(s);
        if (chs.length > 1) {
          var due = FC.dueEntries(s), per = {};
          due.forEach(function (en) { var cd = FC.findCard(s, en.cardId); if (cd) per[cd.ch] = (per[cd.ch] || 0) + 1; });
          chs.forEach(function (ch) {
            var n = per[ch.id] || 0;
            h += '<div class="drow sub"><button type="button" class="drow-main" data-act="dueRun" data-key="c:' + s.id + ':' + ch.id + '"' + (n ? '' : ' disabled') + '><span class="dt">' + esc(ch.title) + '</span><span class="dm">' + (n ? FC.plural(n, 'carte') + ' à réviser' : 'à jour') + '</span></button></div>';
          });
        }
      });
      h += '</div></section>';
    });
    return h + '</div>';
  }
  function srsDialog(setId) {
    var s = FC.set(setId);
    if (!s) return;
    var c = FC.srsOf(s);
    var realCh = s.chapters.filter(function (x) { return !FC.isRecapCh(x); });
    var chBody = realCh.length > 1 ? '<div class="lbl">Chapitres suivis</div><div class="radios" id="srChs">' + realCh.map(function (x) {
      return '<label><input type="checkbox" class="srch" value="' + x.id + '"' + (!c.chs || c.chs.indexOf(x.id) >= 0 ? ' checked' : '') + '><span><b>' + esc(x.title) + '</b></span></label>';
    }).join('') + '</div><p class="hint">Chaque chapitre suivi apparaît comme sa propre session dans « À réviser ».</p>' : '';
    var body = '<label class="chk"><input type="checkbox" id="srOn"' + (c.on ? ' checked' : '') + '><span>Suivre ce jeu <em>(rappels espacés)</em></span></label>' +
      '<div class="lbl">Rythme</div><div class="radios">' +
      '<label><input type="radio" name="srm" value="prog"' + (c.mode !== 'fixed' ? ' checked' : '') + '><span><b>Progressif</b><em>chaque réussite espace davantage la carte</em></span></label>' +
      '<label><input type="radio" name="srm" value="fixed"' + (c.mode === 'fixed' ? ' checked' : '') + '><span><b>Fixe</b><em>la carte revient tous les N jours (citations, vocabulaire…)</em></span></label></div>' +
      '<label class="field"><span>Intervalles progressifs (jours, séparés par des virgules)</span><input type="text" id="srSteps" value="' + esc(c.steps.join(', ')) + '" autocomplete="off"></label>' +
      '<label class="field"><span>Mode fixe : revient tous les (jours)</span><input type="number" id="srEvery" min="1" value="' + c.every + '"></label>' +
      '<label class="field"><span>Nouvelles cartes par jour et par chapitre (0 = toutes)</span><input type="number" id="srNew" min="0" value="' + c.newPerDay + '"></label>' +
      chBody + '<p class="hint">Glisser à droite = je connais, à gauche = erreur (la carte revient demain).</p>';
    UI.modal({
      title: 'Suivi de « ' + s.title + ' »', wide: true, noMobileFocus: true, body: body,
      buttons: [{ id: 'cancel', label: 'Annuler' }, { id: 'ok', label: 'Enregistrer', kind: 'primary' }],
      collect: function (el) {
        var steps = String(UI.$('#srSteps', el).value).split(/[^0-9]+/).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x > 0; });
        var m = UI.$('input[name=srm]:checked', el);
        var boxes = [].slice.call(el.querySelectorAll('.srch')), sel = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
        var chs = boxes.length && sel.length && sel.length < boxes.length ? sel : null;
        return { chs: chs, on: UI.$('#srOn', el).checked, mode: m ? m.value : 'prog', steps: steps.length ? steps : [1, 3, 7, 15, 30], every: Math.max(1, parseInt(UI.$('#srEvery', el).value, 10) || 10), newPerDay: Math.max(0, parseInt(UI.$('#srNew', el).value, 10) || 0) };
      }
    }).then(function (r) {
      if (!r || typeof r !== 'object') return;
      FC.setSrs(setId, r);
      UI.toast(r.on ? 'Suivi activé.' : 'Suivi désactivé.');
    });
  }

  /* ---------- Événements ---------- */
  function onClick(e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.dataset.act, id = t.dataset.id;
    if (t.tagName === 'A') e.preventDefault();
    switch (act) {
      case 'lib': go('#/'); break;
      case 'errors': go('#/errors'); break;
      case 'openFolder': go('#/f/' + id); break;
      case 'openSet': go('#/s/' + id); break;
      case 'toggle': SO[id] = !(SO[id] !== undefined ? SO[id] : !!activeFolders()[id]); renderSide(); break;
      case 'tab': go('#/s/' + R.setId + '/' + t.dataset.tab); break;
      case 'newFolder': createFolder(t.dataset.parent || null); break;
      case 'newSet': createSet(t.dataset.folder || null); break;
      case 'import': pickFiles(t.dataset.folder !== undefined ? (t.dataset.folder || null) : (route.v === 'folder' ? route.id : null)); break;
      case 'folderMenu': folderMenu(id); break;
      case 'setMenu': setMenu(id); break;
      case 'shuffle': toggleShuffle(); break;
      case 'feed': openFeed(); break;
      case 'cardsList': if (R && R.kind === 'set') go('#/c/' + R.setId); break;
      case 'cvFilter': CV.ch = t.dataset.ch; CV.max = 60; renderMain(); break;
      case 'cvMore': CV.max += 60; renderMain(); break;
      case 'cvOpen': CV.open[t.dataset.card] = !CV.open[t.dataset.card]; renderMain(); break;
      case 'cvSel': cvSelect(t.dataset.card); break;
      case 'cvAll': cvSelectAll(); break;
      case 'cvClear': CV.sel = {}; renderMain(); break;
      case 'cvMove': cvMove(); break;
      case 'cvDel': cvDelete(); break;
      case 'cvEdit': editCard(route.id, FC.findCard(FC.set(route.id), t.dataset.card)); break;
      case 'cvMove1': CV.sel = {}; CV.sel[t.dataset.card] = true; cvMove(); break;
      case 'prev': nav(-1); break;
      case 'next': nav(1); break;
      case 'flip': flip(); break;
      case 'due': go('#/due'); break;
      case 'dueRun': go('#/due/' + t.dataset.key); break;
      case 'srs': srsDialog(t.dataset.id); break;
      case 'swNo': commit('no'); break;
      case 'swOk': commit('ok'); break;
      case 'restart': restart(); break;
      case 'redo': redo(); break;
      case 'edit': var cc = cur(); if (cc) editCard(cc.set.id, cc.card); break;
      case 'addCard':
        if (R && R.kind === 'set') {
          var defCh = FC.set(R.setId).chapters.some(function (c) { return c.id === R.tab; }) ? R.tab : null;
          editCard(R.setId, null, { ch: R.tab === 'recap' ? '__recap' : defCh, star: R.tab === 'recap' });
        }
        break;
      case 'resume':
        var l = FC.get().last;
        if (l && FC.set(l.setId)) go('#/s/' + l.setId + '/' + l.tab);
        break;
      case 'searchResult':
        var s = FC.set(t.dataset.set), c = s && FC.findCard(s, t.dataset.card);
        if (s && c) {
          var list = FC.cardsOf(s, c.ch), ix = 0;
          list.forEach(function (x, k) { if (x.id === c.id) ix = k; });
          s.pos[c.ch] = ix;
          go('#/s/' + s.id + '/' + c.ch);
        }
        break;
      case 'backup': backup(); break;
      case 'sync': UI.syncDialog(); break;
      case 'data':
        FC.isPersisted().then(function (p) {
          UI.dataDialog({ persisted: p }).then(function (a) {
            if (a === 'backup') backup();
            else if (a === 'import') pickFiles(route.v === 'folder' ? route.id : null);
            else if (a === 'sync') UI.syncDialog();
            else if (a === 'update') refreshApp();
          });
        });
        break;
      case 'install':
        if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; renderSide(); }
        break;
    }
  }

  FC.VERSION = 'v50';
  function refreshApp() {
    var done = function () { location.reload(); };
    var p = Promise.resolve();
    if ('serviceWorker' in navigator) p = navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); });
    p.then(function () { return window.caches ? caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }) : null; }).then(done, done);
  }

  function onChange() {
    renderSide();
    renderTabbar();
    if (route.v === 'set' || route.v === 'errors' || route.v === 'dueRun') refreshReview();
    else if (route.v === 'lib') {
      if (document.activeElement && document.activeElement.id === 'q') paintLibBody();
      else { renderMain(); }
    } else if (route.v === 'cards') keepScroll(renderMain);
    else renderMain();
  }

  function bind() {
    document.addEventListener('click', onClick);
    document.addEventListener('contextmenu', function (e) {
      var t = e.target.closest('[data-ctx]');
      if (!t) return;
      e.preventDefault();
      if (t.dataset.ctx === 'folderMenu') folderMenu(t.dataset.id);
      else if (t.dataset.ctx === 'setMenu') setMenu(t.dataset.id);
    });
    document.addEventListener('input', function (e) {
      if (e.target.id === 'q') { Q = e.target.value; paintLibBody(); }
      else if (e.target.id === 'cvq') {
        CV.q = e.target.value; CV.max = 60;
        var pos = e.target.selectionStart;
        renderMain();
        var ni = $('#cvq'); if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } }
      }
    });
    /* glisser-déposer (ordinateur) : réordonner dossiers et jeux, ou les ranger dans un dossier de la barre latérale */
    var dragged = null;
    function clearDrop() { $$('.drop-b,.drop-a,.drop-in').forEach(function (n) { n.classList.remove('drop-b', 'drop-a', 'drop-in'); }); }
    document.addEventListener('dragstart', function (e) {
      var t = e.target.closest && e.target.closest('[data-dnd]');
      if (!t) return;
      dragged = { kind: t.dataset.dnd, id: t.dataset.id };
      try { e.dataTransfer.setData('text/plain', t.dataset.id); e.dataTransfer.effectAllowed = 'move'; } catch (x) { /* ignore */ }
      setTimeout(function () { t.classList.add('dragging'); }, 0);
    });
    document.addEventListener('dragend', function () { dragged = null; clearDrop(); $$('.dragging').forEach(function (n) { n.classList.remove('dragging'); }); });
    function sameParent(kind, a, b) {
      if (kind === 'folder') { var x = FC.folder(a), y = FC.folder(b); return x && y && (x.parent || null) === (y.parent || null); }
      var u = FC.set(a), v = FC.set(b); return u && v && (u.folder || null) === (v.folder || null);
    }
    document.addEventListener('dragover', function (e) {
      if (!dragged) return;
      var tgt = e.target.closest && e.target.closest('[data-dnd]');
      if (tgt && tgt.dataset.dnd === dragged.kind && tgt.dataset.id !== dragged.id && sameParent(dragged.kind, dragged.id, tgt.dataset.id)) {
        e.preventDefault(); clearDrop();
        var r = tgt.getBoundingClientRect();
        var after = dragged.kind === 'folder' ? (e.clientX - r.left > r.width / 2) : (e.clientY - r.top > r.height / 2);
        tgt.classList.add(after ? 'drop-a' : 'drop-b');
        return;
      }
      var dz = e.target.closest && e.target.closest('[data-drop="folder"]');
      if (dz && !(dragged.kind === 'folder' && (dz.dataset.id === dragged.id || FC.descendants(dragged.id).indexOf(dz.dataset.id) >= 0))) {
        e.preventDefault(); clearDrop(); dz.classList.add('drop-in');
      }
    });
    document.addEventListener('drop', function (e) {
      if (!dragged) return;
      var d = dragged, tgt = e.target.closest && e.target.closest('[data-dnd]');
      var dz = e.target.closest && e.target.closest('[data-drop="folder"]');
      if (tgt && tgt.dataset.dnd === d.kind && tgt.dataset.id !== d.id && sameParent(d.kind, d.id, tgt.dataset.id)) {
        e.preventDefault();
        var r = tgt.getBoundingClientRect();
        var after = d.kind === 'folder' ? (e.clientX - r.left > r.width / 2) : (e.clientY - r.top > r.height / 2);
        var before = tgt.dataset.id;
        if (after) {
          var sib = d.kind === 'folder' ? FC.children((FC.folder(tgt.dataset.id).parent) || null) : FC.setsIn((FC.set(tgt.dataset.id).folder) || null);
          sib = sib.filter(function (x) { return x.id !== d.id; });
          var k = -1; sib.forEach(function (x, i) { if (x.id === tgt.dataset.id) k = i; });
          before = sib[k + 1] ? sib[k + 1].id : null;
        }
        FC.placeItem(d.kind, d.id, before);
      } else if (dz) {
        e.preventDefault();
        if (d.kind === 'folder') { if (!FC.moveFolder(d.id, dz.dataset.id)) UI.toast('Déplacement impossible.'); }
        else FC.moveSet(d.id, dz.dataset.id);
        SO[dz.dataset.id] = true; renderSide();
      }
      dragged = null; clearDrop();
    });
    document.addEventListener('keydown', function (e) {
      if (UI.modalOpen() || !R) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); commit('no'); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); commit('ok'); }
      else if (e.key === 'ArrowUp' || e.key === 'Backspace') { e.preventDefault(); nav(-1); }
      else if ((e.key === ' ' || e.key === 'Enter') && tag !== 'BUTTON') { e.preventDefault(); flip(); }
    });
    dragBind();
    /* renommer un onglet : double-clic ou appui long (discret) */
    function renameTab(btn) {
      if (!R || R.kind !== 'set' || !btn) return;
      var key = btn.dataset.tab, s = FC.set(R.setId);
      if (key === 'errors') return;
      if (!s) return;
      var tabs = FC.tabsOf(s), t = tabs.filter(function (x) { return x.key === key; })[0];
      if (!t) return;
      UI.askName('Renommer l’onglet', 'Nom', t.title).then(function (n) {
        if (!n || typeof n !== 'string') return;
        if (key === 'recap') FC.renameRecap(s.id, n);
        else FC.renameChapter(s.id, key, n);
      });
    }
    document.addEventListener('dblclick', function (e) { var b = e.target.closest && e.target.closest('.seg[data-tab]'); if (b) { e.preventDefault(); renameTab(b); } });
    var lp = null;
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest && e.target.closest('.seg[data-tab]');
      if (!b || e.pointerType === 'mouse') return;
      clearTimeout(lp);
      lp = setTimeout(function () { lp = null; noClick = true; setTimeout(function () { noClick = false; }, 400); renameTab(b); }, 600);
    });
    ['pointerup', 'pointercancel', 'scroll'].forEach(function (ev) { document.addEventListener(ev, function () { if (lp) { clearTimeout(lp); lp = null; } }, true); });
    $('#file').addEventListener('change', function (e) {
      var files = e.target.files;
      if (files && files.length) doImport(files, pickDefaultFolder);
    });
    /* glisser-déposer un fichier HTML sur la fenêtre */
    window.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      doImport(e.dataTransfer.files, route.v === 'folder' ? route.id : null);
    });
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; renderSide(); });
    FC.onSaveError = function () { UI.toast('Impossible d’enregistrer sur cet appareil. Fais une sauvegarde HTML.'); };
  }

  /* ---------- Démarrage ---------- */
  FC.boot = function () {
    FC.load().then(function () {
      FC.requestPersist();
      FC.seedIfNeeded();
      FC.seedExtras();
      FC.seedFolders();
      FC.on(onChange);
      FC.sync.onStatus(function () { renderSide(); });
      FC.sync.start();
      bind();
      onRoute();
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        var had = !!navigator.serviceWorker.controller, reloaded = false;
        navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && !reloaded) { reloaded = true; location.reload(); } });
        navigator.serviceWorker.register('sw.js').then(function (r) { try { r.update(); } catch (e) {} }).catch(function () { /* hors ligne non disponible */ });
      }
      document.documentElement.classList.add('ready');
    });
  };
  FC._test = { get route() { return route; }, get R() { return R; }, go: go };
})();
