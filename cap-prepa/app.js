'use strict';
const $=s=>document.querySelector(s), KEY='cap-prepa-v1', NATIVE=!!(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.save), labels={todo:'Non tentée',good:'Réussie',bad:'À retravailler'};
let state={version:1,chapters:[]},selected=null,subjectFilter='Tous',reviewOnly=false,questionFilter='all',editing=null,undo=null,toastTimer,quickAxis=1,pendingDelete=null,deletedChapter=null;
const subjects=['Maths','Physique','Chimie','Français','Autre'];
const isFrench=c=>c?.subject==='Français';
const units=c=>isFrench(c)?`${c.total/4} axes · ${c.total} arguments`:`${c.total} questions`;
const statusLabels=c=>isFrench(c)?{todo:'Non travaillé',good:'Maîtrisé',bad:'À retravailler'}:labels;
const lsGet=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v===null||v===undefined?d:v;}catch(e){return d;}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
let groupFilter=null,showArchived=lsGet('cp-archived',false);const collapsed=new Set(lsGet('cp-collapsed',[])),opened=new Set(lsGet('cp-opened',[]));
const live=()=>state.chapters.filter(c=>!c.archived);
const subjClass={Maths:'maths',Physique:'physics',Chimie:'chem',Français:'french',Autre:'other'};
const STEPS=[3,7,21],REASONS=[['','Cause ?'],['calcul','Calcul'],['methode','Méthode'],['cours','Cours'],['comprehension','Compréhension'],['temps','Temps'],['autre','Autre']];
const today=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/864e5);
const snap=c=>({id:c.id,questions:[...c.questions],info:JSON.stringify(c.info||{}),touched:c.touched});
function restore(c,u){c.questions=u.questions;c.info=JSON.parse(u.info);if(u.touched===undefined)delete c.touched;else c.touched=u.touched;}
function setStatus(c,i,s,o={}){const old=c.questions[i],t=today();c.questions[i]=s;c.touched=t;c.info=c.info||{};const e=c.info[i]||(c.info[i]={});
 if(s==='bad'){e.t=t;e.k=0;e.due=t+STEPS[0];if(o.reason!==undefined&&o.reason!=='')e.r=o.reason;if(o.note)e.n=o.note;}
 else if(s==='good'){e.t=t;if(old==='bad'){e.k=1;e.due=t+STEPS[1];}else if(old==='todo'){delete e.k;delete e.due;}}
 else{delete e.due;delete e.k;delete e.t;}
 if(!Object.keys(e).length)delete c.info[i];}
function trimInfo(c,reset){if(reset){c.info={};delete c.touched;return;}for(const k of Object.keys(c.info||{}))if(Number(k)>=c.total)delete c.info[k];}
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function warn(s){$('#storageWarning').hidden=false;$('#storageWarning').textContent=s;$('#saveState').textContent='Sauvegarde indisponible';}
try{const raw=NATIVE?window.capPrepaInitialData:localStorage.getItem(KEY);if(raw)state=CP.validate(JSON.parse(raw));}catch(e){warn('La sauvegarde locale ne peut pas être chargée. Elle ne sera pas écrasée sans modification de ta part. Tu peux importer une sauvegarde JSON.');}
selected=state.chapters[0]?.id;
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4000);}
function persist(){try{if(NATIVE){$('#saveState').textContent='Enregistrement…';window.webkit.messageHandlers.save.postMessage(JSON.stringify(state));}else{localStorage.setItem(KEY,JSON.stringify(state));$('#saveState').textContent='Enregistré sur cet appareil';}return true;}catch(e){warn('L’enregistrement sur cet appareil a échoué. Exporte une copie.');return false;}}
/* Choix direct du statut d'une question (réussie / à revoir / non tentée) */
function closePicker(){const p=document.getElementById('qpick');if(p)p.remove();document.removeEventListener('pointerdown',pickOutside,true);document.removeEventListener('keydown',pickKey,true);}
function pickOutside(e){const p=document.getElementById('qpick');if(p&&!p.contains(e.target))closePicker();}
function pickKey(e){if(e.key==='Escape')closePicker();}
function openPicker(btn,c,i){
 closePicker();const french=isFrench(c),cur=c.questions[i];
 const title=french?`Axe ${Math.floor(i/4)+1} · argument ${i%4+1}`:`Question ${i+1}`;
 const opts=[['bad','↻','À revoir',french?'À retravailler':'À retravailler'],['good','✓',french?'Maîtrisé':'Réussie',''],['todo','○',french?'Non travaillé':'Non tentée','']];
 const p=document.createElement('div');p.id='qpick';p.setAttribute('role','dialog');p.setAttribute('aria-label',title);
 p.innerHTML=`<div class="qp-title">${title}</div>`+opts.map(([k,ic,l])=>`<button type="button" class="qp-opt ${k} ${cur===k?'on':''}" data-s="${k}"><span class="qp-ic">${ic}</span>${l}${cur===k?'<span class="qp-on">actuel</span>':''}</button>`).join('');
 document.body.appendChild(p);
 const r=btn.getBoundingClientRect(),w=p.offsetWidth,h=p.offsetHeight;
 let x=Math.min(Math.max(8,r.left+r.width/2-w/2),innerWidth-w-8),y=r.bottom+6;if(y+h>innerHeight-8)y=Math.max(8,r.top-h-6);
 p.style.left=x+'px';p.style.top=y+'px';
 p.onclick=e=>{const o=e.target.closest('[data-s]');if(!o)return;const st=o.dataset.s;closePicker();if(st!==cur){undo=snap(c);setStatus(c,i,st);commit('Statut enregistré.',true);}document.querySelector(`[data-question="${i}"]`)?.focus({preventScroll:true});};
 setTimeout(()=>{document.addEventListener('pointerdown',pickOutside,true);document.addEventListener('keydown',pickKey,true);},0);
 p.querySelector('.on,.qp-opt')?.focus();
}
function commit(message,quiet=false){const previous=selected,scroll=$('.questions')?.scrollTop||0;const saved=persist();render();if(previous===selected&&$('.questions'))$('.questions').scrollTop=scroll;if(!quiet||!saved)toast(message+(saved?'':' · sauvegarde locale impossible'));}
function getChapter(){return state.chapters.find(c=>c.id===selected);}
function bar(c){const n=CP.counts(c);return `<div class="bar" aria-label="${n.good} validés, ${n.bad} à retravailler, ${n.todo} non travaillés"><i style="width:${n.good/c.total*100}%"></i><i class="bad" style="width:${n.bad/c.total*100}%"></i></div>`;}
function redoList(c){const idx=[];c.questions.forEach((s,i)=>{if(s==='bad')idx.push(i);});if(isFrench(c)){const ax=[...new Set(idx.map(i=>Math.floor(i/4)+1))];return (ax.length>1?'Axes ':'Axe ')+ax.slice(0,8).join(', ')+(ax.length>8?' …':'');}const nums=idx.map(i=>i+1);return (nums.length>1?'Questions ':'Question ')+nums.slice(0,10).join(', ')+(nums.length>10?` … +${nums.length-10}`:'');}
function groupedList(visible,card){
 const search=$('#search').value.trim(),multi=subjectFilter==='Tous';let html='';
 const pinned=search?[]:visible.filter(c=>c.pinned&&!c.archived);
 if(pinned.length)html+=`<section class="chapter-group"><h3 class="group-label"><i class="pin">★</i>Épinglés<span>${pinned.length}</span></h3>${pinned.map(card).join('')}</section>`;
 const rest=visible.filter(c=>!pinned.includes(c));
 for(const subject of subjects){
  const list=rest.filter(c=>c.subject===subject);if(!list.length)continue;
  const loose=list.filter(c=>!c.group),names=[...new Set(list.filter(c=>c.group).map(c=>c.group))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true}));
  html+=`<section class="chapter-group">${multi?`<h3 class="group-label"><i class="sdot ${subjClass[subject]}"></i>${subject}<span>${list.length}</span></h3>`:''}${loose.map(card).join('')}`;
  for(const g of names){const items=list.filter(c=>c.group===g),key=subject+'/'+g,open=!!search||opened.has(key)||items.some(c=>c.id===selected&&document.body.classList.contains('m-detail')),t=sumOf(items);
   html+=`<div class="folder ${open?'open':''}"><button class="folder-head" data-folder="${escapeHTML(key)}" aria-expanded="${open}"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><b>${escapeHTML(g)}</b><span class="folder-meta">${plural(items.length,'chapitre')} · ${pctOf(t)} %</span></button><div class="folder-body" ${open?'':'hidden'}>${items.map(card).join('')}</div></div>`;}
  html+='</section>';}
 return html;}
function render(){const total=live().reduce((a,c)=>{const n=CP.counts(c);a.total+=c.total;for(const s of ['good','bad','todo'])a[s]+=n[s];return a;},{total:0,good:0,bad:0,todo:0});const pct=total.total?Math.round(100*total.good/total.total):0;
renderStats();
$('#navCount').textContent=total.bad;$('#allCount').textContent=live().length;
$('#allNav').classList.toggle('active',!reviewOnly&&subjectFilter==='Tous');$('#reviewNav').classList.toggle('active',reviewOnly);
const view=reviewOnly?'À retravailler':subjectFilter==='Tous'?'Tous les chapitres':subjectFilter+(groupFilter?' › '+groupFilter:'');
$('#viewTitle').textContent=view;$('#breadcrumb').textContent='Entraînement / '+view;
for(const [subject,id] of [['Maths','mathsCount'],['Physique','physicsCount'],['Chimie','chemCount'],['Français','frenchCount'],['Autre','otherCount']])$('#'+id).textContent=live().filter(c=>c.subject===subject).length;
document.querySelectorAll('[data-subject]').forEach(b=>b.classList.toggle('active',!reviewOnly&&b.dataset.subject===subjectFilter&&!groupFilter));
 document.querySelectorAll('.tree').forEach(t=>t.remove());
 if(!reviewOnly&&subjectFilter!=='Tous'){const btn=document.querySelector(`[data-subject="${subjectFilter}"]`),inSub=live().filter(c=>c.subject===subjectFilter),gs=[...new Set(inSub.filter(c=>c.group).map(c=>c.group))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true}));
  if(gs.length&&btn){btn.classList.toggle('active',!groupFilter);btn.insertAdjacentHTML('afterend',`<div class="tree">${gs.map(g=>`<button class="tree-item ${groupFilter===g?'active':''}" data-tree-group="${escapeHTML(g)}"><span>${escapeHTML(g)}</span><b>${inSub.filter(c=>c.group===g).length}</b></button>`).join('')}</div>`);
   document.querySelectorAll('[data-tree-group]').forEach(b=>b.onclick=()=>{groupFilter=groupFilter===b.dataset.treeGroup?null:b.dataset.treeGroup;questionFilter='all';render();});}}
document.querySelectorAll('nav .nav').forEach(b=>b.setAttribute('aria-pressed',b.classList.contains('active')));
const query=$('#search').value.trim().toLocaleLowerCase('fr');
const visible=state.chapters.filter(c=>(subjectFilter==='Tous'||c.subject===subjectFilter)&&(!groupFilter||c.group===groupFilter)&&(showArchived||!c.archived)&&(!reviewOnly||CP.counts(c).bad>0)&&(c.name+' '+(c.group||'')).toLocaleLowerCase('fr').includes(query));
const sort=$('#sort').value;
visible.sort((a,b)=>sort==='review'?CP.counts(b).bad-CP.counts(a).bad||a.name.localeCompare(b.name,'fr',{numeric:true}):sort==='stale'?(a.touched??-1)-(b.touched??-1)||a.name.localeCompare(b.name,'fr',{numeric:true}):sort==='progress'?CP.counts(a).good/a.total-CP.counts(b).good/b.total||a.name.localeCompare(b.name,'fr',{numeric:true}):a.name.localeCompare(b.name,'fr',{numeric:true}));
if(!visible.some(c=>c.id===selected))selected=visible[0]?.id;
$('#chapterCount').textContent=visible.length;
const card=c=>{const n=CP.counts(c);return `<button class="chapter ${selected===c.id?'selected':''}" data-s="${subjClass[c.subject]}" data-id="${escapeHTML(c.id)}" aria-pressed="${selected===c.id}"><div class="card-title"><h3>${c.pinned?'<i class="pin" aria-label="Épinglé">★</i>':''}${escapeHTML(c.name)}${c.archived?' <span class="arch-tag">Archivé</span>':''}</h3><span aria-hidden="true">›</span></div><div class="progress-label"><span>${units(c)}</span><b>${Math.round(n.good/c.total*100)} %</b></div>${bar(c)}<div class="card-foot"><span class="good-text">✓ ${n.good}</span><span class="bad-text">↻ ${n.bad}</span><span>○ ${n.todo}</span></div>${reviewOnly&&n.bad?`<div class="redo">↻ ${redoList(c)}</div>`:''}</button>`;};
$('#chapters').innerHTML=visible.length?(sort==='name'?groupedList(visible,card):visible.map(c=>`<div class="sorted-chapter"><span class="sort-subject">${c.subject}</span>${card(c)}</div>`).join('')):`<div class="empty"><h3>${reviewOnly?'Aucun chapitre à retravailler':query?'Aucun résultat':subjectFilter!=='Tous'?'Aucun chapitre en '+subjectFilter:'Aucun chapitre'}</h3>${state.chapters.length?'':'<button class="secondary" id="emptyExamples">Ajouter les exemples</button>'}</div>`;
$('#emptyExamples')?.addEventListener('click',examples);
 const nArch=state.chapters.filter(c=>c.archived&&(subjectFilter==='Tous'||c.subject===subjectFilter)).length;
 if(nArch||showArchived){$('#chapters').insertAdjacentHTML('beforeend',`<button class="archive-toggle" id="archToggle">${showArchived?'Masquer':'Afficher'} les archivés (${nArch})</button>`);$('#archToggle').onclick=()=>{showArchived=!showArchived;lsSet('cp-archived',showArchived);render();};}
 document.querySelectorAll('[data-folder]').forEach(b=>b.onclick=()=>{const k=b.dataset.folder,open=b.getAttribute('aria-expanded')==='true';open?opened.delete(k):opened.add(k);lsSet('cp-opened',[...opened]);b.setAttribute('aria-expanded',String(!open));b.parentElement.classList.toggle('open',!open);b.nextElementSibling.hidden=open;});
document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{selected=b.dataset.id;quickAxis=1;questionFilter=reviewOnly?'bad':'all';listScroll=window.scrollY;document.body.classList.add('m-detail');render();lsSet('cp-last',selected);window.scrollTo(0,0);});renderDetail();renderHome();}
function sumOf(list){return list.reduce((a,c)=>{const n=CP.counts(c);a.total+=c.total;a.good+=n.good;a.bad+=n.bad;a.todo+=n.todo;return a;},{total:0,good:0,bad:0,todo:0});}
const pctOf=t=>t.total?Math.round(100*t.good/t.total):0;
const barOf=t=>t.total?`<div class="bar mini"><i style="width:${t.good/t.total*100}%"></i><i class="bad" style="width:${t.bad/t.total*100}%"></i></div>`:'<div class="bar mini"></div>';
const plural=(n,w)=>`${n} ${w}${n>1?'s':''}`;
function renderStats(){
 const scoped=live().filter(c=>(subjectFilter==='Tous'||c.subject===subjectFilter)&&(!groupFilter||c.group===groupFilter)&&(!reviewOnly||CP.counts(c).bad>0)),t=sumOf(scoped),el=$('#stats'),empty=!scoped.length;
 const tile=(cls,label,value,note,extra='')=>`<article class="stat ${cls}"><div class="stat-label">${label}</div><div class="stat-value">${value}</div>${extra}<div class="stat-note">${note}</div></article>`;
 const french=subjectFilter==='Français'&&!reviewOnly,word=french?'arguments':subjectFilter==='Tous'||reviewOnly?'éléments':'questions';
 $('#overall').textContent=`${t.good+t.bad} / ${t.total} ${word} travaillé${word==='questions'?'e':''}s`+(subjectFilter==='Tous'&&!reviewOnly?'':' · '+(reviewOnly?'à retravailler':subjectFilter));
 if(reviewOnly){
  el.className='stats';
  el.innerHTML=tile('stat-bad','À retravailler',empty?'—':t.bad,empty?'':`${word} à refaire`)+tile('','Chapitres concernés',empty?'—':scoped.length,'')+tile('','Progression de ces chapitres',empty?'—':pctOf(t)+' %',empty?'':`${t.good} / ${t.total} validés`,barOf(t));
 }else if(subjectFilter==='Tous'){
  const g=sumOf(live());
  el.className='stats overview';
  el.innerHTML=tile('stat-main','Progression globale',live().length?pctOf(g)+' %':'—',live().length?`${g.good} / ${g.total} validés · ${g.bad} à retravailler`:'Aucun chapitre pour l’instant',barOf(g))+['Maths','Physique','Chimie','Français'].map(sub=>{const l=live().filter(c=>c.subject===sub),x=sumOf(l);return `<button class="stat stat-subject" data-stat-subject="${sub}"><div class="stat-label">${sub}</div><div class="stat-value">${l.length?pctOf(x)+' %':'—'}</div>${barOf(x)}<div class="stat-note">${l.length?plural(l.length,'chapitre')+(x.bad?` · ${x.bad} à refaire`:''):'Aucun chapitre'}</div></button>`;}).join('');
  document.querySelectorAll('[data-stat-subject]').forEach(b=>b.onclick=()=>setView(b.dataset.statSubject));
 }else{
  el.className='stats';
  el.innerHTML=tile('',`Progression · ${subjectFilter}`,empty?'—':pctOf(t)+' %',empty?'':`${t.good} / ${t.total} ${french?'arguments maîtrisés':'questions réussies'}`,barOf(t))+tile('stat-good',french?'Maîtrisés':'Réussies',empty?'—':t.good,'')+tile('stat-bad','À retravailler',empty?'—':t.bad,'')+tile('',french?'Non travaillés':'Non tentées',empty?'—':t.todo,'');
 }
}
let listScroll=0;
function closeChapter(){document.body.classList.remove('m-detail');render();window.scrollTo(0,listScroll);}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('m-detail')&&!document.querySelector('dialog[open]')&&!document.getElementById('qpick')&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||''))closeChapter();});
function renderDetail(){
 const c=getChapter();if(!c){const sub=subjectFilter!=='Tous'?subjectFilter:'',q=$('#search').value.trim();
  $('#detail').innerHTML=q?'<div class="empty-state"><h3>Aucun résultat</h3><p>Aucun chapitre ne correspond à cette recherche.</p></div>':reviewOnly?'<div class="empty-state"><h3>Rien à retravailler</h3><p>Aucune question n’est marquée « à retravailler ». Dès que tu en signales, elles apparaissent ici, chapitre par chapitre.</p></div>':`<div class="empty-state"><h3>${sub?'Aucun chapitre en '+sub:'Commence ton suivi'}</h3><p>${sub==='Français'?'Ajoute un thème ou une œuvre : chaque axe compte 4 arguments.':'Ajoute un chapitre et son nombre de questions, puis note ce que tu as tenté.'}</p><button class="primary" id="emptyAdd">＋ Ajouter un chapitre${sub?' de '+sub:''}</button></div>`;
  $('#emptyAdd')?.addEventListener('click',()=>openForm());return;}
 const n=CP.counts(c), french=isFrench(c), sl=statusLabels(c);quickAxis=Math.min(quickAxis,french?c.total/4:1);
 const cell=(s,i)=>`<button class="q ${s}" data-question="${i}" title="${french?`Axe ${Math.floor(i/4)+1}, argument ${i%4+1}`:`Question ${i+1}`} · ${sl[s]}" aria-label="${french?`Axe ${Math.floor(i/4)+1}, argument ${i%4+1}`:`Question ${i+1}`}, ${sl[s]}">${french?`<span class="arg-label">Argument</span>${i%4+1}`:i+1}<span class="q-mark" aria-hidden="true">${s==='good'?'✓':s==='bad'?'↻':''}</span></button>`;
 let grid='';
 if(french){for(let axis=0;axis<c.total/4;axis++){const values=c.questions.slice(axis*4,axis*4+4);if(questionFilter!=='all'&&!values.includes(questionFilter))continue;grid+=`<section class="axis-block"><div class="axis-heading"><h3>Axe ${axis+1}</h3><span>${values.filter(s=>s==='good').length} / 4 maîtrisés</span></div><div class="axis-arguments">${values.map((s,j)=>questionFilter==='all'||questionFilter===s?cell(s,axis*4+j):`<div class="arg-placeholder" aria-label="Argument ${j+1} masqué par le filtre">${j+1}</div>`).join('')}</div></section>`;}}
 else grid=c.questions.map((s,i)=>questionFilter==='all'||questionFilter===s?cell(s,i):'').join('');
 $('#detail').innerHTML=`<button class="back-list" id="backList">← Liste des chapitres</button><div class="detail-top"><div class="detail-id"><span class="badge ${subjClass[c.subject]}">${c.subject}</span>${c.group?`<span class="crumb">${escapeHTML(c.group)}</span>`:''}</div><div class="detail-actions"><button class="icon-btn" id="pinBtn" aria-pressed="${!!c.pinned}">${c.pinned?'★ Épinglé':'☆ Épingler'}</button><button class="icon-btn" id="editBtn">Modifier</button><button class="icon-btn" id="archBtn">${c.archived?'Désarchiver':'Archiver'}</button><button class="icon-btn" id="deleteBtn">Supprimer</button></div></div><h2>${escapeHTML(c.name)}</h2><div class="chapter-summary">${units(c)} <span>·</span> ${Math.round(n.good/c.total*100)} % ${french?'maîtrisés':'réussies'}</div>
 <div class="page-stats"><div class="ps ps-main"><span>Progression</span><b>${Math.round(n.good/c.total*100)} %</b>${bar(c)}</div><div class="ps good"><span>${french?'Maîtrisés':'Réussies'}</span><b>${n.good}</b></div><div class="ps bad"><span>À retravailler</span><b>${n.bad}</b></div><div class="ps"><span>${french?'Non travaillés':'Non tentées'}</span><b>${n.todo}</b></div></div>
 <div class="page-cols"><div class="page-side">
 <form class="quick" id="quickForm"><h3>Saisie rapide</h3>${french?`<select id="quickAxis" aria-label="Axe à mettre à jour">${Array.from({length:c.total/4},(_,i)=>`<option value="${i+1}" ${quickAxis===i+1?'selected':''}>Axe ${i+1}</option>`).join('')}</select>`:''}<input id="numbers" aria-label="${french?'Numéros des arguments':'Numéros des questions'}" placeholder="${french?'Arguments : 1, 3-4':'Ex. 2, 5, 8-12'}" autocomplete="off" required><div class="quick-row"><select id="status" aria-label="Nouveau statut"><option value="bad">↻ À retravailler</option><option value="good">✓ ${french?'Maîtrisés':'Réussies'}</option><option value="todo">○ ${french?'Non travaillés':'Non tentées'}</option></select><select id="reason" aria-label="Cause de l’erreur">${REASONS.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select><button class="primary">Appliquer</button></div><input id="qnote" maxlength="1000" placeholder="Note facultative (LaTeX entre $…$)" autocomplete="off" aria-label="Note"><div id="quickError" class="error" role="alert"></div>${undo&&undo.id===c.id?'<button class="subtle" type="button" id="undoBtn">↶ Annuler la dernière modification</button>':''}</form></div>
 <div class="page-main"><div class="grid-head"><strong>${french?'Axes et arguments':'Questions'}</strong><span class="muted">Touche une question pour choisir son statut</span></div><div class="question-filters" role="group" aria-label="${french?'Filtrer les arguments':'Filtrer les questions'}">${[['all',french?'Tous':'Toutes',c.total],['todo',french?'Non travaillés':'Non tentées',n.todo],['bad','À retravailler',n.bad],['good',french?'Maîtrisés':'Réussies',n.good]].map(([key,label,count])=>`<button class="filter ${key} ${questionFilter===key?'active':''}" data-filter="${key}" aria-pressed="${questionFilter===key}">${label} <b>${count}</b></button>`).join('')}</div><div class="questions ${french?'axes-grid':''}">${grid||`<p class="muted">${french?'Aucun argument':'Aucune question'} dans ce statut.</p>`}</div></div></div>`;
 document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{questionFilter=b.dataset.filter;renderDetail();document.querySelector(`[data-filter="${questionFilter}"]`)?.focus({preventScroll:true});});
 $('#backList').onclick=closeChapter;$('#editBtn').onclick=()=>openForm(c);$('#pinBtn').onclick=()=>{if(c.pinned)delete c.pinned;else c.pinned=true;commit(c.pinned?'Chapitre épinglé.':'Épingle retirée.',true);};$('#archBtn').onclick=()=>{if(c.archived)delete c.archived;else{c.archived=true;document.body.classList.remove('m-detail');}commit(c.archived?'Chapitre archivé.':'Chapitre restauré.');};
 $('#deleteBtn').onclick=()=>{pendingDelete=c.id;$('#deleteDescription').textContent=`« ${c.name} » (${units(c)}) sera retiré de ton suivi.`;$('#deleteDialog').showModal();$('#cancelDelete').focus();};
 const syncReason=()=>{const bad=$('#status').value==='bad';$('#reason').hidden=!bad;$('#qnote').hidden=!bad;};$('#status').onchange=syncReason;syncReason();
 if(french)$('#quickAxis').onchange=e=>{quickAxis=Number(e.target.value);};
 $('#quickForm').onsubmit=e=>{e.preventDefault();try{const nums=CP.parseQuestions($('#numbers').value,french?4:c.total);const offset=french?(quickAxis-1)*4:0;undo=snap(c);const s=$('#status').value,o=s==='bad'?{reason:$('#reason').value,note:$('#qnote').value.trim().slice(0,1000)}:{};nums.forEach(i=>setStatus(c,offset+i-1,s,o));commit(`${nums.length} ${french?'argument(s)':'question(s)'} mis à jour.`);$('#numbers')?.focus({preventScroll:true});}catch(err){$('#quickError').textContent=french?err.message.replace('numéro de question','numéro d’argument'):err.message;}};
 $('#undoBtn')?.addEventListener('click',()=>{restore(c,undo);undo=null;commit('Dernière modification annulée.');});
 document.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>openPicker(b,c,Number(b.dataset.question)));
}
function updateFormLabels(){const french=$('#subject').value==='Français';$('#totalLabel').textContent=french?'Nombre d’axes':'Nombre de questions';$('#total').max=french?'500':'2000';$('#nameLabel').textContent=french?'Thème ou œuvre':'Nom du chapitre';$('#name').placeholder=french?'Ex. La nature et l’expérience':'Ex. Mécanique';$('#formHint').textContent=french?'4 arguments par axe. Tous commencent « non travaillé ».':'Toutes les nouvelles questions commencent « non tentée ».';}
function fillGroups(){$('#groupList').innerHTML=[...new Set(state.chapters.filter(x=>x.subject===$('#subject').value&&x.group).map(x=>x.group))].sort().map(g=>`<option value="${escapeHTML(g)}"></option>`).join('');}
function openForm(c){editing=c?.id||null;$('#formTitle').textContent=c?'Modifier le chapitre':'Nouveau chapitre';$('#name').value=c?.name||'';$('#group').value=c?.group||'';$('#subject').value=c?.subject||(subjectFilter!=='Tous'?subjectFilter:'Chimie');$('#total').value=c?(isFrench(c)?c.total/4:c.total):($('#subject').value==='Français'?3:62);updateFormLabels();fillGroups();$('#formError').textContent='';$('#chapterDialog').showModal();$('#name').focus();}
$('#subject').onchange=()=>{fillGroups();const c=state.chapters.find(x=>x.id===editing);$('#total').value=c&&c.subject===$('#subject').value?(isFrench(c)?c.total/4:c.total):($('#subject').value==='Français'?3:62);updateFormLabels();};
$('#chapterForm').onsubmit=e=>{
 e.preventDefault();const name=$('#name').value.trim(),amount=Number($('#total').value),subject=$('#subject').value,french=subject==='Français',total=amount*(french?4:1),group=$('#group').value.trim().slice(0,40);
 if(!name||!Number.isInteger(amount)||amount<1||total>2000){$('#formError').textContent=`Indique un nom et un nombre entier entre 1 et ${french?500:2000}.`;return;}
 let c=state.chapters.find(x=>x.id===editing);
 if(c){const changedFormat=isFrench(c)!==french;
 if(changedFormat&&c.questions.some(s=>s!=='todo')&&!confirm('Changer entre questions et axes réinitialisera les statuts de ce chapitre. Continuer ?'))return;
 if(!changedFormat&&total<c.total&&!confirm(french?`Réduire à ${amount} axes supprimera les axes ${amount+1} à ${c.total/4} et leurs arguments. Continuer ?`:`Réduire à ${total} questions supprimera le suivi des questions ${total+1} à ${c.total}. Continuer ?`))return;
 c.questions=Array.from({length:total},(_,i)=>changedFormat?'todo':c.questions[i]||'todo');c.name=name;c.subject=subject;c.total=total;if(group)c.group=group;else delete c.group;trimInfo(c,changedFormat);undo=null;
 }else{if(state.chapters.length>=500){$('#formError').textContent='La limite de 500 chapitres est atteinte.';return;}c={id:crypto.randomUUID(),name,subject,total,questions:Array(total).fill('todo'),...(group?{group}:{})};state.chapters.push(c);}
 selected=c.id;subjectFilter=subject;reviewOnly=false;groupFilter=null;questionFilter='all';quickAxis=1;$('#search').value='';$('#chapterDialog').close();commit('Chapitre enregistré.');document.body.classList.add('m-detail');lsSet('cp-last',c.id);
};
function examples(){const items=[['Chimie organique · ORG1 à ORG6','Chimie',62],['Fonctions','Maths',80]];let added=0;for(const [name,subject,total] of items)if(!state.chapters.some(c=>c.name===name)){state.chapters.push({id:crypto.randomUUID(),name,subject,total,questions:Array(total).fill('todo')});added++;}$('#helpDialog').close();commit(added?'Exemples ajoutés : toutes les questions sont non tentées.':'Les exemples sont déjà présents.');}
$('#addBtn').onclick=()=>openForm();$('#examplesBtn').onclick=examples;$('#helpBtn').onclick=()=>$('#helpDialog').showModal();$('#dataBtn').onclick=()=>$('#dataDialog').showModal();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());$('#search').oninput=render;$('#sort').onchange=render;
function setView(subject,review=false){subjectFilter=subject;reviewOnly=review;groupFilter=null;document.body.classList.remove('m-detail');questionFilter=review?'bad':'all';$('#search').value='';render();}
document.querySelectorAll('[data-subject]').forEach(b=>b.onclick=()=>setView(b.dataset.subject));$('#allNav').onclick=()=>setView('Tous');$('#reviewNav').onclick=()=>setView('Tous',true);
$('#exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`cap-prepa-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Sauvegarde exportée.');};$('#importBtn').onclick=()=>$('#importFile').click();$('#importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>10*1024*1024)throw Error('Fichier trop volumineux (10 Mo maximum).');const data=CP.validate(JSON.parse(await file.text()));if(state.chapters.length&&!confirm(`Remplacer le suivi actuel par les ${data.chapters.length} chapitres de cette sauvegarde ? Exporte d’abord le suivi actuel si tu veux le conserver.`))return;deletedChapter=null;$('#deleteNotice').hidden=true;state=data;selected=state.chapters[0]?.id;undo=null;$('#dataDialog').close();setView('Tous');commit('Sauvegarde importée.');}catch(err){alert('Import impossible : '+err.message);}finally{e.target.value='';}};
window.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue){try{state=CP.validate(JSON.parse(e.newValue));undo=null;deletedChapter=null;$('#deleteNotice').hidden=true;render();toast('Suivi actualisé depuis un autre onglet.');}catch{warn('Une modification dans un autre onglet est invalide.');}}});render();applyRoute();

function renderHome(){
 const last=live().find(c=>c.id===lsGet('cp-last',null)),rb=$('#homeResume');
 if(rb){rb.hidden=!last;if(last){rb.innerHTML=`<span>Reprendre</span><b>${escapeHTML(last.name)}</b><em>${pctOf(sumOf([last]))} %</em>`;rb.onclick=()=>{selected=last.id;subjectFilter=last.subject;reviewOnly=false;groupFilter=null;questionFilter='all';goStudy();render();document.body.classList.add('m-detail');};}}
 $('#homeTotal').textContent=`${state.chapters.length} chapitre${state.chapters.length>1?'s':''}`;
 $('#homeSubjects').innerHTML=['Maths','Physique','Chimie','Français'].map((subject,i)=>{const list=live().filter(c=>c.subject===subject),count=list.length;return `<button class="home-subject" data-s="${subjClass[subject]}" data-home-subject="${subject}"><span class="home-subject-number">0${i+1}</span><span class="home-subject-name">${subject}</span><span class="home-subject-count">${count} chapitre${count>1?'s':''}${subject==='Français'?' · Axes & arguments':''}</span>${count?`<span class="home-subject-bar">${barOf(sumOf(list))}<em>${pctOf(sumOf(list))} %</em></span>`:''}<span class="home-subject-arrow">↗</span></button>`;}).join('');
 document.querySelectorAll('[data-home-subject]').forEach(b=>b.onclick=()=>{setView(b.dataset.homeSubject);goStudy();});
}
function applyRoute(){document.body.classList.toggle('home-mode',location.hash!=='#suivi');}
function goStudy(){location.hash='suivi';applyRoute();window.scrollTo(0,0);}
$('#enterBtn').onclick=goStudy;$('#homeNav').onclick=()=>{location.hash='accueil';applyRoute();window.scrollTo(0,0);};window.addEventListener('hashchange',applyRoute);
$('#homeBackup').onclick=()=>$('#dataDialog').showModal();$('#homeExport').onclick=()=>$('#exportBtn').click();
$('#saveBtn').onclick=()=>{if(persist())toast('Suivi enregistré sur cet appareil.');else toast('Enregistrement impossible. Exporte une copie.');};

$('#cancelDelete').onclick=()=>$('#deleteDialog').close();
$('#deleteDialog').addEventListener('close',()=>{pendingDelete=null;});
$('#confirmDelete').onclick=()=>{
 const index=state.chapters.findIndex(c=>c.id===pendingDelete);
 if(index===-1){$('#deleteDialog').close();return;}
 const chapter=state.chapters[index];deletedChapter={chapter:JSON.parse(JSON.stringify(chapter)),index};
 state.chapters.splice(index,1);undo=null;document.body.classList.remove('m-detail');$('#deleteDialog').close();commit('Chapitre supprimé.',true);
 $('#deleteNoticeText').textContent=`« ${chapter.name} » supprimé.`;$('#deleteNotice').hidden=false;$('#restoreChapter').focus({preventScroll:true});
};
$('#restoreChapter').onclick=()=>{
 if(!deletedChapter)return;
 if(state.chapters.length>=500){toast('Limite de 500 chapitres atteinte.');return;}
 const {chapter,index}=deletedChapter;
 if(state.chapters.some(c=>c.id===chapter.id)){toast('Ce chapitre est déjà présent.');return;}
 state.chapters.splice(Math.min(index,state.chapters.length),0,chapter);selected=chapter.id;subjectFilter=chapter.subject;reviewOnly=false;questionFilter='all';$('#search').value='';
 deletedChapter=null;$('#deleteNotice').hidden=true;commit('Chapitre restauré.');$('#editBtn')?.focus({preventScroll:true});
};
$('#dismissDelete').onclick=()=>{deletedChapter=null;$('#deleteNotice').hidden=true;};
