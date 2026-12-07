window.VAULT=(()=>{
  const $=id=>document.getElementById(id);
  const CID='744394455846-q20ai91erndhf77ukrjr04530ergmh5r.apps.googleusercontent.com';
  const ACTIVE_KEY='vault_active_acct_v2';
  const ACCTS={
    work:{
      id:'work',name:'The Bespoke Renewal',email:'thebespokerenewal@gmail.com',
      rootFolder:'TBR_Work_Database',indexFile:'tbr-work-index.json',
      storeKey:'db_work_items_v2',sessKey:'vault_sess_work_v2',
      tagLabel:'Zoo / Facility',tagPlaceholder:'e.g. Detroit Zoo',
      folders:[{id:'Historical',label:'Historical'},{id:'Bids & Specs',label:'Bids & Specs'},{id:'Diagnostics',label:'Diagnostics'},{id:'Contracts',label:'Contracts'},{id:'General',label:'General'}]
    },
    personal:{
      id:'personal',name:'Seth McNab',email:'sethmcnab13@gmail.com',
      rootFolder:'Personal_Vault_Database',indexFile:'personal-vault-index.json',
      storeKey:'db_personal_items_v2',sessKey:'vault_sess_pers_v2',
      tagLabel:'Category / Note',tagPlaceholder:'e.g. 2026 Taxes, Truck',
      folders:[{id:'Taxes & Legal',label:'Taxes & Legal'},{id:'Receipts',label:'Receipts'},{id:'Home & Vehicles',label:'Home & Vehicles'},{id:'Medical',label:'Medical'},{id:'Personal',label:'Personal'}]
    }
  };
  let acct=null, sess={token:'',email:'',exp:0,rootId:'',subIds:{}}, activeFolder='all';

  const toast=m=>{const t=$('toast');t.textContent=m;t.style.display='block';clearTimeout(window._vt);window._vt=setTimeout(()=>t.style.display='none',2400);};
  const esc=s=>String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const isConn=()=>!!(sess.token&&sess.exp>Date.now());
  const getItems=()=>{if(!acct)return[];try{return JSON.parse(localStorage.getItem(acct.storeKey)||'[]');}catch{return[];}};
  function setItems(arr){
    if(!acct) return;
    try{localStorage.setItem(acct.storeKey,JSON.stringify(arr));}
    catch{
      const slim=arr.map((x,i)=>i>20?{...x,thumb:''}:x);
      localStorage.setItem(acct.storeKey,JSON.stringify(slim));
    }
  }
  function loadSess(a){
    sess={token:'',email:'',exp:0,rootId:'',subIds:{}};
    try{const s=JSON.parse(localStorage.getItem(a.sessKey)||'null');if(s&&s.token&&s.exp>Date.now()&&(s.email||'').toLowerCase()===a.email) sess={subIds:{},...s};}catch{}
  }
  function saveSess(){if(acct) localStorage.setItem(acct.sessKey,JSON.stringify(sess));updateChrome();}

  function updateChrome(){
    if(!acct) return;
    const ok=isConn();
    $('ws-title').textContent=acct.name;
    $('ws-email').textContent=acct.email;
    $('btn-acct-menu').classList.toggle('online',ok);
    $('acct-pill-txt').textContent=ok?'Drive Connected':'Offline';
    $('am-name').textContent=acct.name;
    $('am-email').textContent=acct.email;
    $('am-stat').textContent=ok?'Connected to Google Drive ('+acct.rootFolder+')':'Offline — tap Reconnect Drive';
  }

  function enterWorkspace(key){
    acct=ACCTS[key];
    localStorage.setItem(ACTIVE_KEY,key);
    document.body.classList.toggle('acct-personal',key==='personal');
    $('gate-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    activeFolder='all';
    $('st-tag-lbl').textContent=acct.tagLabel;
    $('st-tag').placeholder=acct.tagPlaceholder;
    $('m-tag-lbl').textContent=acct.tagLabel;
    $('m-tag').placeholder=acct.tagPlaceholder;
    const opts=acct.folders.map(f=>`<option value='${esc(f.id)}'>${esc(f.label)}</option>`).join('');
    $('st-folder').innerHTML=opts; $('m-folder').innerHTML=opts;
    loadSess(acct); updateChrome(); renderChips(); renderGrid();
  }

  function signOut(){
    if(sess.token&&window.google?.accounts?.oauth2){try{google.accounts.oauth2.revoke(sess.token,()=>{});}catch{}}
    if(acct) localStorage.removeItem(acct.sessKey);
    localStorage.removeItem(ACTIVE_KEY);
    acct=null; sess={token:'',email:'',exp:0,rootId:'',subIds:{}};
    $('acct-modal').classList.remove('open');
    $('app-shell').classList.add('hidden');
    $('gate-screen').classList.remove('hidden');
    document.body.classList.remove('acct-personal');
  }

  function loadGis(){return new Promise((res,rej)=>{if(window.google?.accounts?.oauth2)return res();const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=res;s.onerror=()=>rej(new Error('Google Sign-In failed'));document.head.appendChild(s);});}
  async function signIn(key){
    const target=ACCTS[key];
    try{await loadGis();}catch(e){return toast(e.message);}
    google.accounts.oauth2.initTokenClient({
      client_id:CID, hint:target.email,
      scope:'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file',
      callback:async resp=>{
        if(resp.error) return toast('Sign-in error: '+resp.error);
        const info=await(await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:'Bearer '+resp.access_token}})).json();
        const em=(info.email||'').toLowerCase();
        if(em!==target.email){
          alert(`Wrong Google account selected.\n\nThis workspace is locked strictly to:\n${target.email}\n\nYou selected: ${em||'unknown'}`);
          return;
        }
        acct=target;
        sess={token:resp.access_token,email:em,exp:Date.now()+((Number(resp.expires_in)||3500)-60)*1000,rootId:'',subIds:{}};
        saveSess(); enterWorkspace(key);
        await syncDrive();
        toast('Signed in as '+target.name);
      }
    }).requestAccessToken({prompt:'select_account'});
  }

  async function dFetch(url,opts={}){
    if(!isConn()) return null;
    const r=await fetch(url,{...opts,headers:{...(opts.headers||{}),Authorization:'Bearer '+sess.token}});
    if(r.status===401){sess.token='';sess.exp=0;saveSess();toast('Session expired — tap Connect');return null;}
    return r;
  }
  async function ensureFolder(name,parentId=''){
    if(!isConn()) return '';
    const pq=parentId?` and '${parentId}' in parents`:'';
    const q=encodeURIComponent(`name='${name.replace(/'/g,"\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false${pq}`);
    const r=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const id=(r?await r.json():{}).files?.[0]?.id||'';
    if(id) return id;
    const meta={name,mimeType:'application/vnd.google-apps.folder',...(parentId?{parents:[parentId]}:{})};
    const cr=await dFetch('https://www.googleapis.com/drive/v3/files',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(meta)});
    return (cr?await cr.json():{}).id||'';
  }
  async function getTargetFolderId(folderName){
    if(!isConn()) return '';
    if(!sess.rootId){sess.rootId=await ensureFolder(acct.rootFolder); saveSess();}
    if(!folderName) return sess.rootId;
    if(!sess.subIds[folderName]){sess.subIds[folderName]=await ensureFolder(folderName,sess.rootId); saveSess();}
    return sess.subIds[folderName]||sess.rootId;
  }
  async function uploadFile(blob,filename,folderName){
    if(!isConn()) return {id:'',link:''};
    const pid=await getTargetFolderId(folderName);
    const fd=new FormData();
    fd.append('metadata',new Blob([JSON.stringify({name:filename,parents:pid?[pid]:[]})],{type:'application/json'}));
    fd.append('file',blob,filename);
    const r=await dFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',{method:'POST',body:fd});
    if(!r||!r.ok) return {id:'',link:''};
    const d=await r.json();
    return {id:d.id||'',link:d.webViewLink||`https://drive.google.com/file/d/${d.id}/view`};
  }
  async function pushIndex(){
    if(!isConn()||!acct) return;
    const rid=await getTargetFolderId('');
    const q=encodeURIComponent(`name='${acct.indexFile}' and trashed=false`);
    const fr=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const eid=(fr?await fr.json():{}).files?.[0]?.id||'';
    const cleanItems=getItems().map(({thumb,...rest})=>rest);
    const body=JSON.stringify({vault:acct.id,updatedAt:new Date().toISOString(),items:cleanItems},null,2);
    if(eid){
      await dFetch(`https://www.googleapis.com/upload/drive/v3/files/${eid}?uploadType=media`,{method:'PATCH',headers:{'Content-Type':'application/json'},body});
    }else{
      const fd=new FormData();
      fd.append('metadata',new Blob([JSON.stringify({name:acct.indexFile,mimeType:'application/json',parents:rid?[rid]:[]})],{type:'application/json'}));
      fd.append('file',new Blob([body],{type:'application/json'}));
      await dFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',{method:'POST',body:fd});
    }
  }
  async function syncDrive(){
    if(!isConn()||!acct) return toast('Reconnect Drive first');
    const q=encodeURIComponent(`name='${acct.indexFile}' and trashed=false`);
    const fr=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const eid=(fr?await fr.json():{}).files?.[0]?.id||'';
    if(eid){
      const r=await dFetch(`https://www.googleapis.com/drive/v3/files/${eid}?alt=media`);
      if(r&&r.ok){
        const remote=(await r.json()).items||[];
        const local=getItems(), map=new Map();
        remote.forEach(x=>map.set(x.id,x));
        local.forEach(x=>map.set(x.id,{...(map.get(x.id)||{}),...x}));
        setItems([...map.values()].sort((a,b)=>(b.ts||0)-(a.ts||0)));
      }
    }
    await pushIndex(); renderChips(); renderGrid();
  }

  function renderChips(){
    if(!acct) return;
    const all=getItems();
    const chips=[{id:'all',label:`All (${all.length})`},...acct.folders.map(f=>({id:f.id,label:`${f.label} (${all.filter(x=>x.folder===f.id).length})`}))];
    $('folder-chips').innerHTML=chips.map(c=>`<button class='chip ${activeFolder===c.id?'active':''}' data-fc='${esc(c.id)}'>${esc(c.label)}</button>`).join('');
    $('folder-chips').querySelectorAll('[data-fc]').forEach(b=>b.onclick=()=>{activeFolder=b.dataset.fc;renderChips();renderGrid();});
  }
  function renderGrid(){
    if(!acct) return;
    const q=($('q-search').value||'').trim().toLowerCase(), all=getItems();
    const shown=all.filter(x=>(activeFolder==='all'||x.folder===activeFolder)&&(!q||[x.title,x.folder,x.tag,x.text,x.date].join(' ').toLowerCase().includes(q)));
    $('d-count').textContent=`${shown.length} document${shown.length===1?'':'s'}`;
    if(!shown.length){
      $('doc-grid').innerHTML=`<div class='empty' style='grid-column:1/-1'><b>No documents found</b>Tap <b>Scan Pages</b> below to capture with your camera, or <b>Import PDF</b> for HP 4200e scans.</div>`;
      return;
    }
    $('doc-grid').innerHTML=shown.map(x=>`<div class='dcard' data-id='${x.id}'><div class='dthumb'>${x.thumb?`<img src='${x.thumb}' alt=''>`:`<div class='pdf-ic'><svg width='28' height='28' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/></svg>${x.pages?x.pages+' pg PDF':'PDF'}</div>`}<span class='cloud-tag ${x.driveLink?'':'loc'}'>${x.driveLink?'Drive':'Local'}</span></div><div class='dbody'><b>${esc(x.title)}</b><div class='dmeta'><span>${esc(x.folder)}</span><span>${esc(x.date||'')}</span></div>${x.tag?`<div style='font-size:11px;color:var(--acc);font-weight:600'>${esc(x.tag)}</div>`:''}${x.text?`<div class='dsnip'>${esc(x.text.slice(0,95))}</div>`:''}</div></div>`).join('');
    $('doc-grid').querySelectorAll('[data-id]').forEach(el=>el.onclick=()=>openDoc(el.dataset.id));
  }
  function openDoc(id){
    const it=getItems().find(x=>x.id===id); if(!it) return;
    $('m-id').value=it.id; $('m-head').textContent=it.folder||'Document';
    $('m-title').value=it.title; $('m-folder').value=it.folder||acct.folders[0].id;
    $('m-tag').value=it.tag||''; $('m-text').value=it.text||'';
    $('m-thumb-box').classList.toggle('hidden',!it.thumb);
    if(it.thumb) $('m-thumb').src=it.thumb;
    $('m-drive').classList.toggle('hidden',!it.driveLink);
    $('m-drive').onclick=()=>window.open(it.driveLink,'_blank');
    $('doc-modal').classList.add('open');
  }

  $('gate-work').onclick=()=>signIn('work');
  $('gate-pers').onclick=()=>signIn('personal');
  $('off-work').onclick=()=>enterWorkspace('work');
  $('off-pers').onclick=()=>enterWorkspace('personal');
  $('btn-acct-menu').onclick=()=>$('acct-modal').classList.add('open');
  $('am-close').onclick=()=>$('acct-modal').classList.remove('open');
  $('am-conn').onclick=()=>{$('acct-modal').classList.remove('open');if(acct)signIn(acct.id);};
  $('am-sync').onclick=async()=>{$('acct-modal').classList.remove('open');await syncDrive();toast('Synced!');};
  $('am-signout').onclick=signOut;
  $('btn-sync-now').onclick=async()=>{if(!isConn())return signIn(acct.id);await syncDrive();toast('Synced with Drive');};
  $('q-search').addEventListener('input',renderGrid);
  $('m-close').onclick=()=>$('doc-modal').classList.remove('open');
  $('m-copy').onclick=()=>navigator.clipboard.writeText($('m-text').value).then(()=>toast('OCR text copied'));
  $('m-save').onclick=async()=>{
    const id=$('m-id').value, arr=getItems(), it=arr.find(x=>x.id===id);
    if(it){it.title=$('m-title').value.trim()||it.title;it.folder=$('m-folder').value;it.tag=$('m-tag').value.trim();it.text=$('m-text').value;setItems(arr);renderChips();renderGrid();await pushIndex();}
    $('doc-modal').classList.remove('open'); toast('Saved');
  };
  $('m-del').onclick=async()=>{if(!confirm('Remove from Vault index? (Original file remains safe in Drive)'))return;setItems(getItems().filter(x=>x.id!==$('m-id').value));renderChips();renderGrid();await pushIndex();$('doc-modal').classList.remove('open');toast('Removed');};

  const savedKey=localStorage.getItem(ACTIVE_KEY);
  if(savedKey&&ACCTS[savedKey]) enterWorkspace(savedKey);
  return {getAcct:()=>acct,isConn,getItems,setItems,uploadFile,pushIndex,renderChips,renderGrid,toast};
})();
