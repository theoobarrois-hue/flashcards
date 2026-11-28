/* Mode « Fil » : les cartes défilent à la verticale, plein écran, comme sur TikTok. */
(function () {
  'use strict';
  var FC = window.FC, UI = FC.ui;
  var esc = UI.esc;
  var el = null, cleanup = null;

  function inRecap(set, c) {
    var rc = null;
    set.chapters.forEach(function (x) { if (FC.isRecapCh(x)) rc = x; });
    if (!rc) return false;
    return set.cards.some(function (x) { return x.ch === rc.id && x.f === c.f && x.b === c.b; });
  }

  /* list : [{setId, cardId}] ; start : index de départ ; opts.title ; opts.onClose(idx) */
  UI.openFeed = function (list, start, opts) {
    opts = opts || {};
    UI.closeFeed(true);
    var items = [];
    list.forEach(function (e) {
      var s = FC.set(e.setId), c = s && FC.findCard(s, e.cardId);
      if (c) items.push({ setId: s.id, cardId: c.id });
    });
    if (!items.length) return;
    var n = items.length, idx = Math.min(Math.max(start | 0, 0), n - 1), flipped = {}, okSet = {};
    var prevOverflow = document.documentElement.style.overflow;

    el = document.createElement('div');
    el.id = 'feed';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Fil de cartes');
    el.innerHTML =
      '<div class="fd-top"><button type="button" class="fd-x" data-fd="close" aria-label="Fermer le fil">' + UI.ic('x', 20, 2.4) + '</button>' +
      '<div class="fd-mid"><div class="fd-title">' + esc(opts.title || '') + '</div><div class="fd-count" id="fdCount"></div></div><span class="fd-sp"></span></div>' +
      '<div class="fd-prog"><i id="fdBar"></i></div>' +
      '<div class="fd-sc" id="fdSc">' + items.map(function (it, i) {
        return '<section class="fd-i" data-i="' + i + '"></section>';
      }).join('') + '</div>' +
      '<div class="fd-bar"><button type="button" class="fd-b no" data-fd="no" aria-label="Erreur">' + UI.ic('x', 22, 2.6) + '<span>Erreur</span></button>' +
      '<button type="button" class="fd-b star" data-fd="star" aria-label="Ajouter au Récap">' + UI.ic('star', 20, 2.2) + '<span>Récap</span></button>' +
      '<button type="button" class="fd-b ok" data-fd="ok" aria-label="Je connais">' + UI.ic('check', 22, 2.6) + '<span>Je connais</span></button></div>' +
      '<div class="fd-hint" id="fdHint">Glisse vers le haut · touche pour retourner</div>';
    document.body.appendChild(el);
    document.documentElement.style.overflow = 'hidden';

    var sc = el.querySelector('#fdSc'), cnt = el.querySelector('#fdCount'), bar = el.querySelector('#fdBar');
    var nodes = [].slice.call(sc.children), filled = {};

    function entry(i) { var it = items[i], s = FC.set(it.setId), c = s && FC.findCard(s, it.cardId); return c ? { s: s, c: c } : null; }

    function fill(i) {
      if (i < 0 || i >= n || filled[i]) return;
      var e = entry(i), node = nodes[i];
      if (!e) { filled[i] = 1; return; }
      filled[i] = 1;
      var note = e.c.n ? '<div class="note">' + FC.safe(e.c.n) + '</div>' : '';
      node.innerHTML =
        '<div class="fd-card" data-fd="flip" role="button" tabindex="-1">' +
        '<div class="fd-face fd-q"><span class="fd-tag q"><i></i>Question</span><div class="fd-c">' + FC.safe(e.c.f) + '</div></div>' +
        '<div class="fd-face fd-a"><span class="fd-tag a"><i></i>Réponse</span><div class="fd-c">' + FC.safe(e.c.b) + note + '</div></div>' +
        '<span class="fd-badge ok">' + UI.ic('check', 16, 2.8) + 'Je connais</span><span class="fd-badge no">' + UI.ic('x', 16, 2.8) + 'Erreur</span></div>';
      UI.typeset(node);
      paintState(i);
    }
    function paintState(i) {
      var node = nodes[i], e = entry(i);
      if (!node || !e) return;
      node.classList.toggle('flipped', !!flipped[i]);
      node.classList.toggle('is-err', e.s.errors.indexOf(e.c.id) >= 0);
      node.classList.toggle('is-ok', !!okSet[i] && e.s.errors.indexOf(e.c.id) < 0);
    }
    function paintBar() {
      var e = entry(idx);
      cnt.textContent = (idx + 1) + ' / ' + n;
      bar.style.width = ((idx + 1) / n * 100) + '%';
      if (!e) return;
      var err = e.s.errors.indexOf(e.c.id) >= 0;
      el.querySelector('.fd-b.no').classList.toggle('on', err);
      el.querySelector('.fd-b.ok').classList.toggle('on', !!okSet[idx] && !err);
      el.querySelector('.fd-b.star').classList.toggle('on', inRecap(e.s, e.c));
    }
    function near() { for (var k = idx - 1; k <= idx + 2; k++) fill(k); }

    function current() {
      var mid = sc.scrollTop + sc.clientHeight / 2, k = idx;
      if (!(nodes[k] && nodes[k].offsetTop <= mid && nodes[k].offsetTop + nodes[k].offsetHeight > mid)) {
        for (var i = 0; i < n; i++) if (nodes[i].offsetTop <= mid && nodes[i].offsetTop + nodes[i].offsetHeight > mid) { k = i; break; }
      }
      return k;
    }
    var raf = 0, hintGone = false;
    function onScroll() {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var k = current();
        if (k !== idx) {
          idx = k; near(); paintBar();
          var e = entry(idx); if (e) FC.markSeen(e.s.id, e.c.id);
          if (!hintGone) { hintGone = true; var h = el.querySelector('#fdHint'); if (h) h.classList.add('gone'); }
        }
      });
    }
    sc.addEventListener('scroll', onScroll, { passive: true });

    function goTo(i, smooth) {
      i = Math.min(Math.max(i, 0), n - 1);
      var node = nodes[i]; if (!node) return;
      fill(i);
      sc.scrollTo({ top: node.offsetTop, behavior: smooth ? 'smooth' : 'auto' });
    }
    function mark(kind) {
      var e = entry(idx); if (!e) return;
      FC.setError(e.s.id, e.c.id, kind === 'no');
      FC.reviewResult(e.s.id, e.c.id, kind === 'ok');
      FC.markSeen(e.s.id, e.c.id);
      okSet[idx] = kind === 'ok';
      paintState(idx); paintBar();
      if (opts.onMark) opts.onMark(kind, e.s.id, e.c.id);
      var from = idx;
      setTimeout(function () { if (idx === from && from < n - 1) goTo(from + 1, true); }, 380);
    }
    function star() {
      var e = entry(idx); if (!e) return;
      if (inRecap(e.s, e.c)) { FC.removeRecapCopy(e.s.id, e.c.f, e.c.b); if (UI.toast) UI.toast('Retiré du Récap'); }
      else { FC.addRecapCopy(e.s.id, { f: e.c.f, b: e.c.b, n: e.c.n || '' }); if (UI.toast) UI.toast('Ajouté au Récap'); }
      paintBar();
    }
    function flip(i) { flipped[i] = !flipped[i]; paintState(i); }

    el.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-fd]');
      if (!t || ev.target.closest('a')) return;
      var a = t.getAttribute('data-fd');
      if (a === 'close') UI.closeFeed();
      else if (a === 'ok' || a === 'no') mark(a);
      else if (a === 'star') star();
      else if (a === 'flip') { var node = t.closest('.fd-i'); flip(+node.getAttribute('data-i')); }
    });
    function onKey(ev) {
      if (ev.key === 'Escape') { UI.closeFeed(); }
      else if (ev.key === 'ArrowDown' || ev.key === 'PageDown') { ev.preventDefault(); goTo(idx + 1, true); }
      else if (ev.key === 'ArrowUp' || ev.key === 'PageUp') { ev.preventDefault(); goTo(idx - 1, true); }
      else if (ev.key === ' ' || ev.key === 'Enter') { if (!ev.target.closest('button')) { ev.preventDefault(); flip(idx); } }
      else if (ev.key === 'ArrowRight') mark('ok');
      else if (ev.key === 'ArrowLeft') mark('no');
    }
    document.addEventListener('keydown', onKey, true);

    cleanup = function () {
      document.removeEventListener('keydown', onKey, true);
      document.documentElement.style.overflow = prevOverflow;
      if (opts.onClose) opts.onClose(idx);
    };
    near(); paintBar();
    goTo(idx, false);
    var e0 = entry(idx); if (e0) FC.markSeen(e0.s.id, e0.c.id);
    setTimeout(function () { if (el) { var h = el.querySelector('#fdHint'); if (h) h.classList.add('gone'); } }, 4500);
  };

  UI.closeFeed = function (silent) {
    if (!el) return;
    var f = cleanup; cleanup = null;
    el.remove(); el = null;
    if (f) { if (silent) { try { f(); } catch (e) { /* ok */ } } else f(); }
  };
})();
