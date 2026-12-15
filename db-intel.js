window.VAULT_INTEL=(()=>{
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const STATUSES=[
    {id:'accepted', label:'Accepted',       icon:'✅', col:'#34d399', won:true},
    {id:'completed',label:'Completed',      icon:'🏁', col:'#10b981', won:true},
    {id:'bid',      label:'Bid / Quoted',   icon:'📋', col:'#fbbf24', won:false},
    {id:'lead',     label:'Lead (Talked)',  icon:'💬', col:'#38bdf8', won:false},
    {id:'declined', label:'Lost / Declined',icon:'❌', col:'#f87171', won:false},
    {id:'general',  label:'General / Ref',  icon:'📁', col:'#94a3b8', won:false}
  ];
  const stInfo=id=>STATUSES.find(s=>s.id===id)||STATUSES[5];
  const MONTHS={jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12'};

  let statusFilter='all', yearFilter='all', sortMode='recent', dirTab='contacts';

  function extractDateIso(text){
    const t=String(text||'');
    const iso=t.match(/\b((?:19|20)\d{2})[-\/](0?[1-9]|1[0-2])[-\/](0?[1-9]|[12]\d|3[01])\b/);
    if(iso) return `${iso[1]}-${iso[2].padStart(2,'0')}-${iso[3].padStart(2,'0')}`;
    const us=t.match(/\b(0?[1-9]|1[0-2])[-\/](0?[1-9]|[12]\d|3[01])[-\/]((?:19|20)\d{2}|\d{2})\b/);
    if(us){
      const yr=us[3].length===2?(Number(us[3])>50?'19'+us[3]:'20'+us[3]):us[3];
      return `${yr}-${us[1].padStart(2,'0')}-${us[2].padStart(2,'0')}`;
    }
    const mn=t.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+((?:19|20)\d{2})\b/i);
    if(mn) return `${mn[3]}-${MONTHS[mn[1].slice(0,3).toLowerCase()]}-${mn[2].padStart(2,'0')}`;
    return '';
  }

  function extractSqFt(text){
    const t=String(text||'');
    const re=/(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|square\s*feet|square\s*foot|\bsf\b|ft2|ft²)/gi;
    let m, best=0;
    while((m=re.exec(t))!==null){
      const n=parseFloat(m[1].replace(/,/g,''));
      if(!isNaN(n)&&n>0&&n<5000000&&n>best) best=n;
    }
    return best?Math.round(best):0;
  }

  function extractDollar(text){
    const t=String(text||'');
    const re=/\$\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)/g;
    let m, best=0;
    while((m=re.exec(t))!==null){
      const n=parseFloat(m[1].replace(/,/g,''));
      if(!isNaN(n)&&n>best&&n<50000000) best=n;
    }
    return best?+best.toFixed(2):0;
  }

  function extractContacts(text){
    const lines=String(text||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    const found=[], seen=new Set();
    const phoneRe=/(\+?1?[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/g;
    const emailRe=/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
    lines.forEach(ln=>{
      const phones=[...ln.matchAll(phoneRe)].map(m=>m[1].trim());
      const emails=[...ln.matchAll(emailRe)].map(m=>m[1].trim().toLowerCase());
      if(!phones.length&&!emails.length) return;
      let guessName=ln.replace(phoneRe,'').replace(emailRe,'').replace(/\b(tel|phone|cell|mobile|email|e-mail|fax|attn|contact|office)\b:?/gi,'').replace(/[|•:,\-()]+/g,' ').replace(/\s+/g,' ').trim();
      if(guessName.length>36||guessName.length<2) guessName='';
      const p=phones[0]||'', em=emails[0]||'';
      const k=(em||p).replace(/\D/g,'')||em;
      if(!k||seen.has(k)) return;
      seen.add(k);
      found.push({name:guessName,role:'',phone:p,email:em});
    });
    return found.slice(0,12);
  }

  function guessStatus(doc){
    const fld=String(doc.folder||'');
    const txt=(String(doc.title||'')+' '+String(doc.text||'')).toLowerCase();
    if(fld==='Contracts') return 'accepted';
    if(/\b(signed|executed|accepted|awarded|purchase order|paid in full|work order)\b/.test(txt)) return 'accepted';
    if(/\b(completed|final invoice|closed out)\b/.test(txt)) return 'completed';
    if(fld==='Bids & Specs'||/\b(proposal|estimate|quote|quotation|bid)\b/.test(txt)) return 'bid';
    if(/\b(lead|discussed|talked|walkthrough|site visit|inquiry|potential|follow[\s-]?up)\b/.test(txt)) return 'lead';
    return 'general';
  }

  function autoEnrichDoc(doc, force=false){
    if(!doc||(!force&&doc._autoParsed)) return doc;
    const txt=(doc.title||'')+'\n'+(doc.text||'');
    if(force||!doc.docDate) doc.docDate=extractDateIso(txt)||doc.docDate||'';
    if(force||!doc.sqFt) doc.sqFt=extractSqFt(txt)||doc.sqFt||0;
    if(force||!doc.jobValue) doc.jobValue=extractDollar(txt)||doc.jobValue||0;
    if(force||!doc.jobStatus) doc.jobStatus=guessStatus(doc);
    if(force||!Array.isArray(doc.contacts)||!doc.contacts.length) doc.contacts=extractContacts(doc.text||'');
    if(!doc.metaStatus) doc.metaStatus='auto';
    doc._autoParsed=true;
    return doc;
  }

  function contactsToText(arr){
    if(!Array.isArray(arr)||!arr.length) return '';
    return arr.map(c=>{
      const nm=c.name?(c.role?`${c.name} (${c.role})`:c.name):'';
      return [nm,c.phone||'',c.email||''].filter(Boolean).join(' | ');
    }).join('\n');
  }

  function parseContactsText(raw){
    return String(raw||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(ln=>{
      const parts=ln.split('|').map(s=>s.trim());
      let name='',role='',phone='',email='';
      parts.forEach(p=>{
        if(/@/.test(p)) email=p;
        else if(/\d{3}.*\d{4}/.test(p)) phone=p;
        else if(!name){
          const rm=p.match(/^(.+?)\s*\(([^)]+)\)$/); 
          if(rm){name=rm[1].trim();role=rm[2].trim();} else name=p;
        }
      });
      return {name,role,phone,email};
    }).filter(c=>c.name||c.phone||c.email);
  }

  function getYearOf(d){
    if(d.docDate&&/^\d{4}/.test(d.docDate)) return d.docDate.slice(0,4);
    const m=String(d.date||'').match(/(20\d{2}|19\d{2})/);
    return m?m[1]:'';
  }

  function aggregateContacts(docs){
    const map=new Map();
    docs.forEach(d=>{
      (Array.isArray(d.contacts)?d.contacts:[]).forEach(c=>{
        const normP=String(c.phone||'').replace(/\D/g,'');
        const normE=String(c.email||'').trim().toLowerCase();
        const normN=String(c.name||'').trim().toLowerCase();
        const key=normE||normP||normN;
        if(!key) return;
        if(!map.has(key)) map.set(key,{key,name:c.name||'',role:c.role||'',phone:c.phone||'',email:c.email||'',facilities:new Set(),docIds:[]});
        const e=map.get(key);
        if(!e.name&&c.name) e.name=c.name;
        if(!e.role&&c.role) e.role=c.role;
        if(!e.phone&&c.phone) e.phone=c.phone;
        if(!e.email&&c.email) e.email=c.email;
        if(d.tag) e.facilities.add(d.tag);
        e.docIds.push({id:d.id,title:d.title,shared:!!d._sharedWork});
      });
    });
    return [...map.values()].sort((a,b)=>(b.docIds.length-a.docIds.length)||(a.name||a.email||a.phone).localeCompare(b.name||b.email||b.phone));
  }

  function aggregateFacilities(docs){
    const map=new Map();
    docs.forEach(d=>{
      const fac=(d.tag||'').trim()||'Unassigned Facility';
      if(!map.has(fac)) map.set(fac,{name:fac,docs:0,wonSqFt:0,wonVal:0,wonJobs:0,leads:0,leadSqFt:0,contacts:new Set()});
      const e=map.get(fac); e.docs++;
      const st=stInfo(d.jobStatus);
      if(st.won){e.wonJobs++;e.wonSqFt+=Number(d.sqFt||0);e.wonVal+=Number(d.jobValue||0);}
      else if(d.jobStatus==='lead'||d.jobStatus==='bid'){e.leads++;e.leadSqFt+=Number(d.sqFt||0);}
      (d.contacts||[]).forEach(c=>{const k=(c.email||c.phone||c.name||'').toLowerCase(); if(k) e.contacts.add(k);});
    });
    return [...map.values()].sort((a,b)=>b.wonSqFt-a.wonSqFt||b.leads-a.leads||b.docs-a.docs);
  }

  function filterAndSortDocs(list){
    const out=list.filter(d=>{
      const st=d.jobStatus||'general';
      if(statusFilter==='won'&&st!=='accepted'&&st!=='completed') return false;
      if(statusFilter==='pipeline'&&st!=='lead'&&st!=='bid') return false;
      if(['accepted','completed','bid','lead','declined','general'].includes(statusFilter)&&st!==statusFilter) return false;
      if(yearFilter!=='all'&&getYearOf(d)!==yearFilter) return false;
      return true;
    });
    if(sortMode==='date_desc') out.sort((a,b)=>String(b.docDate||'0000').localeCompare(String(a.docDate||'0000')));
    else if(sortMode==='date_asc') out.sort((a,b)=>String(a.docDate||'9999').localeCompare(String(b.docDate||'9999')));
    else if(sortMode==='sqft_desc') out.sort((a,b)=>Number(b.sqFt||0)-Number(a.sqFt||0));
    else if(sortMode==='val_desc') out.sort((a,b)=>Number(b.jobValue||0)-Number(a.jobValue||0));
    return out;
  }

  function cardBadges(d){
    const st=stInfo(d.jobStatus);
    const parts=[];
    if(d.jobStatus&&d.jobStatus!=='general') parts.push(`<span style='color:${st.col};font-weight:800'>${st.icon} ${st.label}</span>`);
    if(Number(d.sqFt||0)>0) parts.push(`<span style='color:${st.won?'#6ee7b7':'#fde68a'};font-weight:800'>${Number(d.sqFt).toLocaleString()} sq ft</span>`);
    if(d.docDate) parts.push(`<span style='color:#94a3b8'>📅 ${esc(d.docDate)}</span>`);
    const cLen=Array.isArray(d.contacts)?d.contacts.length:0;
    if(cLen) parts.push(`<span style='color:#38bdf8'>👤 ${cLen}</span>`);
    if(!parts.length) return '';
    return `<div style='display:flex;flex-wrap:wrap;gap:6px;font-size:10px;font-family:ui-monospace,monospace;margin-top:2px'>${parts.join('')}</div>`;
  }

  function renderSummary(){
    const V=window.VAULT; if(!V||!V.getAcct()) return;
    const docs=V.getCombinedDocs();
    let wonSqFt=0, wonJobs=0, wonVal=0, leadCnt=0, leadSqFt=0;
    const years=new Set();
    docs.forEach(d=>{
      const y=getYearOf(d); if(y) years.add(y);
      const st=stInfo(d.jobStatus);
      if(st.won){wonJobs++;wonSqFt+=Number(d.sqFt||0);wonVal+=Number(d.jobValue||0);}
      else if(d.jobStatus==='lead'||d.jobStatus==='bid'){leadCnt++;leadSqFt+=Number(d.sqFt||0);}
    });
    const uniqContacts=aggregateContacts(docs).length;
    const strip=$('doc-intel-strip');
    if(strip){
      strip.innerHTML=`
        <button type='button' class='vbox' id='is-won-btn' style='cursor:pointer;border-color:rgba(16,185,129,.45)'><small style='color:#6ee7b7'>✅ Accepted Sq Ft</small><b>${wonSqFt.toLocaleString()} sf</b><span>${wonJobs} won • $${Math.round(wonVal).toLocaleString()}</span></button>
        <button type='button' class='vbox' id='is-lead-btn' style='cursor:pointer;border-color:rgba(56,189,248,.45)'><small style='color:#38bdf8'>💬 Leads &amp; Bids</small><b>${leadCnt} open</b><span>${leadSqFt.toLocaleString()} sf potential</span></button>
        <button type='button' class='vbox' id='is-con-btn' style='cursor:pointer;border-color:rgba(245,158,11,.45)'><small style='color:#fde68a'>👥 Contacts</small><b>${uniqContacts} saved</b><span>Tap Directory</span></button>`;
      $('is-won-btn').onclick=()=>{statusFilter=statusFilter==='won'?'all':'won';syncFilterControls();V.renderGrid();};
      $('is-lead-btn').onclick=()=>openDirectory('leads');
      $('is-con-btn').onclick=()=>openDirectory('contacts');
    }
    const yrSel=$('doc-year-filt');
    if(yrSel){
      const cur=yearFilter;
      const sortedY=[...years].sort((a,b)=>b.localeCompare(a));
      yrSel.innerHTML=`<option value='all'>All Years</option>`+sortedY.map(y=>`<option value='${y}'>${y}</option>`).join('');
      yrSel.value=sortedY.includes(cur)?cur:'all';
    }
  }

  function syncFilterControls(){
    if($('doc-status-filt')) $('doc-status-filt').value=statusFilter;
    if($('doc-year-filt')) $('doc-year-filt').value=yearFilter;
    if($('doc-sort-sel')) $('doc-sort-sel').value=sortMode;
  }

  function populateModal(it, isShared){
    if($('m-docdate')) $('m-docdate').value=it.docDate||'';
    if($('m-status')) $('m-status').value=it.jobStatus||'general';
    if($('m-sqft')) $('m-sqft').value=it.sqFt?String(it.sqFt):'';
    if($('m-jval')) $('m-jval').value=it.jobValue?String(it.jobValue):'';
    if($('m-followup')) $('m-followup').value=it.followUp||'';
    if($('m-contacts')) $('m-contacts').value=contactsToText(it.contacts||[]);
    if($('m-auto-parse')) $('m-auto-parse').classList.toggle('hidden',!!isShared);
  }

  function readModalInto(it){
    it.docDate=($('m-docdate')?.value||'').trim();
    it.jobStatus=$('m-status')?.value||'general';
    it.sqFt=Math.max(0,parseFloat($('m-sqft')?.value)||0);
    it.jobValue=Math.max(0,parseFloat($('m-jval')?.value)||0);
    it.followUp=($('m-followup')?.value||'').trim();
    it.contacts=parseContactsText($('m-contacts')?.value||'');
    it.metaStatus='verified';
    it._autoParsed=true;
  }

  function openDirectory(tab='contacts'){
    dirTab=tab;
    $('intel-modal').classList.add('open');
    renderDirectory();
  }

  function renderDirectory(){
    const V=window.VAULT; if(!V||!V.getAcct()) return;
    const docs=V.getCombinedDocs();
    ['contacts','facilities','leads'].forEach(t=>{
      $('dir-tab-'+t)?.classList.toggle('active',dirTab===t);
    });
    const q=($('dir-search')?.value||'').trim().toLowerCase();
    const box=$('dir-list'); box.innerHTML='';

    if(dirTab==='contacts'){
      const list=aggregateContacts(docs).filter(c=>!q||[c.name,c.role,c.phone,c.email,...c.facilities].join(' ').toLowerCase().includes(q));
      if(!list.length){box.innerHTML=`<div class='empty'><b>No contacts extracted yet</b>Scan bids/emails or add contacts inside any document record.</div>`;return;}
      list.forEach(c=>{
        const facs=[...c.facilities].join(', ');
        const card=document.createElement('div'); card.className='icard';
        card.innerHTML=`
          <div class='itop'>
            <div class='imeta'>
              <b>${esc(c.name||c.email||c.phone)}${c.role?` <span style='color:var(--mut);font-weight:600;font-size:11px'>(${esc(c.role)})</span>`:''}</b>
              ${facs?`<div class='isub'>🏛 ${esc(facs)}</div>`:''}
              <div class='iloc'>${c.phone?'📞 '+esc(c.phone):''}${c.phone&&c.email?' • ':''}${c.email?'✉️ '+esc(c.email):''}</div>
            </div>
            <span style='font-size:10px;color:var(--mut);font-weight:700'>${c.docIds.length} doc${c.docIds.length===1?'':'s'}</span>
          </div>
          <div class='iacts'>
            ${c.phone?`<a class='btn-xs grn' style='text-decoration:none' href='tel:${esc(c.phone.replace(/[^\d+]/g,''))}'>📞 Call</a>`:''}
            ${c.email?`<a class='btn-xs' style='text-decoration:none' href='mailto:${esc(c.email)}'>✉️ Email</a>`:''}
            <button type='button' class='btn-xs' data-find='${esc(c.phone||c.email||c.name)}'>🔍 View Docs</button>
          </div>`;
        card.querySelector('[data-find]')?.addEventListener('click',e=>{
          $('q-search').value=e.currentTarget.dataset.find;
          $('intel-modal').classList.remove('open');
          V.renderGrid();
        });
        box.appendChild(card);
      });
    } else if(dirTab==='facilities'){
      const list=aggregateFacilities(docs).filter(f=>!q||f.name.toLowerCase().includes(q));
      if(!list.length){box.innerHTML=`<div class='empty'><b>No facilities tagged yet</b>Tag documents with a Zoo / Facility name to see totals here.</div>`;return;}
      list.forEach(f=>{
        const card=document.createElement('div'); card.className='icard';
        card.innerHTML=`
          <div class='itop'>
            <div class='imeta'>
              <b>🏛 ${esc(f.name)}</b>
              <div class='isub'>✅ Accepted: ${f.wonSqFt.toLocaleString()} sq ft (${f.wonJobs} jobs • $${Math.round(f.wonVal).toLocaleString()})</div>
              <div class='iloc'>💬 Open Leads/Bids: ${f.leads} (${f.leadSqFt.toLocaleString()} sq ft) • 👥 ${f.contacts.size} contacts</div>
            </div>
            <button type='button' class='btn-xs grn' data-fac='${esc(f.name)}'>Filter (${f.docs})</button>
          </div>`;
        card.querySelector('[data-fac]').onclick=()=>{
          $('q-search').value=f.name==='Unassigned Facility'?'':f.name;
          $('intel-modal').classList.remove('open');
          V.renderGrid();
        };
        box.appendChild(card);
      });
    } else {
      const list=docs.filter(d=>(d.jobStatus==='lead'||d.jobStatus==='bid')&&(!q||[d.title,d.tag,d.followUp,d.docDate,d.text].join(' ').toLowerCase().includes(q))).sort((a,b)=>String(b.docDate||'').localeCompare(String(a.docDate||'')));
      if(!list.length){box.innerHTML=`<div class='empty'><b>No open leads or bids yet</b>Mark any talked-about job as <b>Lead (Talked)</b> or <b>Bid / Quoted</b> so it stays tracked here.</div>`;return;}
      list.forEach(d=>{
        const st=stInfo(d.jobStatus);
        const card=document.createElement('div'); card.className='icard';
        card.innerHTML=`
          <div class='itop'>
            <div class='imeta'>
              <b>${esc(d.title)}</b>
              <div class='isub' style='color:${st.col}'>${st.icon} ${st.label}${d.tag?' • '+esc(d.tag):''}${d.docDate?' • '+esc(d.docDate):''}</div>
              <div class='iloc'>${d.sqFt?Number(d.sqFt).toLocaleString()+' sq ft potential':''}${d.jobValue?' • $'+Number(d.jobValue).toLocaleString():''}</div>
              ${d.followUp?`<div style='font-size:11px;color:#e2e8f0;margin-top:3px'>📌 ${esc(d.followUp)}</div>`:''}
            </div>
          </div>
          <div class='iacts'>
            <button type='button' class='btn-xs' data-op='${esc(d.id)}' data-sh='${d._sharedWork?'1':'0'}'>Open Doc</button>
            ${!d._sharedWork?`<button type='button' class='btn-xs grn' data-win='${esc(d.id)}'>✅ Mark Accepted</button>`:''}
          </div>`;
        card.querySelector('[data-op]').onclick=e=>{$('intel-modal').classList.remove('open');V.openDoc(e.currentTarget.dataset.op,e.currentTarget.dataset.sh==='1');};
        card.querySelector('[data-win]')?.addEventListener('click',async e=>{
          const id=e.currentTarget.dataset.win, arr=V.getItems(), it=arr.find(x=>x.id===id);
          if(!it) return;
          it.jobStatus='accepted'; it.metaStatus='verified';
          V.setItems(arr); await V.pushIndex(); V.renderGrid(); renderDirectory();
          V.toast('✅ Moved to Accepted Jobs!');
        });
        box.appendChild(card);
      });
    }
  }

  function wireUi(){
    $('doc-status-filt')?.addEventListener('change',e=>{statusFilter=e.target.value;window.VAULT?.renderGrid();});
    $('doc-year-filt')?.addEventListener('change',e=>{yearFilter=e.target.value;window.VAULT?.renderGrid();});
    $('doc-sort-sel')?.addEventListener('change',e=>{sortMode=e.target.value;window.VAULT?.renderGrid();});
    $('btn-open-dir')?.addEventListener('click',()=>openDirectory('contacts'));
    $('dir-close')?.addEventListener('click',()=>$('intel-modal').classList.remove('open'));
    $('dir-search')?.addEventListener('input',renderDirectory);
    ['contacts','facilities','leads'].forEach(t=>$('dir-tab-'+t)?.addEventListener('click',()=>{dirTab=t;renderDirectory();}));

    $('m-auto-parse')?.addEventListener('click',()=>{
      const tmp={title:$('m-title').value,folder:$('m-folder').value,text:$('m-text').value};
      autoEnrichDoc(tmp,true);
      populateModal(tmp,false);
      window.VAULT?.toast('Auto-extracted Date, Sq Ft & Contacts from OCR!');
    });

    $('btn-doc-ai-copy')?.addEventListener('click',async()=>{
      const V=window.VAULT; if(!V) return;
      const all=V.getItems();
      const targets=all.filter(d=>d.metaStatus!=='verified'&&d.metaStatus!=='ai');
      const list=(targets.length?targets:all).slice(0,25);
      if(!list.length) return V.toast('No documents to parse yet');
      const lines=[
        '=== BUSINESS DOCUMENT EXTRACTION BATCH (THE BESPOKE RENEWAL) ===',
        'For each scanned document below, extract the REAL document/job date (not scan date), facility/zoo name, whether the job was ACCEPTED/COMPLETED vs just a BID or TALKED-ABOUT LEAD, square footage, total dollar value, relevant contacts, and any follow-up action.',
        'Return ONLY a valid JSON array matching this exact schema:',
        '[{"id":"...","docDate":"YYYY-MM-DD","tag":"Facility Name","jobStatus":"accepted|completed|bid|lead|declined|general","sqFt":0,"jobValue":0,"contacts":[{"name":"...","role":"...","phone":"...","email":"..."}],"followUp":"...","title":"cleaner title if needed"}]',
        ''
      ];
      list.forEach(d=>{
        lines.push(`--- DOC id:${d.id} | Title:${d.title} | Folder:${d.folder} | Tag:${d.tag||''} ---`);
        lines.push(String(d.text||'(no OCR text)').slice(0,1400));
        lines.push('');
      });
      const txt=lines.join('\n');
      try{await navigator.clipboard.writeText(txt);V.toast(`Copied ${list.length} doc(s) for AI extraction!`);}catch{prompt('Copy AI Extraction Batch:',txt);}
    });

    $('btn-doc-ai-import')?.addEventListener('click',async()=>{
      const V=window.VAULT; if(!V) return;
      const raw=prompt('Paste the JSON array returned by Gemini:'); if(!raw) return;
      try{
        const arr=JSON.parse(raw.replace(/```json|```/g,'').trim());
        if(!Array.isArray(arr)) throw new Error('Expected JSON array');
        const items=V.getItems(); let n=0;
        arr.forEach(u=>{
          const it=items.find(x=>x.id===u.id);
          if(!it) return;
          if(u.docDate) it.docDate=String(u.docDate).trim();
          if(u.tag) it.tag=String(u.tag).trim();
          if(u.title) it.title=String(u.title).trim();
          if(u.jobStatus&&STATUSES.some(s=>s.id===u.jobStatus)) it.jobStatus=u.jobStatus;
          if(typeof u.sqFt==='number'&&!isNaN(u.sqFt)) it.sqFt=Math.max(0,Math.round(u.sqFt));
          if(typeof u.jobValue==='number'&&!isNaN(u.jobValue)) it.jobValue=+Math.max(0,u.jobValue).toFixed(2);
          if(Array.isArray(u.contacts)&&u.contacts.length) it.contacts=u.contacts;
          if(u.followUp) it.followUp=String(u.followUp).trim();
          it.metaStatus='ai'; it._autoParsed=true; n++;
        });
        V.setItems(items); V.renderChips(); V.renderGrid(); await V.pushIndex();
        V.toast(`🤖 Updated Job/Lead metadata on ${n} document(s)!`);
      }catch(e){alert('Invalid JSON: '+e.message);}
    });

    $('btn-doc-csv')?.addEventListener('click',()=>{
      const V=window.VAULT; if(!V||!V.getAcct()) return;
      const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
      const docs=V.getCombinedDocs();
      const out=[['ID','DocDate','ScanDate','Facility','Title','Status','AcceptedSqFt','LeadOrBidSqFt','JobValueUSD','Contacts','FollowUp','MetaStatus','Folder','DriveLink'].join(',')];
      docs.forEach(d=>{
        const st=stInfo(d.jobStatus);
        const accSf=st.won?Number(d.sqFt||0):0;
        const pipeSf=(!st.won&&(d.jobStatus==='lead'||d.jobStatus==='bid'))?Number(d.sqFt||0):0;
        const cStr=(d.contacts||[]).map(c=>[c.name,c.phone,c.email].filter(Boolean).join(' ')).join('; ');
        out.push([d.id,d.docDate||'',d.date||'',d.tag||'',d.title||'',st.label,accSf,pipeSf,Number(d.jobValue||0).toFixed(2),cStr,d.followUp||'',d.metaStatus||'auto',d.folder||'',d.driveLink||''].map(q).join(','));
      });
      const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([out.join('\n')],{type:'text/csv'}));
      a.download=`tbr-jobs-leads-${new Date().toISOString().slice(0,10)}.csv`; a.click();
      V.toast('Exported Jobs, Leads & Accepted Sq Ft CSV!');
    });
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',wireUi);
  else wireUi();

  return {autoEnrichDoc,filterAndSortDocs,cardBadges,renderSummary,populateModal,readModalInto,openDirectory};
})();