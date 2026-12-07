(()=>{
  const $=id=>document.getElementById(id);
  const CID='744394455846-q20ai91erndhf77ukrjr04530ergmh5r.apps.googleusercontent.com';
  const VAULTS={
    work:{label:'WORK DRIVE STORAGE (thebespokerenewal@gmail.com)',hint:'thebespokerenewal@gmail.com',lockEmail:'thebespokerenewal@gmail.com',rootFolder:'TBR_Work_Database',indexFile:'tbr-work-index.json',storeKey:'db_work_items_v1',sessKey:'db_work_sess_v1',folders:['01_Historical','02_Bids_&_Specs','03_Diagnostics','04_Contracts','05_General']},
    personal:{label:'PERSONAL DRIVE STORAGE (Private Gmail)',hint:'',lockEmail:'',rootFolder:'Personal_Database',indexFile:'personal-vault-index.json',storeKey:'db_personal_items_v1',sessKey:'db_personal_sess_v1',folders:['Taxes_&_Legal','Receipts','Home_&_Vehicles','Medical','General']}
  };
  let mode='work', sess={token:'',email:'',exp:0,folderId:''};

  const toast=m=>{const t=$('toast');t.textContent=m;t.style.display='block';clearTimeout(window._dt);window._dt=setTimeout(()=>t.style.display='none',2400);};
  const V=()=>VAULTS[mode];
  const getItems=()=>{try{return JSON.parse(localStorage.getItem(V().storeKey)||'[]');}catch{return[];}};
  const setItems=a=>localStorage.setItem(V().storeKey,JSON.stringify(a));
  const isConn=()=>!!(sess.token&&sess.exp>Date.now());
  const esc=s=>String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

  function restoreSess(){
    sess={token:'',email:'',exp:0,folderId:''};
    try{const s=JSON.parse(localStorage.getItem(V().sessKey)||'null');if(s&&s.token&&s.exp>Date.now()) sess=s;}catch{}
    updateChrome();
  }
  function saveSess(){localStorage.setItem(V().sessKey,JSON.stringify(sess));updateChrome();}
  function updateChrome(){
    const b=$('btn-drive'), ok=isConn();
    b.textContent=ok?`● ${sess.email.split('@')[0]}`:'● Connect Drive';
    b.classList.toggle('on',ok);
    $('v-label').textContent=V().label;
  }

  function loadGis(){return new Promise((res,rej)=>{if(window.google?.accounts?.oauth2)return res();const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=res;s.onerror=()=>rej(new Error('Google login failed'));document.head.appendChild(s);});}
  async function connectDrive(){
    try{await loadGis();}catch(e){return toast(e.message);}
    const v=V();
    google.accounts.oauth2.initTokenClient({
      client_id:CID, hint:v.hint, scope:'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file',
      callback:async resp=>{
        if(resp.error) return toast('Auth error: '+resp.error);
        const info=await(await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:'Bearer '+resp.access_token}})).json();
        if(v.lockEmail&&(info.email||'').toLowerCase()!==v.lockEmail) return alert('Work Vault is locked to '+v.lockEmail+'. Switch to Personal Vault for other accounts.');
        sess={token:resp.access_token,email:info.email||'',exp:Date.now()+((Number(resp.expires_in)||3500)-60)*1000,folderId:''};
        saveSess(); await ensureFolder(); await pullIndex(); toast('Connected: '+sess.email);
      }
    }).requestAccessToken({prompt:'select_account'});
  }

  async function dFetch(url,opts={}){if(!isConn())return null;const r=await fetch(url,{...opts,headers:{...(opts.headers||{}),Authorization:'Bearer '+sess.token}});if(r.status===401){sess={token:'',email:'',exp:0,folderId:''};localStorage.removeItem(V().sessKey);updateChrome();toast('Reconnect Drive');return null;}return r;}

  async function ensureFolder(){
    if(!isConn()) return '';
    if(sess.folderId) return sess.folderId;
    const q=encodeURIComponent(`name='${V().rootFolder}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const r=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const d=r?await r.json():{};
    if(d.files?.[0]?.id){sess.folderId=d.files[0].id;saveSess();return sess.folderId;}
    const cr=await dFetch('https://www.googleapis.com/drive/v3/files',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:V().rootFolder,mimeType:'application/vnd.google-apps.folder'})});
    const cd=cr?await cr.json():{};
    sess.folderId=cd.id||''; saveSess(); return sess.folderId;
  }

  async function uploadRealFileToDrive(file,title){
    if(!isConn()) return {id:'',link:''};
    const fid=await ensureFolder();
    const meta={name:title+(file.name.match(/\.[^.]+$/)?.[0]||''),parents:fid?[fid]:[]};
    const fd=new FormData();
    fd.append('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
    fd.append('file',file);
    const r=await dFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',{method:'POST',body:fd});
    if(!r||!r.ok) return {id:'',link:''};
    const d=await r.json();
    return {id:d.id||'',link:d.webViewLink||`https://drive.google.com/file/d/${d.id}/view`};
  }

  async function pushIndex(){
    if(!isConn()) return;
    const fid=await ensureFolder();
    const q=encodeURIComponent(`name='${V().indexFile}' and trashed=false`);
    const fr=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const existing=(fr?await fr.json():{}).files?.[0]?.id||'';
    const body=JSON.stringify({vault:mode,updatedAt:new Date().toISOString(),items:getItems()},null,2);
    if(existing){
      await dFetch(`https://www.googleapis.com/upload/drive/v3/files/${existing}?uploadType=media`,{method:'PATCH',headers:{'Content-Type':'application/json'},body});
    }else{
      const fd=new FormData();
      fd.append('metadata',new Blob([JSON.stringify({name:V().indexFile,mimeType:'application/json',parents:fid?[fid]:[]})],{type:'application/json'}));
      fd.append('file',new Blob([body],{type:'application/json'}));
      await dFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',{method:'POST',body:fd});
    }
  }

  async function pullIndex(){
    if(!isConn()) return;
    const q=encodeURIComponent(`name='${V().indexFile}' and trashed=false`);
    const fr=await dFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    const id=(fr?await fr.json():{}).files?.[0]?.id||'';
    if(!id){await pushIndex();return;}
    const r=await dFetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
    if(!r||!r.ok) return;
    const d=await r.json();
    if(Array.isArray(d.items)){setItems(d.items);renderList();}
  }

  async function pdfToText(file){
    if(!window.pdfjsLib){
      await new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';s.onload=res;s.onerror=rej;document.head.appendChild(s);});
      window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
    let out=''; const maxP=Math.min(pdf.numPages,15);
    for(let p=1;p<=maxP;p++){
      $('v-status').textContent=`OCR PDF p${p}/${maxP}...`;
      const pg=await pdf.getPage(p), tc=await pg.getTextContent();
      const native=tc.items.map(i=>i.str).join(' ').trim();
      if(native.length>25){out+=`\n--- Page ${p} ---\n${native}`;}
      else if(window.Tesseract){
        const vp=pg.getViewport({scale:1.5}), cv=document.createElement('canvas');
        cv.width=vp.width;cv.height=vp.height;await pg.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
        const res=await window.Tesseract.recognize(cv.toDataURL('image/jpeg',0.8),'eng');
        out+=`\n--- Page ${p} ---\n${(res.data.text||'').trim()}`;
      }
    }
    return out.trim();
  }

  async function handleUpload(files){
    const arr=[...(files||[])]; if(!arr.length) return;
    const folder=$('f-folder').value, tag=$('f-tag').value.trim();
    for(let i=0;i<arr.length;i++){
      const f=arr[i], baseName=f.name.replace(/\.[^.]+$/,'')||`Scan_${Date.now()}`;
      $('v-status').textContent=`Scanning ${i+1}/${arr.length}...`;
      let text='';
      try{
        if(/\.pdf$/i.test(f.name)||f.type==='application/pdf') text=await pdfToText(f);
        else if(window.Tesseract){
          const res=await window.Tesseract.recognize(f,'eng',{logger:m=>{if(m.status==='recognizing text')$('v-status').textContent=`OCR ${Math.round(m.progress*100)}%`;}});
          text=(res.data.text||'').trim();
        }
      }catch{}
      $('v-status').textContent=isConn()?'Uploading file to Drive...':'Saving locally...';
      const title=tag?`${tag} — ${baseName}`:baseName;
      const up=await uploadRealFileToDrive(f,title);
      const items=getItems();
      items.unshift({id:'doc_'+Date.now()+'_'+i,title,folder,tag,text,fileName:f.name,driveId:up.id,driveLink:up.link,date:new Date().toLocaleDateString('en-US')});
      setItems(items); renderList();
    }
    if(isConn()) await pushIndex();
    $('v-status').textContent='Ready';
    toast(isConn()?`Uploaded ${arr.length} file(s) to Drive!`:`Indexed ${arr.length} file(s) locally (Connect Drive to upload)`);
  }

  function populateFolders(){
    const fs=V().folders;
    $('f-folder').innerHTML=fs.map(x=>`<option>${x}</option>`).join('');
    $('m-folder').innerHTML=fs.map(x=>`<option>${x}</option>`).join('');
    $('q-folder').innerHTML=`<option value='all'>All Folders</option>`+fs.map(x=>`<option>${x}</option>`).join('');
  }

  function renderList(){
    const q=($('q-search').value||'').trim().toLowerCase(), fl=$('q-folder').value||'all', all=getItems();
    const shown=all.filter(x=>(fl==='all'||x.folder===fl)&&(!q||[x.title,x.folder,x.tag,x.text,x.date].join(' ').toLowerCase().includes(q)));
    $('d-count').textContent=`${shown.length} of ${all.length}`;
    $('d-list').innerHTML=shown.length?shown.map(x=>`<div class='doc-row' data-id='${x.id}'><div><span class='tag'>${esc(x.folder)}</span><b style='font-size:13px'>${esc(x.title)}</b></div><div class='muted' style='margin-top:3px'>${x.date} • ${x.driveLink?'☁️ Stored in Drive':'📱 Local index only'}${x.tag?' • '+esc(x.tag):''}</div>${x.text?`<div class='muted' style='margin-top:4px;color:#cbd5e1'>${esc(x.text.slice(0,110))}...</div>`:''}</div>`).join(''):`<div class='muted' style='text-align:center;padding:16px'>No documents yet. Tap the button above to scan or upload.</div>`;
    $('d-list').querySelectorAll('[data-id]').forEach(el=>el.onclick=()=>openModal(el.dataset.id));
  }

  function openModal(id){
    const it=getItems().find(x=>x.id===id); if(!it) return;
    $('m-id').value=it.id;$('m-title').value=it.title;$('m-folder').value=it.folder;$('m-tag').value=it.tag||'';$('m-text').value=it.text||'';
    $('m-open-drive').style.display=it.driveLink?'block':'none';
    $('m-open-drive').onclick=()=>window.open(it.driveLink,'_blank');
    $('m-doc').classList.add('open');
  }

  function switchVault(next){
    mode=next;
    document.body.classList.toggle('personal',mode==='personal');
    $('sw-work').classList.toggle('active',mode==='work');
    $('sw-personal').classList.toggle('active',mode==='personal');
    populateFolders(); restoreSess(); renderList();
  }

  $('sw-work').onclick=()=>switchVault('work');
  $('sw-personal').onclick=()=>switchVault('personal');
  $('btn-drive').onclick=connectDrive;
  $('f-input').onchange=e=>{handleUpload(e.target.files);e.target.value='';};
  $('q-search').addEventListener('input',renderList);
  $('q-folder').addEventListener('change',renderList);
  $('btn-sync').onclick=async()=>{if(!isConn())return connectDrive();await pushIndex();await pullIndex();toast('Vault synced with Drive!');};
  $('btn-manual').onclick=()=>{
    const title=prompt('Note Title:'); if(!title) return;
    const items=getItems(), id='doc_'+Date.now();
    items.unshift({id,title,folder:$('f-folder').value,tag:$('f-tag').value.trim(),text:'',driveId:'',driveLink:'',date:new Date().toLocaleDateString('en-US')});
    setItems(items); renderList(); openModal(id);
  };
  $('m-close').onclick=()=>$('m-doc').classList.remove('open');
  $('m-save').onclick=async()=>{
    const id=$('m-id').value, items=getItems(), it=items.find(x=>x.id===id);
    if(it){it.title=$('m-title').value.trim();it.folder=$('m-folder').value;it.tag=$('m-tag').value.trim();it.text=$('m-text').value;setItems(items);renderList();if(isConn())await pushIndex();}
    $('m-doc').classList.remove('open'); toast('Saved');
  };
  $('m-copy').onclick=()=>navigator.clipboard.writeText($('m-text').value).then(()=>toast('Copied'));
  $('m-del').onclick=async()=>{if(!confirm('Remove from search index? (File stays safe in Drive)'))return;setItems(getItems().filter(x=>x.id!==$('m-id').value));renderList();if(isConn())await pushIndex();$('m-doc').classList.remove('open');toast('Removed');};

  switchVault('work');
})();
