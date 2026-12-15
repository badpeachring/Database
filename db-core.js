window.VAULT=(()=>{
  const $=id=>document.getElementById(id);
  const CID='744394455846-q20ai91erndhf77ukrjr04530ergmh5r.apps.googleusercontent.com';
  const ACTIVE_KEY='vault_active_acct_v2';
  const ACCTS={
    work:{
      id:'work',name:'The Bespoke Renewal',email:'thebespokerenewal@gmail.com',
      rootFolder:'TBR_Work_Database',indexFile:'tbr-work-index.json',
      invIndexFile:'tbr-inventory-index.json',scannerInboxFile:'tbr-scanner-inbox.json',
      storeKey:'db_work_items_v2',sessKey:'vault_sess_work_v3',
      tagLabel:'Zoo / Facility',tagPlaceholder:'e.g. Detroit Zoo',
      folders:[{id:'Historical',label:'Historical'},{id:'Bids & Specs',label:'Bids & Specs'},{id:'Diagnostics',label:'Diagnostics'},{id:'Contracts',label:'Contracts'},{id:'General',label:'General'}]
    },
    personal:{
      id:'personal',name:'Seth McNab (Master)',email:'sethmcnab13@gmail.com',
      rootFolder:'Personal_Vault_Database',indexFile:'personal-vault-index.json',
      invIndexFile:'personal-inventory-index.json',scannerInboxFile:'personal-scanner-inbox.json',
      storeKey:'db_personal_items_v2',sessKey:'vault_sess_pers_v3',
      tagLabel:'Category / Note',tagPlaceholder:'e.g. 2026 Taxes, Truck',
      folders:[{id:'Taxes & Legal',label:'Taxes & Legal'},{id:'Receipts',label:'Receipts'},{id:'Home & Vehicles',label:'Home & Vehicles'},{id:'Medical',label:'Medical'},{id:'Personal',label:'Personal'}]
    }
  };
  let acct=null, sess={token:'',email:'',exp:0,rootId:'',subIds:{}}, activeFolder='all', sharedWorkDocs=[];
  const toast=m=>{const t=$('toast');t.textContent=m;t.style.display='block';clearTimeout(window._vt);window._vt=setTimeout(()=>t.style.display='none',2500);};
  const esc=s=>String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const isConn=()=>!!(sess.token&&sess.exp>Date.now());
  const getItems=()=>{if(!acct)return[];try{return JSON.parse(localStorage.getItem(acct.storeKey)||'[]');}catch{return[];}};
  function setItems(arr){
    if(!acct) return;
    if(window.VAULT_INTEL) arr.forEach(x=>window.VAULT_INTEL.autoEnrichDoc(x));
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
    $('acct-pill-txt').textContent=ok?'Drive On':'Offline';
    $('am-name').textContent=acct.name;
    $('am-email').textContent=acct.email;
    $('am-stat').textContent=ok?'Connected to Google Drive ('+acct.rootFolder+')':'Offline — tap Reconnect Drive';
  }
  function switchMainTab(which){
    const isInv=which==='inv';
    $('tab-docs').classList.toggle('active',!isInv);
    $('tab-inv').classList.toggle('active',isInv);
    $('view-docs').classList.toggle('hidden',isInv);
    $('view-inv').classList.toggle('hidden',!isInv);
    $('dock-docs').classList.toggle('hidden',isInv);
    $('dock-inv').classList.toggle('hidden',!isInv);
    if(isInv) window.VAULT_INV?.render();
  }
  function enterWorkspace(key){
    acct=ACCTS[key]; sharedWorkDocs=[];
    localStorage.setItem(ACTIVE_KEY,key);
    document.body.classList.toggle('acct-personal',key==='personal');
    $('gate-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    activeFolder='all';
    $('st-tag-lbl').textContent=acct.tagLabel; $('st-tag').placeholder=acct.tagPlaceholder;
    $('m-tag-lbl').textContent=acct.tagLabel; $('m-tag').placeholder=acct.tagPlaceholder;
    const opts=acct.folders.map(f=>`<option value='${esc(f.id)}'>${esc(f.label)}</option>`).join('');
    $('st-folder').innerHTML=opts; $('m-folder').innerHTML=opts;
    loadSess(acct); updateChrome(); renderChips(); renderGrid();
    window.VAULT_INV?.onWorkspaceChange(acct);
  }
  function signOut(){
    if(sess.token&&window.google?.accounts?.oauth2){try{google.accounts.oauth2.revoke(sess.token,()=>{});}catch{}}
    if(acct) localStorage.removeItem(acct.sessKey);
    localStorage.removeItem(ACTIVE_KEY);
    acct=null; sharedWorkDocs=[]; sess={token:'',email:'',exp:0,rootId:'',subIds:{}};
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
      scope:'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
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
  async function findFolderByName(name){
    if(!isConn()) return '';
    const q=encodeURIComponent(`name='${name.replace(/'/g,"\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const r=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&includeItemsFromAllDrives=true&supportsAllDrives=true`);
    return (r?await r.json():{}).files?.[0]?.id||'';
  }
  async function getTargetFolderId(folderName){
    if(!isConn()) return '';
    if(!sess.rootId){sess.rootId=await ensureFolder(acct.rootFolder); saveSess();}
    if(!folderName) return sess.rootId;
    if(!sess.subIds[folderName]){sess.subIds[folderName]=await ensureFolder(folderName,sess.rootId); saveSess();}
    return sess.subIds[folderName]||sess.rootId;
  }
  async function readDriveJson(fileName,folderId=''){
    if(!isConn()) return null;
    const pq=folderId?` and '${folderId}' in parents`:'';
    const q=encodeURIComponent(`name='${fileName.replace(/'/g,"\\'")}' and trashed=false${pq}`);
    const fr=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&includeItemsFromAllDrives=true&supportsAllDrives=true`);
    const eid=(fr?await fr.json():{}).files?.[0]?.id||'';
    if(!eid) return null;
    const r=await dFetch(`https://www.googleapis.com/drive/v3/files/${eid}?alt=media`);
    if(!r||!r.ok) return null;
    try{return await r.json();}catch{return null;}
  }
  async function writeDriveJson(fileName,folderId,obj){
    if(!isConn()||!folderId) return false;
    const q=encodeURIComponent(`name='${fileName.replace(/'/g,"\\'")}' and '${folderId}' in parents and trashed=false`);
    const fr=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const eid=(fr?await fr.json():{}).files?.[0]?.id||'';
    const body=JSON.stringify(obj,null,2);
    if(eid){
      await dFetch(`https://www.googleapis.com/upload/drive/v3/files/${eid}?uploadType=media`,{method:'PATCH',headers:{'Content-Type':'application/json'},body});
    }else{
      const fd=new FormData();
      fd.append('metadata',new Blob([JSON.stringify({name:fileName,mimeType:'application/json',parents:[folderId]})],{type:'application/json'}));
      fd.append('file',new Blob([body],{type:'application/json'}));
      await dFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',{method:'POST',body:fd});
    }
    return true;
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
    const cleanItems=getItems().map(({thumb,...rest})=>rest);
    await writeDriveJson(acct.indexFile,rid,{vault:acct.id,updatedAt:new Date().toISOString(),items:cleanItems});
  }
  async function syncDrive(){
    if(!isConn()||!acct) return toast('Reconnect Drive first');
    const rid=await getTargetFolderId('');
    // 1. Merge remote documents index
    const remoteIdx=await readDriveJson(acct.indexFile,rid);
    if(remoteIdx&&Array.isArray(remoteIdx.items)){
      const local=getItems(), map=new Map();
      remoteIdx.items.forEach(x=>map.set(x.id,x));
      local.forEach(x=>map.set(x.id,{...(map.get(x.id)||{}),...x}));
      setItems([...map.values()].sort((a,b)=>(b.ts||0)-(a.ts||0)));
    }
    // 2. Auto-ingest any documents pushed from Scanner app inbox!
    const scInbox=await readDriveJson(acct.scannerInboxFile,rid);
    if(scInbox&&Array.isArray(scInbox.docs)&&scInbox.docs.length){
      const local=getItems(), map=new Map();
      local.forEach(x=>map.set(x.id,x));
      scInbox.docs.forEach(d=>{if(!map.has(d.id)) map.set(d.id,{...d,ts:d.ts||Date.now()});});
      setItems([...map.values()].sort((a,b)=>(b.ts||0)-(a.ts||0)));
    }
    // 3. In Personal Master Key mode, also read shared TBR_Work_Database docs (read-only overlay!)
    sharedWorkDocs=[];
    if(acct.id==='personal'){
      const sharedId=await findFolderByName('TBR_Work_Database');
      if(sharedId){
        const wDocs=await readDriveJson('tbr-work-index.json',sharedId);
        if(wDocs&&Array.isArray(wDocs.items)) sharedWorkDocs=wDocs.items.map(d=>({...d,_sharedWork:true}));
      }
    }
    await pushIndex(); renderChips(); renderGrid();
    // 4. Trigger Inventory Sync & Lay A Weigh® feed publish
    if(window.VAULT_INV) await window.VAULT_INV.syncWithDrive();
  }
  function getCombinedDocs(){
    const own=getItems();
    return acct?.id==='personal'?[...own,...sharedWorkDocs]:own;
  }
  function renderChips(){
    if(!acct) return;
    const all=getCombinedDocs();
    const chips=[{id:'all',label:`All (${all.length})`},...acct.folders.map(f=>({id:f.id,label:`${f.label} (${all.filter(x=>x.folder===f.id).length})`}))];
    if(acct.id==='personal'&&sharedWorkDocs.length) chips.push({id:'__shared_work',label:`💼 Shared TBR (${sharedWorkDocs.length})`});
    $('folder-chips').innerHTML=chips.map(c=>`<button class='chip ${activeFolder===c.id?'active':''}' data-fc='${esc(c.id)}'>${esc(c.label)}</button>`).join('');
    $('folder-chips').querySelectorAll('[data-fc]').forEach(b=>b.onclick=()=>{activeFolder=b.dataset.fc;renderChips();renderGrid();});
  }
  function renderGrid(){
    if(!acct) return;
    window.VAULT_INTEL?.renderSummary();
    const q=($('q-search').value||'').trim().toLowerCase(), all=getCombinedDocs();
    const matched=all.filter(x=>{
      if(activeFolder==='__shared_work'&&!x._sharedWork) return false;
      if(activeFolder!=='all'&&activeFolder!=='__shared_work'&&x.folder!==activeFolder) return false;
      const cTxt=(x.contacts||[]).map(c=>[c.name,c.role,c.phone,c.email].join(' ')).join(' ');
      return !q||[x.title,x.folder,x.tag,x.text,x.date,x.docDate,x.jobStatus,x.followUp,x.sqFt,cTxt].join(' ').toLowerCase().includes(q);
    });
    const shown=window.VAULT_INTEL?window.VAULT_INTEL.filterAndSortDocs(matched):matched;
    $('d-count').textContent=`${shown.length} document${shown.length===1?'':'s'}`;
    if(!shown.length){
      $('doc-grid').innerHTML=`<div class='empty' style='grid-column:1/-1'><b>No documents found</b>Tap <b>Scan Pages</b> below, <b>Import PDF</b>, or pull stacks from your HP 4200e via <b>Scanner</b>.</div>`;
      return;
    }
    $('doc-grid').innerHTML=shown.map(x=>`<div class='dcard' data-id='${x.id}' data-sh='${x._sharedWork?'1':'0'}'><div class='dthumb'>${x.thumb?`<img src='${x.thumb}' alt=''>`:`<div class='pdf-ic'><svg width='28' height='28' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/></svg>${x.pages?x.pages+' pg PDF':'PDF'}</div>`}${x._sharedWork?`<span class='cloud-tag shared'>💼 TBR</span>`:''}<span class='cloud-tag ${x.driveLink?'':'loc'}'>${x.driveLink?'Drive':'Local'}</span></div><div class='dbody'><b>${esc(x.title)}</b><div class='dmeta'><span>${esc(x.folder)}</span><span>${esc(x.date||'')}</span></div>${x.tag?`<div style='font-size:11px;color:var(--acc);font-weight:600'>${esc(x.tag)}</div>`:''}${window.VAULT_INTEL?window.VAULT_INTEL.cardBadges(x):''}${x.text?`<div class='dsnip'>${esc(x.text.slice(0,95))}</div>`:''}</div></div>`).join('');
    $('doc-grid').querySelectorAll('[data-id]').forEach(el=>el.onclick=()=>openDoc(el.dataset.id,el.dataset.sh==='1'));
  }
  function openDoc(id,isShared){
    const it=(isShared?sharedWorkDocs:getItems()).find(x=>x.id===id); if(!it) return;
    $('m-id').value=it.id; $('m-head').textContent=(isShared?'💼 Shared TBR — ':'')+(it.folder||'Document');
    $('m-title').value=it.title; $('m-folder').value=it.folder||acct.folders[0].id;
    $('m-tag').value=it.tag||''; $('m-text').value=it.text||'';
    $('m-thumb-box').classList.toggle('hidden',!it.thumb);
    if(it.thumb) $('m-thumb').src=it.thumb;
    $('m-drive').classList.toggle('hidden',!it.driveLink);
    $('m-drive').onclick=()=>window.open(it.driveLink,'_blank');
    window.VAULT_INTEL?.populateModal(it,isShared);
    $('m-save').classList.toggle('hidden',isShared);
    $('m-del').classList.toggle('hidden',isShared);
    $('doc-modal').classList.add('open');
  }
  $('tab-docs').onclick=()=>switchMainTab('docs');
  $('tab-inv').onclick=()=>switchMainTab('inv');
  $('gate-work').onclick=()=>signIn('work');
  $('gate-pers').onclick=()=>signIn('personal');
  $('off-work').onclick=()=>enterWorkspace('work');
  $('off-pers').onclick=()=>enterWorkspace('personal');
  $('btn-acct-menu').onclick=()=>$('acct-modal').classList.add('open');
  $('am-close').onclick=()=>$('acct-modal').classList.remove('open');
  $('am-conn').onclick=()=>{$('acct-modal').classList.remove('open');if(acct)signIn(acct.id);};
  $('am-sync').onclick=async()=>{$('acct-modal').classList.remove('open');await syncDrive();toast('Synced Docs & Inventory!');};
  $('am-signout').onclick=signOut;
  $('btn-sync-now').onclick=async()=>{if(!isConn())return signIn(acct.id);await syncDrive();toast('Synced with Drive & Scanner');};
  $('q-search').addEventListener('input',renderGrid);
  $('m-close').onclick=()=>$('doc-modal').classList.remove('open');
  $('m-copy').onclick=()=>navigator.clipboard.writeText($('m-text').value).then(()=>toast('OCR text copied'));
  $('m-save').onclick=async()=>{
    const id=$('m-id').value, arr=getItems(), it=arr.find(x=>x.id===id);
    if(it){it.title=$('m-title').value.trim()||it.title;it.folder=$('m-folder').value;it.tag=$('m-tag').value.trim();it.text=$('m-text').value;window.VAULT_INTEL?.readModalInto(it);setItems(arr);renderChips();renderGrid();await pushIndex();}
    $('doc-modal').classList.remove('open'); toast('Saved');
  };
  $('m-del').onclick=async()=>{if(!confirm('Remove from Vault index? (Original file remains safe in Drive)'))return;setItems(getItems().filter(x=>x.id!==$('m-id').value));renderChips();renderGrid();await pushIndex();$('doc-modal').classList.remove('open');toast('Removed');};
  const savedKey=localStorage.getItem(ACTIVE_KEY);
  if(savedKey&&ACCTS[savedKey]) setTimeout(()=>enterWorkspace(savedKey),0);
  async function listUnindexedDriveFiles(){
    if(!isConn()||!acct) return [];
    const rid=await getTargetFolderId('');
    if(!rid) return [];
    const folders=[{id:rid,name:acct.folders[0].id}];
    const sfQ=encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and '${rid}' in parents and trashed=false`);
    const sfR=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${sfQ}&pageSize=50&fields=files(id,name)`);
    const sfList=(sfR?await sfR.json():{}).files||[];
    sfList.forEach(sf=>{if(!sf.name.startsWith('_')) folders.push({id:sf.id,name:sf.name});});
    const knownIds=new Set(getItems().map(x=>x.driveId).filter(Boolean));
    const validNames=new Set(acct.folders.map(f=>f.id));
    const found=[];
    for(const fl of folders){
      let pt='';
      do{
        const fq=encodeURIComponent(`'${fl.id}' in parents and trashed=false and (mimeType='application/pdf' or mimeType contains 'image/')`);
        const r=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${fq}&pageSize=100&fields=nextPageToken,files(id,name,mimeType,webViewLink)${pt?'&pageToken='+encodeURIComponent(pt):''}`);
        if(!r||!r.ok) break;
        const d=await r.json();
        (d.files||[]).forEach(f=>{
          if(knownIds.has(f.id)) return;
          knownIds.add(f.id);
          found.push({id:f.id,name:f.name,mimeType:f.mimeType,folder:validNames.has(fl.name)?fl.name:acct.folders[0].id,link:f.webViewLink||`https://drive.google.com/file/d/${f.id}/view`});
        });
        pt=d.nextPageToken||'';
      }while(pt);
    }
    return found;
  }
  async function downloadDriveBlob(fileId){
    const r=await dFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
    if(!r||!r.ok) throw new Error('Drive download failed');
    return await r.blob();
  }
  return {getAcct:()=>acct,isConn,getItems,getCombinedDocs,setItems,uploadFile,pushIndex,syncDrive,getTargetFolderId,findFolderByName,readDriveJson,writeDriveJson,listUnindexedDriveFiles,downloadDriveBlob,renderChips,renderGrid,openDoc,toast,signIn};
})();