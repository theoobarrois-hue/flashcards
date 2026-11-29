'use strict';
/* Cap Prépa — fiche d'une question : statut, sous-questions a) b) c)… (chacune sa case et sa note), cause et note en LaTeX.
   Page du chapitre : seule la grille est dépliée ; saisie rapide et liste « à retravailler » sont repliées. */
(function(){
 const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
 const L='abcdefghijkl',CODE={good:'g',bad:'b',todo:'t'},STAT={g:'good',b:'bad',t:'todo'},ICON={good:'✓',bad:'↻',todo:'○'};
 const reasonLabel=r=>(REASONS.find(x=>x[0]===r)||[0,''])[1];
 const label=(c,i)=>isFrench(c)?`Axe ${Math.floor(i/4)+1} · argument ${i%4+1}`:`Question ${i+1}`;
 const info=(c,i)=>(c.info&&c.info[i])||{};
 const subsOf=(c,i)=>info(c,i).s||'';
 const subNote=(c,i,j)=>(info(c,i).sn||[])[j]||'';
 const derive=s=>!s?null:[...s].every(x=>x==='g')?'good':s.includes('b')?'bad':'todo';
 const lsG=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v);}catch{return d;}};
 const lsS=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};

 /* ---------- LaTeX ---------- */
 const DELIMS=[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'$',right:'$',display:false},{left:'\\(',right:'\\)',display:false}];
 window.renderMath=function(el){if(!el||typeof renderMathInElement!=='function')return;try{renderMathInElement(el,{delimiters:DELIMS,throwOnError:false,strict:'ignore'});}catch{}};

 /* ---------- fiche ---------- */
 document.body.insertAdjacentHTML('beforeend',`<dialog id="qSheet" class="qsheet" aria-labelledby="qsTitle"><div class="qs-inner"></div></dialog>`);
 const dlg=q('#qSheet');let cur=null; /* {cid,i,j,undoDone} — j=null : question entière */
 const chap=()=>cur&&state.chapters.find(x=>x.id===cur.cid);
 function entry(c,i){c.info=c.info||{};return c.info[i]||(c.info[i]={});}
 function tidy(c,i){const e=c.info&&c.info[i];if(!e)return;
  if(e.sn){e.sn=e.sn.slice(0,(e.s||'').length);while(e.sn.length&&!e.sn[e.sn.length-1])e.sn.pop();if(!e.sn.length)delete e.sn;}
  if(!Object.keys(e).length)delete c.info[i];}
 function remember(c){if(!cur.undoDone){undo=snap(c);cur.undoDone=true;}}
 function save(){persist();render();}
 function applySubs(c,i,s){
  remember(c);const d=derive(s);
  if(d&&d!==c.questions[i])setStatus(c,i,d,{});
  const e=entry(c,i);if(s)e.s=s;else delete e.s;tidy(c,i);save();draw();
 }
 function setMain(c,i,st){
  remember(c);const s=subsOf(c,i);
  if(st!==c.questions[i])setStatus(c,i,st,{});
  if(s)entry(c,i).s=CODE[st].repeat(s.length);
  tidy(c,i);save();draw();
 }
 function setSub(c,i,j,code){const a=[...subsOf(c,i)];a[j]=code;applySubs(c,i,a.join(''));}
 function saveNote(){
  const c=chap(),ta=q('#qsNote');if(!c||!ta)return;const i=cur.i,n=ta.value.trim().slice(0,1000);
  if(cur.j!=null){
   if(subNote(c,i,cur.j)===n)return;remember(c);const e=entry(c,i),sn=(e.sn||[]).slice();while(sn.length<=cur.j)sn.push('');sn[cur.j]=n;e.sn=sn;tidy(c,i);save();return;
  }
  const r=q('#qsReason').value,old=info(c,i);
  if((old.n||'')===n&&(old.r||'')===r)return;
  remember(c);const e=entry(c,i);if(n)e.n=n;else delete e.n;if(r)e.r=r;else delete e.r;tidy(c,i);save();
 }
 function preview(){const p=q('#qsPreview'),t=q('#qsNote').value.trim();p.hidden=!t||!/[$\\]/.test(t);if(!p.hidden){p.textContent=t;renderMath(p);}}
 const seg=(st,names,attr)=>`<div class="qs-seg">${['bad','good','todo'].map(k=>`<button type="button" class="qs-st ${k} ${st===k?'on':''}" ${attr}="${k}"><i>${ICON[k]}</i>${names[k]}</button>`).join('')}</div>`;
 const noteBlock=(title,withReason,ph)=>`<div class="qs-block"><div class="qs-label">${title}</div>
   ${withReason?`<select id="qsReason" aria-label="Cause de l’erreur">${REASONS.map(([v,l])=>`<option value="${v}">${v?l:'Cause ?'}</option>`).join('')}</select>`:''}
   <textarea id="qsNote" rows="3" maxlength="1000" placeholder="${ph}"></textarea>
   <div class="qs-preview" id="qsPreview" hidden></div>
   <p class="qs-hint">LaTeX entre $…$ (ou $$…$$ pour une formule centrée).</p></div>`;
 function draw(){
  const c=chap();if(!c){dlg.close();return;}const i=cur.i,j=cur.j,french=isFrench(c),st=c.questions[i],s=subsOf(c,i),e=info(c,i);
  if(j!=null&&j>=s.length){cur.j=null;return draw();}
  const names={good:french?'Maîtrisé':'Réussie',bad:'À revoir',todo:french?'Non travaillé':'Non tentée'};
  const keepNote=q('#qsNote')&&q('#qsNote').dataset.k===`${i}:${j}`?q('#qsNote').value:null,keepReason=q('#qsReason')?q('#qsReason').value:null;
  let body;
  if(j!=null){
   const sst=STAT[s[j]];
   body=`<div class="qs-head"><div><button type="button" class="qs-up" id="qsUp">← ${label(c,i)} entière</button><h2 id="qsTitle">${label(c,i)} <span class="qs-letter">${L[j]})</span></h2></div><button class="close" id="qsClose" aria-label="Fermer">×</button></div>
   <div class="qs-block"><div class="qs-label">Statut de ${L[j]})</div>${seg(sst,names,'data-subst')}</div>
   ${noteBlock(`Note de ${L[j]})`,false,'Ex. il fallait majorer $|a_n x^n|$…')}
   <div class="qs-foot">${s.length>1?`<div class="qs-nav">${j>0?`<button type="button" class="ghost" data-go="${j-1}">← ${L[j-1]})</button>`:''}${j<s.length-1?`<button type="button" class="ghost" data-go="${j+1}">${L[j+1]}) →</button>`:''}</div>`:''}<button type="button" class="primary" id="qsDone">OK</button></div>`;
  }else{
   body=`<div class="qs-head"><div><span class="qs-chap">${escapeHTML(c.name)}</span><h2 id="qsTitle">${label(c,i)}</h2></div><button class="close" id="qsClose" aria-label="Fermer">×</button></div>
   <div class="qs-block"><div class="qs-label">Statut${s?'<span class="muted"> · calculé à partir des sous-questions</span>':''}</div>${seg(st,names,'data-main')}</div>
   <div class="qs-block"><div class="qs-label">Sous-questions</div>
    ${s?`<div class="qs-subs">${[...s].map((x,k)=>{const n=subNote(c,i,k);return `<div class="qs-sub"><button type="button" class="qs-subopen ${STAT[x]}" data-open="${k}"><b>${L[k]})</b><span class="qs-subst">${ICON[STAT[x]]}</span><span class="qs-subnote">${n?escapeHTML(n):'<em>Ajouter une note</em>'}</span><span class="qs-chev">›</span></button>${k===s.length-1?`<button type="button" class="qs-del" data-del aria-label="Retirer ${L[k]})" title="Retirer ${L[k]})">×</button>`:'<span class="qs-del-sp"></span>'}</div>`;}).join('')}</div>`:'<p class="qs-hint">Aucune. Ajoute a), b)… : chacune aura sa case dans la grille et sa note.</p>'}
    ${s.length<L.length?`<button type="button" class="qs-add" id="qsAdd">＋ Ajouter ${L[s.length]})</button>`:''}</div>
   ${noteBlock(s?'Note sur toute la question':'Note',true,'Ex. oublié que $x \\in E$…')}
   <div class="qs-foot"><button type="button" class="primary" id="qsDone">OK</button></div>`;
  }
  q('.qs-inner').innerHTML=body;
  const ta=q('#qsNote');ta.dataset.k=`${i}:${j}`;ta.value=keepNote!==null?keepNote:(j!=null?subNote(c,i,j):(e.n||''));
  if(q('#qsReason'))q('#qsReason').value=keepReason!==null?keepReason:(e.r||'');
  preview();renderMath(q('.qs-subs'));
  q('#qsClose').onclick=q('#qsDone').onclick=()=>dlg.close();
  q('#qsUp')?.addEventListener('click',()=>go(null));
  qa('[data-go]').forEach(b=>b.onclick=()=>go(Number(b.dataset.go)));
  qa('[data-main]').forEach(b=>b.onclick=()=>setMain(c,i,b.dataset.main));
  qa('[data-subst]').forEach(b=>b.onclick=()=>setSub(c,i,j,CODE[b.dataset.subst]));
  qa('[data-open]').forEach(b=>b.onclick=()=>go(Number(b.dataset.open)));
  q('[data-del]')?.addEventListener('click',()=>applySubs(c,i,subsOf(c,i).slice(0,-1)));
  q('#qsAdd')?.addEventListener('click',()=>{const s0=subsOf(c,i);applySubs(c,i,s0?s0+'t':CODE[st]);});
  ta.oninput=preview;ta.onblur=saveNote;if(q('#qsReason'))q('#qsReason').onchange=saveNote;
 }
 function go(j){saveNote();cur.j=j;draw();dlg.scrollTop=0;}
 dlg.addEventListener('close',()=>{saveNote();const c=cur;cur=null;q('.qs-inner').innerHTML='';if(c){const sel=c.j!=null?`[data-sq="${c.i}"][data-sj="${c.j}"]`:`[data-question="${c.i}"]`;document.querySelector(sel)?.focus({preventScroll:true});}});
 dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
 function openQuestion(cid,i,j=null){if(dlg.open)dlg.close();cur={cid,i,j,undoDone:false};draw();dlg.showModal();q('#qsDone').focus();}
 window.openQuestion=openQuestion;
 window.openPicker=function(btn,c,i){openQuestion(c.id,i);};

 /* ---------- page du chapitre ---------- */
 const fold=lsG('cp-fold',{});
 function makeFold(el,key,title){if(!el||el.closest('details'))return;const d=document.createElement('details');d.className='fold';d.open=!!fold[key];
  d.innerHTML=`<summary>${title}</summary>`;el.parentNode.insertBefore(d,el);d.appendChild(el);
  d.addEventListener('toggle',()=>{fold[key]=d.open;lsS('cp-fold',fold);});}
 function errRow(i,j,title,e){return `<div class="err-row"><div><b>${title}</b>${e.r?`<span class="reason">${escapeHTML(reasonLabel(e.r))}</span>`:''}${e.n?`<p>${escapeHTML(e.n)}</p>`:''}</div><button class="icon-btn" data-errq="${i}"${j!=null?` data-errj="${j}"`:''}>Ouvrir</button></div>`;}
 const baseDetail=renderDetail;
 renderDetail=function(){
  baseDetail.apply(this,arguments);const c=getChapter();if(!c)return;
  /* une case par sous-question : 8a, 8b, 8c… à la place de la case 8 */
  qa('#detail .q[data-question]').forEach(b=>{const i=Number(b.dataset.question),s=subsOf(c,i);if(!s)return;
   const html=[...s].map((x,j)=>{const st=STAT[x],n=subNote(c,i,j);return `<button type="button" class="q q-subcell ${st}${n?' has-note':''}${j===0?' first':''}${j===s.length-1?' last':''}" data-sq="${i}" data-sj="${j}" aria-label="${label(c,i)} ${L[j]}) : ${st==='good'?'réussie':st==='bad'?'à revoir':'non tentée'}"${n?` title="${escapeHTML(n)}"`:''}><span class="q-lab">${i+1}<small>${L[j]}</small></span>${st!=='todo'?`<span class="q-mark" aria-hidden="true">${ICON[st]}</span>`:''}</button>`;}).join('');
   b.insertAdjacentHTML('afterend',html);b.remove();});
  qa('#detail [data-sq]').forEach(b=>b.onclick=()=>openQuestion(c.id,Number(b.dataset.sq),Number(b.dataset.sj)));
  /* liste « à retravailler » : une ligne par sous-question ratée, avec sa note */
  const list=q('#detail .err-list');
  if(list){const rows=[];c.questions.forEach((st,i)=>{if(st!=='bad')return;const e=info(c,i),s=subsOf(c,i);
    if(!s){rows.push(errRow(i,null,label(c,i),e));return;}
    if(e.n||e.r)rows.push(errRow(i,null,label(c,i),e));
    [...s].forEach((x,j)=>{if(x==='b')rows.push(errRow(i,j,`${label(c,i)} <span class="sub-bad">${L[j]})</span>`,{n:subNote(c,i,j)}));});});
   list.innerHTML=rows.join('');
   qa('#detail [data-errq]').forEach(b=>b.onclick=()=>openQuestion(c.id,Number(b.dataset.errq),b.dataset.errj!=null?Number(b.dataset.errj):null));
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
