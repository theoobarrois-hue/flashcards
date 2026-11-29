'use strict';
/* Cap Prépa — fiche d'une question : statut, sous-questions a) b) c)…, cause et note en LaTeX.
   Page du chapitre : seule la grille est dépliée ; saisie rapide et liste « à retravailler » sont repliées. */
(function(){
 const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
 const L='abcdefghijkl',CODE={good:'g',bad:'b',todo:'t'},STAT={g:'good',b:'bad',t:'todo'};
 const reasonLabel=r=>(REASONS.find(x=>x[0]===r)||[0,''])[1];
 const label=(c,i)=>isFrench(c)?`Axe ${Math.floor(i/4)+1} · argument ${i%4+1}`:`Question ${i+1}`;
 const subsOf=(c,i)=>((c.info&&c.info[i]&&c.info[i].s)||'');
 const derive=s=>!s?null:[...s].every(x=>x==='g')?'good':s.includes('b')?'bad':'todo';
 const lsG=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v);}catch{return d;}};
 const lsS=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};

 /* ---------- LaTeX ---------- */
 const DELIMS=[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'$',right:'$',display:false},{left:'\\(',right:'\\)',display:false}];
 window.renderMath=function(el){if(!el||typeof renderMathInElement!=='function')return;try{renderMathInElement(el,{delimiters:DELIMS,throwOnError:false,strict:'ignore'});}catch{}};

 /* ---------- fiche ---------- */
 document.body.insertAdjacentHTML('beforeend',`<dialog id="qSheet" class="qsheet" aria-labelledby="qsTitle"><div class="qs-inner"></div></dialog>`);
 const dlg=q('#qSheet');let cur=null; /* {cid,i,undoDone} */
 const chap=()=>cur&&state.chapters.find(x=>x.id===cur.cid);
 function entry(c,i){c.info=c.info||{};return c.info[i]||(c.info[i]={});}
 function clean(c,i){const e=c.info&&c.info[i];if(e&&!Object.keys(e).length)delete c.info[i];}
 function remember(c){if(!cur.undoDone){undo=snap(c);cur.undoDone=true;}}
 function save(){persist();render();}
 function applySubs(c,i,s){
  remember(c);const d=derive(s);
  if(d&&d!==c.questions[i])setStatus(c,i,d,{});
  const e=entry(c,i);if(s)e.s=s;else delete e.s;clean(c,i);save();draw();
 }
 function setMain(c,i,st){
  remember(c);const s=subsOf(c,i);
  if(st!==c.questions[i])setStatus(c,i,st,{});
  if(s){entry(c,i).s=CODE[st].repeat(s.length);}
  clean(c,i);save();draw();
 }
 function saveNote(){
  const c=chap();if(!c)return;const i=cur.i,ta=q('#qsNote'),rs=q('#qsReason');if(!ta)return;
  const n=ta.value.trim().slice(0,1000),r=rs.value,old=(c.info&&c.info[i])||{};
  if((old.n||'')===n&&(old.r||'')===r)return;
  remember(c);const e=entry(c,i);if(n)e.n=n;else delete e.n;if(r)e.r=r;else delete e.r;clean(c,i);save();
 }
 function preview(){const p=q('#qsPreview'),t=q('#qsNote').value.trim();p.hidden=!t||!/[$\\]/.test(t);if(!p.hidden){p.textContent=t;renderMath(p);}}
 function draw(){
  const c=chap();if(!c){dlg.close();return;}const i=cur.i,french=isFrench(c),st=c.questions[i],s=subsOf(c,i),e=(c.info&&c.info[i])||{};
  const names={good:french?'Maîtrisé':'Réussie',bad:'À revoir',todo:french?'Non travaillé':'Non tentée'};
  const keepNote=q('#qsNote')?q('#qsNote').value:null,keepReason=q('#qsReason')?q('#qsReason').value:null;
  q('.qs-inner').innerHTML=`
  <div class="qs-head"><div><span class="qs-chap">${escapeHTML(c.name)}</span><h2 id="qsTitle">${label(c,i)}</h2></div><button class="close" id="qsClose" aria-label="Fermer">×</button></div>
  <div class="qs-block"><div class="qs-label">Statut${s?'<span class="muted"> · calculé à partir des sous-questions</span>':''}</div>
   <div class="qs-seg">${['bad','good','todo'].map(k=>`<button type="button" class="qs-st ${k} ${st===k?'on':''}" data-main="${k}"><i>${k==='good'?'✓':k==='bad'?'↻':'○'}</i>${names[k]}</button>`).join('')}</div></div>
  <div class="qs-block"><div class="qs-label">Sous-questions</div>
   ${s?`<div class="qs-subs">${[...s].map((x,j)=>`<div class="qs-sub"><b>${L[j]})</b><div class="qs-mini">${['b','g','t'].map(k=>`<button type="button" class="${STAT[k]} ${x===k?'on':''}" data-sub="${j}" data-v="${k}" aria-label="${L[j]}) ${names[STAT[k]]}" title="${names[STAT[k]]}">${k==='g'?'✓':k==='b'?'↻':'○'}</button>`).join('')}</div>${j===s.length-1?`<button type="button" class="qs-del" data-del aria-label="Retirer ${L[j]})" title="Retirer ${L[j]})">×</button>`:'<span class="qs-del-sp"></span>'}</div>`).join('')}</div>`:'<p class="qs-hint">Aucune. Ajoute a), b)… si la question en a plusieurs.</p>'}
   ${s.length<L.length?`<button type="button" class="qs-add" id="qsAdd">＋ Ajouter ${L[s.length]})</button>`:''}</div>
  <div class="qs-block"><div class="qs-label">Note</div>
   <select id="qsReason" aria-label="Cause de l’erreur">${REASONS.map(([v,l])=>`<option value="${v}">${v?l:'Cause ?'}</option>`).join('')}</select>
   <textarea id="qsNote" rows="3" maxlength="1000" placeholder="Ex. oublié que $x \\in E$, signe de $\\int_0^1 f$…"></textarea>
   <div class="qs-preview" id="qsPreview" hidden></div>
   <p class="qs-hint">LaTeX entre $…$ (ou $$…$$ pour une formule centrée).</p></div>
  <div class="qs-foot"><button type="button" class="primary" id="qsDone">OK</button></div>`;
  q('#qsReason').value=keepReason!==null?keepReason:(e.r||'');q('#qsNote').value=keepNote!==null?keepNote:(e.n||'');preview();
  q('#qsClose').onclick=q('#qsDone').onclick=()=>dlg.close();
  qa('[data-main]').forEach(b=>b.onclick=()=>setMain(c,i,b.dataset.main));
  qa('[data-sub]').forEach(b=>b.onclick=()=>{const a=[...subsOf(c,i)];a[Number(b.dataset.sub)]=b.dataset.v;applySubs(c,i,a.join(''));});
  q('[data-del]')?.addEventListener('click',()=>applySubs(c,i,subsOf(c,i).slice(0,-1)));
  q('#qsAdd')?.addEventListener('click',()=>{const s0=subsOf(c,i);applySubs(c,i,s0?s0+'t':CODE[st]);});
  q('#qsNote').oninput=preview;q('#qsNote').onblur=saveNote;q('#qsReason').onchange=saveNote;
 }
 dlg.addEventListener('close',()=>{saveNote();const i=cur&&cur.i;cur=null;q('.qs-inner').innerHTML='';if(i!=null)document.querySelector(`[data-question="${i}"]`)?.focus({preventScroll:true});});
 dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
 function openQuestion(cid,i){if(dlg.open)dlg.close();cur={cid,i,undoDone:false};draw();dlg.showModal();q('#qsDone').focus();}
 window.openQuestion=openQuestion;
 window.openPicker=function(btn,c,i){openQuestion(c.id,i);};

 /* ---------- page du chapitre ---------- */
 const fold=lsG('cp-fold',{});
 function makeFold(el,key,title){if(!el||el.closest('details'))return;const d=document.createElement('details');d.className='fold';d.open=!!fold[key];
  d.innerHTML=`<summary>${title}</summary>`;el.parentNode.insertBefore(d,el);d.appendChild(el);
  d.addEventListener('toggle',()=>{fold[key]=d.open;lsS('cp-fold',fold);});}
 const baseDetail=renderDetail;
 renderDetail=function(){
  baseDetail.apply(this,arguments);const c=getChapter();if(!c)return;
  /* marqueurs de sous-questions sur la grille */
  qa('#detail .q[data-question]').forEach(b=>{const s=subsOf(c,Number(b.dataset.question));if(!s)return;
   b.insertAdjacentHTML('beforeend',`<span class="q-subs" aria-hidden="true">${[...s].map(x=>`<i class="${STAT[x]}"></i>`).join('')}</span>`);
   b.setAttribute('aria-label',b.getAttribute('aria-label')+`, ${s.length} sous-questions`);});
  /* liste « à retravailler » : sous-questions + LaTeX */
  const list=q('#detail .err-list');
  if(list){list.querySelector('h3')?.remove();
   qa('#detail .err-row').forEach(row=>{const b=row.querySelector('[data-note]');if(!b)return;const i=Number(b.dataset.note),s=subsOf(c,i);
    b.onclick=()=>openQuestion(c.id,i);b.textContent='Ouvrir';
    if(s&&s.includes('b'))row.querySelector('b')?.insertAdjacentHTML('afterend',`<span class="sub-bad">${[...s].map((x,j)=>x==='b'?L[j]+')':'').filter(Boolean).join(' ')}</span>`);});
   renderMath(list);
   const n=c.questions.filter(x=>x==='bad').length;makeFold(list,'err',`À retravailler <span class="muted">${n}</span>`);}
  makeFold(q('#quickForm'),'quick','Saisie rapide <span class="muted">plusieurs numéros d’un coup</span>');
  const qh=q('#quickForm h3');if(qh)qh.remove();
 };
 /* mobile : pas d'onglets de matières, tous les chapitres rangés par matière */
 const small=()=>matchMedia('(max-width:760px)').matches;
 if(small()&&!reviewOnly)subjectFilter='Tous';
 document.getElementById('mobileStudy')?.addEventListener('click',()=>{if(small()){subjectFilter='Tous';reviewOnly=false;groupFilter=null;render();}});
 render();
})();
