window.VAULT_INV=(()=>{
  const $=id=>document.getElementById(id);
  const V=window.VAULT;
  const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const DB_NAME='database_master_inv_v1', STORE='items';
  const DOMAINS=[
    {id:'all',label:'All'},{id:'tools',label:'Tools ($)'},{id:'salvage',label:'Salvage'},{id:'pantry',label:'Pantry'},{id:'world_props',label:'3D Props'}
  ];

  let activeAcct=null, ownItems=[], sharedWorkItems=[], activeDomain='all', activeSource='';

  function openDb(){
    return new Promise((res,rej)=>{
      const r=indexedDB.open(DB_NAME,1);
      r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE,{keyPath:'_key'});};
      r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
    });
  }
  function normStatus(it){
    if(it.priceStatus) return it.priceStatus;
    if(Number(it.unitValue||0)<=0) return 'unpriced';
    return it.valueEstimated?'estimated':'verified';
  }
  async function loadLocal(wsId){
    const d=await openDb();
    const all=await new Promise(res=>{const r=d.transaction(STORE,'readonly').objectStore(STORE).getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>res([]);});
    ownItems=all.filter(x=>x._ws===wsId).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  }
  async function putLocal(wsId,item){
    const rec={...item,_ws:wsId,_key:wsId+'::'+item.id,priceStatus:normStatus(item),updatedAt:item.updatedAt||Date.now()};
    const d=await openDb();
    await new Promise((res,rej)=>{const tx=d.transaction(STORE,'readwrite');tx.objectStore(STORE).put(rec);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    const i=ownItems.findIndex(x=>x.id===rec.id);
    if(i!==-1) ownItems[i]=rec; else ownItems.unshift(rec);
    return rec;
  }
  async function delLocal(wsId,id){
    const d=await openDb();
    await new Promise((res,rej)=>{const tx=d.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(wsId+'::'+id);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    ownItems=ownItems.filter(x=>x.id!==id);
  }

  // Deduplicated merge (respecting strict Work privacy wall!)
  async function mergeIncomingItems(list){
    if(!activeAcct||!Array.isArray(list)) return {added:0,updated:0,blocked:0};
    let added=0, updated=0, blocked=0;
    for(const raw of list){
      if(!raw||!raw.name) continue;
      // PRIVACY LOCK: Work workspace physically rejects personal/pantry records
      if(activeAcct.id==='work'&&(raw.owner==='personal'||raw.domain==='pantry'||raw.domain==='worlds')){blocked++;continue;}
      const id=raw.id||('imp_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6));
      const existing=ownItems.find(x=>x.id===id||(raw.serialNum&&x.serialNum&&x.serialNum.toLowerCase()===String(raw.serialNum).toLowerCase())||(raw.assetTag&&x.assetTag&&x.assetTag.toLowerCase()===String(raw.assetTag).toLowerCase())||(raw.barcode&&x.barcode&&raw.domain!=='tools'&&x.barcode===String(raw.barcode)));
      const clean={
        id:existing?existing.id:id,
        owner:activeAcct.id==='work'?'work':(raw.owner||'personal'),
        domain:raw.domain||'salvage',
        assetTag:raw.assetTag||'', brand:raw.brand||'', modelNum:raw.modelNum||'',
        serialNum:raw.serialNum||'', barcode:raw.barcode||'',
        name:String(raw.name).trim(), qty:Math.max(1,Number(raw.qty||1)), qtyApprox:!!raw.qtyApprox,
        unitValue:+Number(raw.unitValue||0).toFixed(2), replacementValue:+Number(raw.replacementValue||0).toFixed(2),
        priceStatus:normStatus(raw), condition:raw.condition||'Good',
        salvageSource:raw.salvageSource||'', location:raw.location||'',
        dimsMm:Array.isArray(raw.dimsMm)?raw.dimsMm:null, specs:raw.specs||{}, notes:raw.notes||'',
        updatedAt:Date.now()
      };
      await putLocal(activeAcct.id,clean);
      if(existing) updated++; else added++;
    }
    return {added,updated,blocked};
  }

  async function pushInventoryToDrive(){
    if(!activeAcct||!V.isConn()) return;
    const rid=await V.getTargetFolderId('');
    // Strip internal keys; Work workspace publishes clean Lay A Weigh® feed (Tools & Salvage ONLY)
    const clean=ownItems.filter(x=>activeAcct.id==='personal'||(x.domain==='tools'||x.domain==='salvage')).map(({_ws,_key,_sharedWork,...rest})=>rest);
    await V.writeDriveJson(activeAcct.invIndexFile,rid,{
      schema:'tardis_database_inventory_v1',
      vault:activeAcct.id,
      layAWeighReady:activeAcct.id==='work',
      updatedAt:new Date().toISOString(),
      count:clean.length,
      items:clean
    });
  }

  async function syncWithDrive(){
    if(!activeAcct||!V.isConn()) return;
    const rid=await V.getTargetFolderId('');
    // 1. Pull own inventory index
    const remote=await V.readDriveJson(activeAcct.invIndexFile,rid);
    if(remote&&Array.isArray(remote.items)) await mergeIncomingItems(remote.items);
    // 2. Auto-ingest compacted Scanner inbox bundle!
    const inbox=await V.readDriveJson(activeAcct.scannerInboxFile,rid);
    let inboxMsg='';
    if(inbox&&Array.isArray(inbox.items)&&inbox.items.length){
      const r=await mergeIncomingItems(inbox.items);
      inboxMsg=` (Scanner: +${r.added} new, ${r.updated} upd)`;
    }
    // 3. Personal Master Key: read-only pull from shared TBR_Work_Database!
    sharedWorkItems=[];
    if(activeAcct.id==='personal'){
      const shId=await V.findFolderByName('TBR_Work_Database');
      if(shId){
        const wInv=await V.readDriveJson('tbr-inventory-index.json',shId);
        if(wInv&&Array.isArray(wInv.items)){
          const ownIds=new Set(ownItems.map(x=>x.id));
          sharedWorkItems=wInv.items.filter(x=>!ownIds.has(x.id)).map(x=>({...x,owner:'work',_sharedWork:true,priceStatus:normStatus(x)}));
        }
      }
    }
    // 4. Write clean index back (Personal NEVER writes to Work Drive!)
    await pushInventoryToDrive();
    render();
    if(inboxMsg) V.toast('Inventory synced'+inboxMsg);
  }

  function getCombined(){
    return activeAcct?.id==='personal'?[...ownItems,...sharedWorkItems]:ownItems;
  }
  function getFiltered(){
    const q=($('inv-search').value||'').trim().toLowerCase(), pf=$('inv-price-filt').value||'all';
    return getCombined().filter(it=>{
      if(activeDomain!=='all'&&it.domain!==activeDomain) return false;
      if(activeSource&&String(it.salvageSource||'').toLowerCase()!==activeSource.toLowerCase()) return false;
      const ps=normStatus(it);
      if(pf==='unpriced'&&ps!=='unpriced'&&ps!=='estimated') return false;
      if(pf==='verified'&&ps!=='verified'&&ps!=='ai') return false;
      if(!q) return true;
      return [it.name,it.brand,it.modelNum,it.assetTag,it.serialNum,it.location,it.salvageSource,it.notes].join(' ').toLowerCase().includes(q);
    });
  }

  function render(){
    if(!activeAcct) return;
    const all=getCombined();
    let ver=0, est=0, unp=0, replTot=0, salvTot=0;
    all.forEach(it=>{
      const q=Number(it.qty||1), tv=q*Number(it.unitValue||0), rv=q*Number(it.replacementValue||it.unitValue||0), ps=normStatus(it);
      if(ps==='verified') ver+=tv; else if(ps==='ai'||ps==='estimated') est+=tv; else unp++;
      replTot+=rv; if(it.domain==='salvage') salvTot+=tv;
    });
    const fmt=n=>'

    const doms=activeAcct.id==='work'?DOMAINS.filter(d=>d.id!=='pantry'):DOMAINS;
    $('inv-domain-chips').innerHTML=doms.map(d=>`<button class='chip ${activeDomain===d.id?'active':''}' data-dm='${d.id}'>${d.label} (${d.id==='all'?all.length:all.filter(x=>x.domain===d.id).length})</button>`).join('');
    $('inv-domain-chips').querySelectorAll('[data-dm]').forEach(b=>b.onclick=()=>{activeDomain=b.dataset.dm;activeSource='';render();});

    // Salvage value by appliance breakdown
    const smap=new Map();
    all.filter(x=>x.domain==='salvage'&&x.salvageSource).forEach(x=>{
      const k=x.salvageSource.trim(); if(!smap.has(k)) smap.set(k,{k,n:0,v:0});
      const e=smap.get(k); e.n++; e.v+=Number(x.qty||1)*Number(x.unitValue||0);
    });
    const srcs=[...smap.values()].sort((a,b)=>b.v-a.v);
    const sStrip=$('inv-salvage-strip');
    if((activeDomain==='all'||activeDomain==='salvage')&&srcs.length){
      sStrip.classList.remove('hidden');
      sStrip.innerHTML=`<div style='font-size:10px;font-weight:800;color:#38bdf8;margin-bottom:6px'>SALVAGED VALUE BY APPLIANCE (TAP TO FILTER):</div><div class='chip-row' style='margin:0;padding:0'>${srcs.map(s=>`<button class='chip ${activeSource===s.k?'active':''}' data-src='${esc(s.k)}'>${esc(s.k)} • $${s.v.toFixed(2)} (${s.n})</button>`).join('')}</div>`;
      sStrip.querySelectorAll('[data-src]').forEach(b=>b.onclick=()=>{activeSource=activeSource===b.dataset.src?'':b.dataset.src;render();});
    } else sStrip.classList.add('hidden');

    $('inv-privacy-note').textContent=activeAcct.id==='work'?'💼 Work-Only Feed -> Lay A Weigh®':('🔑 Master View ('+sharedWorkItems.length+' shared TBR)');
    const rows=getFiltered();
    $('inv-count-lbl').textContent=`${rows.length} of ${all.length} items`;
    const el=$('inv-list'); el.innerHTML='';
    if(!rows.length){
      el.innerHTML=`<div class='empty'><b>No inventory items here yet</b>Use <b>Open Shop Scanner</b> below to shoot tools, screws &amp; pantry items, or tap <b>Import Bundle / CSV</b>.</div>`;
      return;
    }
    rows.slice(0,150).forEach(it=>{
      const ps=normStatus(it), tot=Number(it.qty||1)*Number(it.unitValue||0);
      const bdg=ps==='verified'?'✅ Verified':(ps==='ai'?'🤖 AI':(ps==='estimated'?'⚠️ Est':'❓ Unpriced'));
      const col=(ps==='verified'||ps==='ai')?'#6ee7b7':(ps==='estimated'?'#fde68a':'#fca5a5');
      const card=document.createElement('div'); card.className='icard';
      card.innerHTML=`
        <div class='itop'>
          <div class='imeta'>
            <b>${esc([it.brand,it.name].filter(Boolean).join(' '))}</b>
            <div class='isub'>${it._sharedWork?'💼 SHARED TBR':(it.owner==='work'?'💼 TBR':'🔒 PERS')} • ${esc(it.domain.toUpperCase())}${it.assetTag?' • '+esc(it.assetTag):''}${it.modelNum?' • #'+esc(it.modelNum):''}</div>
            ${it.location||it.salvageSource?`<div class='iloc'>${it.location?'📍 '+esc(it.location):''}${it.salvageSource?' • From '+esc(it.salvageSource):''}</div>`:''}
            ${Array.isArray(it.dimsMm)?`<div style='font-size:10px;color:#6ee7b7;font-family:ui-monospace,monospace;margin-top:2px'>📐 ${it.dimsMm.join('×')}mm</div>`:''}
          </div>
          <div class='iprice'>
            <b style='font-size:13px;color:${col}'>$${tot.toFixed(2)}</b>
            <div style='font-size:10px;color:#94a3b8;font-family:ui-monospace,monospace'>${it.qtyApprox?'~':''}${it.qty}×$${Number(it.unitValue||0).toFixed(2)}</div>
            <div style='font-size:9px;font-weight:800;color:${col}'>${bdg}</div>
          </div>
        </div>`;
      if(!it._sharedWork){
        const acts=document.createElement('div'); acts.className='iacts';
        const mk=(t,c,fn)=>{const b=document.createElement('button');b.className='btn-xs '+c;b.textContent=t;b.onclick=fn;return b;};
        acts.append(
          mk('-1','',async()=>{if(it.qty>1){it.qty--;await putLocal(activeAcct.id,it);render();pushInventoryToDrive();}}),
          mk('+1','',async()=>{it.qty++;await putLocal(activeAcct.id,it);render();pushInventoryToDrive();}),
          mk('Verify $','grn',async()=>{const v=prompt('Verified Unit $ for '+it.name+':',String(it.unitValue||''));if(v!==null&&!isNaN(parseFloat(v))){it.unitValue=+parseFloat(v).toFixed(2);it.priceStatus='verified';await putLocal(activeAcct.id,it);render();pushInventoryToDrive();}}),
          mk('Edit','',()=>openItemModal(it)),
          mk('X','dan',async()=>{if(!confirm('Delete '+it.name+'?'))return;await delLocal(activeAcct.id,it.id);render();pushInventoryToDrive();})
        );
        card.appendChild(acts);
      }
      el.appendChild(card);
    });
  }

  function openItemModal(it=null){
    $('im-id').value=it?.id||'';
    $('im-head').textContent=it?'Edit Inventory Item':'Add Manual Item';
    $('im-domain').value=it?.domain||(activeAcct?.id==='work'?'tools':'salvage');
    $('im-tag').value=it?.assetTag||''; $('im-name').value=it?.name||'';
    $('im-brand').value=it?.brand||''; $('im-model').value=it?.modelNum||'';
    $('im-qty').value=String(it?.qty||1); $('im-price').value=it?.unitValue?String(it.unitValue):'';
    $('im-repl').value=it?.replacementValue?String(it.replacementValue):'';
    $('im-loc').value=it?.location||''; $('im-src').value=it?.salvageSource||'';
    $('im-serial').value=it?.serialNum||''; $('im-cond').value=it?.condition||'Good';
    $('im-notes').value=it?.notes||'';
    $('im-del').classList.toggle('hidden',!it);
    $('inv-modal').classList.add('open');
  }

  $('inv-add-btn').onclick=()=>openItemModal(null);
  $('im-close').onclick=()=>$('inv-modal').classList.remove('open');
  $('im-save').onclick=async()=>{
    const name=$('im-name').value.trim(); if(!name) return V.toast('Enter an item name');
    const dom=$('im-domain').value;
    if(activeAcct.id==='work'&&dom==='pantry') return alert('Pantry items are strictly Personal and blocked from the Work Database.');
    const pr=$('im-price').value.trim(), rp=$('im-repl').value.trim();
    const existing=$('im-id').value?ownItems.find(x=>x.id===$('im-id').value):null;
    const rec={
      ...(existing||{}),
      id:existing?existing.id:('db_'+Date.now().toString(36)),
      owner:activeAcct.id==='work'?'work':'personal',
      domain:dom, assetTag:$('im-tag').value.trim(), name,
      brand:$('im-brand').value.trim(), modelNum:$('im-model').value.trim(),
      qty:Math.max(1,parseInt($('im-qty').value,10)||1),
      unitValue:(pr!==''&&!isNaN(parseFloat(pr)))?+parseFloat(pr).toFixed(2):(existing?.unitValue||0),
      replacementValue:(rp!==''&&!isNaN(parseFloat(rp)))?+parseFloat(rp).toFixed(2):(existing?.replacementValue||0),
      priceStatus:(pr!==''&&!isNaN(parseFloat(pr)))?'verified':(existing?.priceStatus||'unpriced'),
      location:$('im-loc').value.trim(), salvageSource:$('im-src').value.trim(),
      serialNum:$('im-serial').value.trim(), condition:$('im-cond').value, notes:$('im-notes').value.trim()
    };
    await putLocal(activeAcct.id,rec); $('inv-modal').classList.remove('open'); render();
    await pushInventoryToDrive(); V.toast('Saved '+rec.name);
  };
  $('im-del').onclick=async()=>{
    const id=$('im-id').value; if(!id||!confirm('Delete item?')) return;
    await delLocal(activeAcct.id,id); $('inv-modal').classList.remove('open'); render(); await pushInventoryToDrive(); V.toast('Deleted');
  };

  // Universal File Importer (.json Scanner Bundle OR .csv)
  $('inv-import-file').onchange=async e=>{
    const f=e.target.files?.[0]; e.target.value=''; if(!f) return;
    const txt=await f.text();
    try{
      if(/\.csv$/i.test(f.name)){
        const lines=txt.split(/\r?\n/).filter(Boolean);
        const hdr=lines[0].split(',').map(s=>s.replace(/^"|"$/g,'').trim().toLowerCase());
        const parsed=lines.slice(1).map(ln=>{
          const vals=ln.match(/("([^"]|"")*"|[^,]+)/g)||[];
          const get=k=>{const idx=hdr.indexOf(k);return idx>=0?(vals[idx]||'').replace(/^"|"$/g,'').replace(/""/g,'"'):'';};
          return {name:get('name')||get('item'),domain:get('domain')||'tools',brand:get('brand'),modelNum:get('model'),assetTag:get('assettag'),qty:parseInt(get('qty'),10)||1,unitValue:parseFloat(get('unitusd')||get('unitvalueusd'))||0,location:get('location'),salvageSource:get('salvagesource'),notes:get('notes')};
        }).filter(x=>x.name);
        const r=await mergeIncomingItems(parsed); render(); await pushInventoryToDrive();
        return V.toast(`CSV Imported: +${r.added} new, ${r.updated} updated`+(r.blocked?` (${r.blocked} personal blocked)`:''));
      }
      const obj=JSON.parse(txt);
      const list=Array.isArray(obj)?obj:(Array.isArray(obj.items)?obj.items:[]);
      const r=await mergeIncomingItems(list);
      if(Array.isArray(obj.docs)&&obj.docs.length){
        const curDocs=V.getItems(), m=new Map();
        curDocs.forEach(d=>m.set(d.id,d));
        obj.docs.forEach(d=>{if(activeAcct.id==='personal'||d.owner==='work'){if(!m.has(d.id)) m.set(d.id,d);}});
        V.setItems([...m.values()]); V.renderChips(); V.renderGrid(); await V.pushIndex();
      }
      render(); await pushInventoryToDrive();
      V.toast(`Imported +${r.added} new, ${r.updated} updated`+(r.blocked?` (${r.blocked} private blocked)`:''));
    }catch(err){alert('Import failed: '+err.message);}
  };

  $('inv-sync-btn').onclick=async()=>{if(!V.isConn())return V.signIn(activeAcct.id);await V.syncDrive();V.toast('Synced Scanner & Drive!');};
  $('inv-search').addEventListener('input',render);
  $('inv-price-filt').addEventListener('change',render);
  $('inv-ai-copy').onclick=async()=>{
    const rows=getFiltered().filter(x=>!x._sharedWork&&(normStatus(x)==='unpriced'||normStatus(x)==='estimated'));
    const list=rows.length?rows:getFiltered().filter(x=>!x._sharedWork);
    const lines=['=== DATABASE AI APPRAISAL BATCH ===','Return ONLY a JSON array: [{"id":"...","unitValue":45.00,"replacementValue":99.00,"notes":"..."}]',''];
    list.slice(0,60).forEach(it=>lines.push(`- id:${it.id} | ${it.qty}x ${[it.brand,it.modelNum,it.name].filter(Boolean).join(' ')} | ${it.domain} | Cond:${it.condition}${it.salvageSource?' | From:'+it.salvageSource:''}${Array.isArray(it.dimsMm)?' | '+it.dimsMm.join('x')+'mm':''}`));
    const txt=lines.join('\n');
    try{await navigator.clipboard.writeText(txt);V.toast('Copied '+Math.min(60,list.length)+' items for AI appraisal!');}catch{prompt('Copy AI batch:',txt);}
  };
  $('inv-ai-import').onclick=async()=>{
    const raw=prompt('Paste the JSON price array from Gemini:'); if(!raw) return;
    try{
      const arr=JSON.parse(raw.replace(/```json|```/g,'').trim());
      let n=0;
      for(const u of arr){
        const it=ownItems.find(x=>x.id===u.id||(u.assetTag&&x.assetTag===u.assetTag));
        if(!it) continue;
        if(typeof u.unitValue==='number'){it.unitValue=+u.unitValue.toFixed(2);it.priceStatus='ai';}
        if(typeof u.replacementValue==='number') it.replacementValue=+u.replacementValue.toFixed(2);
        if(u.brand) it.brand=String(u.brand); if(u.modelNum) it.modelNum=String(u.modelNum);
        if(u.notes) it.notes=it.notes?(it.notes+' | '+u.notes):String(u.notes);
        await putLocal(activeAcct.id,it); n++;
      }
      render(); await pushInventoryToDrive(); V.toast('🤖 Applied AI prices to '+n+' items!');
    }catch(e){alert('Invalid JSON: '+e.message);}
  };
  $('inv-csv-btn').onclick=()=>{
    const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const rows=getFiltered();
    const out=[['ID','Owner','Domain','Code','Brand','Model','Serial','Name','Qty','UnitUSD','TotalUSD','ReplUSD','Status','Condition','Source','Location','DimsMM','Notes'].join(',')];
    rows.forEach(it=>out.push([it.id,it.owner,it.domain,it.assetTag||'',it.brand||'',it.modelNum||'',it.serialNum||'',it.name,it.qty||1,Number(it.unitValue||0).toFixed(2),(Number(it.qty||1)*Number(it.unitValue||0)).toFixed(2),Number(it.replacementValue||0).toFixed(2),normStatus(it),it.condition||'',it.salvageSource||'',it.location||'',Array.isArray(it.dimsMm)?it.dimsMm.join('x'):'',it.notes||''].map(q).join(',')));
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([out.join('\n')],{type:'text/csv'}));
    a.download=`database-${activeAcct.id}-inventory-${new Date().toISOString().slice(0,10)}.csv`; a.click();
    V.toast('Exported CSV Valuation Ledger!');
  };

  async function onWorkspaceChange(acct){
    activeAcct=acct; activeDomain='all'; activeSource=''; sharedWorkItems=[];
    if(!acct) return;
    await loadLocal(acct.id);
    render();
  }
  return {onWorkspaceChange,syncWithDrive,render};
})();+Number(n||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
    $('inv-val-grid').innerHTML=`
      <div class='vbox'><small style='color:#6ee7b7'>✅ Verified ($)</small><b>${fmt(ver)}</b><span>Repl: ${fmt(replTot)}</span></div>
      <div class='vbox'><small style='color:#fde68a'>🤖 AI / Est</small><b>${fmt(est)}</b><span>Salvage: ${fmt(salvTot)}</span></div>
      <div class='vbox'><small style='color:#fca5a5'>Needs Price</small><b>${unp} items</b><span>Total: ${all.length}</span></div>`;

    const doms=activeAcct.id==='work'?DOMAINS.filter(d=>d.id!=='pantry'):DOMAINS;
    $('inv-domain-chips').innerHTML=doms.map(d=>`<button class='chip ${activeDomain===d.id?'active':''}' data-dm='${d.id}'>${d.label} (${d.id==='all'?all.length:all.filter(x=>x.domain===d.id).length})</button>`).join('');
    $('inv-domain-chips').querySelectorAll('[data-dm]').forEach(b=>b.onclick=()=>{activeDomain=b.dataset.dm;activeSource='';render();});

    // Salvage value by appliance breakdown
    const smap=new Map();
    all.filter(x=>x.domain==='salvage'&&x.salvageSource).forEach(x=>{
      const k=x.salvageSource.trim(); if(!smap.has(k)) smap.set(k,{k,n:0,v:0});
      const e=smap.get(k); e.n++; e.v+=Number(x.qty||1)*Number(x.unitValue||0);
    });
    const srcs=[...smap.values()].sort((a,b)=>b.v-a.v);
    const sStrip=$('inv-salvage-strip');
    if((activeDomain==='all'||activeDomain==='salvage')&&srcs.length){
      sStrip.classList.remove('hidden');
      sStrip.innerHTML=`<div style='font-size:10px;font-weight:800;color:#38bdf8;margin-bottom:6px'>SALVAGED VALUE BY APPLIANCE (TAP TO FILTER):</div><div class='chip-row' style='margin:0;padding:0'>${srcs.map(s=>`<button class='chip ${activeSource===s.k?'active':''}' data-src='${esc(s.k)}'>${esc(s.k)} • $${s.v.toFixed(2)} (${s.n})</button>`).join('')}</div>`;
      sStrip.querySelectorAll('[data-src]').forEach(b=>b.onclick=()=>{activeSource=activeSource===b.dataset.src?'':b.dataset.src;render();});
    } else sStrip.classList.add('hidden');

    $('inv-privacy-note').textContent=activeAcct.id==='work'?'💼 Work-Only Feed -> Lay A Weigh®':('🔑 Master View ('+sharedWorkItems.length+' shared TBR)');
    const rows=getFiltered();
    $('inv-count-lbl').textContent=`${rows.length} of ${all.length} items`;
    const el=$('inv-list'); el.innerHTML='';
    if(!rows.length){
      el.innerHTML=`<div class='empty'><b>No inventory items here yet</b>Use <b>Open Shop Scanner</b> below to shoot tools, screws &amp; pantry items, or tap <b>Import Bundle / CSV</b>.</div>`;
      return;
    }
    rows.slice(0,150).forEach(it=>{
      const ps=normStatus(it), tot=Number(it.qty||1)*Number(it.unitValue||0);
      const bdg=ps==='verified'?'✅ Verified':(ps==='ai'?'🤖 AI':(ps==='estimated'?'⚠️ Est':'❓ Unpriced'));
      const col=(ps==='verified'||ps==='ai')?'#6ee7b7':(ps==='estimated'?'#fde68a':'#fca5a5');
      const card=document.createElement('div'); card.className='icard';
      card.innerHTML=`
        <div class='itop'>
          <div class='imeta'>
            <b>${esc([it.brand,it.name].filter(Boolean).join(' '))}</b>
            <div class='isub'>${it._sharedWork?'💼 SHARED TBR':(it.owner==='work'?'💼 TBR':'🔒 PERS')} • ${esc(it.domain.toUpperCase())}${it.assetTag?' • '+esc(it.assetTag):''}${it.modelNum?' • #'+esc(it.modelNum):''}</div>
            ${it.location||it.salvageSource?`<div class='iloc'>${it.location?'📍 '+esc(it.location):''}${it.salvageSource?' • From '+esc(it.salvageSource):''}</div>`:''}
            ${Array.isArray(it.dimsMm)?`<div style='font-size:10px;color:#6ee7b7;font-family:ui-monospace,monospace;margin-top:2px'>📐 ${it.dimsMm.join('×')}mm</div>`:''}
          </div>
          <div class='iprice'>
            <b style='font-size:13px;color:${col}'>$${tot.toFixed(2)}</b>
            <div style='font-size:10px;color:#94a3b8;font-family:ui-monospace,monospace'>${it.qtyApprox?'~':''}${it.qty}×$${Number(it.unitValue||0).toFixed(2)}</div>
            <div style='font-size:9px;font-weight:800;color:${col}'>${bdg}</div>
          </div>
        </div>`;
      if(!it._sharedWork){
        const acts=document.createElement('div'); acts.className='iacts';
        const mk=(t,c,fn)=>{const b=document.createElement('button');b.className='btn-xs '+c;b.textContent=t;b.onclick=fn;return b;};
        acts.append(
          mk('-1','',async()=>{if(it.qty>1){it.qty--;await putLocal(activeAcct.id,it);render();pushInventoryToDrive();}}),
          mk('+1','',async()=>{it.qty++;await putLocal(activeAcct.id,it);render();pushInventoryToDrive();}),
          mk('Verify $','grn',async()=>{const v=prompt('Verified Unit $ for '+it.name+':',String(it.unitValue||''));if(v!==null&&!isNaN(parseFloat(v))){it.unitValue=+parseFloat(v).toFixed(2);it.priceStatus='verified';await putLocal(activeAcct.id,it);render();pushInventoryToDrive();}}),
          mk('Edit','',()=>openItemModal(it)),
          mk('X','dan',async()=>{if(!confirm('Delete '+it.name+'?'))return;await delLocal(activeAcct.id,it.id);render();pushInventoryToDrive();})
        );
        card.appendChild(acts);
      }
      el.appendChild(card);
    });
  }

  function openItemModal(it=null){
    $('im-id').value=it?.id||'';
    $('im-head').textContent=it?'Edit Inventory Item':'Add Manual Item';
    $('im-domain').value=it?.domain||(activeAcct?.id==='work'?'tools':'salvage');
    $('im-tag').value=it?.assetTag||''; $('im-name').value=it?.name||'';
    $('im-brand').value=it?.brand||''; $('im-model').value=it?.modelNum||'';
    $('im-qty').value=String(it?.qty||1); $('im-price').value=it?.unitValue?String(it.unitValue):'';
    $('im-repl').value=it?.replacementValue?String(it.replacementValue):'';
    $('im-loc').value=it?.location||''; $('im-src').value=it?.salvageSource||'';
    $('im-serial').value=it?.serialNum||''; $('im-cond').value=it?.condition||'Good';
    $('im-notes').value=it?.notes||'';
    $('im-del').classList.toggle('hidden',!it);
    $('inv-modal').classList.add('open');
  }

  $('inv-add-btn').onclick=()=>openItemModal(null);
  $('im-close').onclick=()=>$('inv-modal').classList.remove('open');
  $('im-save').onclick=async()=>{
    const name=$('im-name').value.trim(); if(!name) return V.toast('Enter an item name');
    const dom=$('im-domain').value;
    if(activeAcct.id==='work'&&dom==='pantry') return alert('Pantry items are strictly Personal and blocked from the Work Database.');
    const pr=$('im-price').value.trim(), rp=$('im-repl').value.trim();
    const existing=$('im-id').value?ownItems.find(x=>x.id===$('im-id').value):null;
    const rec={
      ...(existing||{}),
      id:existing?existing.id:('db_'+Date.now().toString(36)),
      owner:activeAcct.id==='work'?'work':'personal',
      domain:dom, assetTag:$('im-tag').value.trim(), name,
      brand:$('im-brand').value.trim(), modelNum:$('im-model').value.trim(),
      qty:Math.max(1,parseInt($('im-qty').value,10)||1),
      unitValue:(pr!==''&&!isNaN(parseFloat(pr)))?+parseFloat(pr).toFixed(2):(existing?.unitValue||0),
      replacementValue:(rp!==''&&!isNaN(parseFloat(rp)))?+parseFloat(rp).toFixed(2):(existing?.replacementValue||0),
      priceStatus:(pr!==''&&!isNaN(parseFloat(pr)))?'verified':(existing?.priceStatus||'unpriced'),
      location:$('im-loc').value.trim(), salvageSource:$('im-src').value.trim(),
      serialNum:$('im-serial').value.trim(), condition:$('im-cond').value, notes:$('im-notes').value.trim()
    };
    await putLocal(activeAcct.id,rec); $('inv-modal').classList.remove('open'); render();
    await pushInventoryToDrive(); V.toast('Saved '+rec.name);
  };
  $('im-del').onclick=async()=>{
    const id=$('im-id').value; if(!id||!confirm('Delete item?')) return;
    await delLocal(activeAcct.id,id); $('inv-modal').classList.remove('open'); render(); await pushInventoryToDrive(); V.toast('Deleted');
  };

  // Universal File Importer (.json Scanner Bundle OR .csv)
  $('inv-import-file').onchange=async e=>{
    const f=e.target.files?.[0]; e.target.value=''; if(!f) return;
    const txt=await f.text();
    try{
      if(/\.csv$/i.test(f.name)){
        const lines=txt.split(/\r?\n/).filter(Boolean);
        const hdr=lines[0].split(',').map(s=>s.replace(/^"|"$/g,'').trim().toLowerCase());
        const parsed=lines.slice(1).map(ln=>{
          const vals=ln.match(/("([^"]|"")*"|[^,]+)/g)||[];
          const get=k=>{const idx=hdr.indexOf(k);return idx>=0?(vals[idx]||'').replace(/^"|"$/g,'').replace(/""/g,'"'):'';};
          return {name:get('name')||get('item'),domain:get('domain')||'tools',brand:get('brand'),modelNum:get('model'),assetTag:get('assettag'),qty:parseInt(get('qty'),10)||1,unitValue:parseFloat(get('unitusd')||get('unitvalueusd'))||0,location:get('location'),salvageSource:get('salvagesource'),notes:get('notes')};
        }).filter(x=>x.name);
        const r=await mergeIncomingItems(parsed); render(); await pushInventoryToDrive();
        return V.toast(`CSV Imported: +${r.added} new, ${r.updated} updated`+(r.blocked?` (${r.blocked} personal blocked)`:''));
      }
      const obj=JSON.parse(txt);
      const list=Array.isArray(obj)?obj:(Array.isArray(obj.items)?obj.items:[]);
      const r=await mergeIncomingItems(list);
      if(Array.isArray(obj.docs)&&obj.docs.length){
        const curDocs=V.getItems(), m=new Map();
        curDocs.forEach(d=>m.set(d.id,d));
        obj.docs.forEach(d=>{if(activeAcct.id==='personal'||d.owner==='work'){if(!m.has(d.id)) m.set(d.id,d);}});
        V.setItems([...m.values()]); V.renderChips(); V.renderGrid(); await V.pushIndex();
      }
      render(); await pushInventoryToDrive();
      V.toast(`Imported +${r.added} new, ${r.updated} updated`+(r.blocked?` (${r.blocked} private blocked)`:''));
    }catch(err){alert('Import failed: '+err.message);}
  };

  $('inv-sync-btn').onclick=async()=>{if(!V.isConn())return V.signIn(activeAcct.id);await V.syncDrive();V.toast('Synced Scanner & Drive!');};
  $('inv-search').addEventListener('input',render);
  $('inv-price-filt').addEventListener('change',render);
  $('inv-ai-copy').onclick=async()=>{
    const rows=getFiltered().filter(x=>!x._sharedWork&&(normStatus(x)==='unpriced'||normStatus(x)==='estimated'));
    const list=rows.length?rows:getFiltered().filter(x=>!x._sharedWork);
    const lines=['=== DATABASE AI APPRAISAL BATCH ===','Return ONLY a JSON array: [{"id":"...","unitValue":45.00,"replacementValue":99.00,"notes":"..."}]',''];
    list.slice(0,60).forEach(it=>lines.push(`- id:${it.id} | ${it.qty}x ${[it.brand,it.modelNum,it.name].filter(Boolean).join(' ')} | ${it.domain} | Cond:${it.condition}${it.salvageSource?' | From:'+it.salvageSource:''}${Array.isArray(it.dimsMm)?' | '+it.dimsMm.join('x')+'mm':''}`));
    const txt=lines.join('\n');
    try{await navigator.clipboard.writeText(txt);V.toast('Copied '+Math.min(60,list.length)+' items for AI appraisal!');}catch{prompt('Copy AI batch:',txt);}
  };
  $('inv-ai-import').onclick=async()=>{
    const raw=prompt('Paste the JSON price array from Gemini:'); if(!raw) return;
    try{
      const arr=JSON.parse(raw.replace(/```json|```/g,'').trim());
      let n=0;
      for(const u of arr){
        const it=ownItems.find(x=>x.id===u.id||(u.assetTag&&x.assetTag===u.assetTag));
        if(!it) continue;
        if(typeof u.unitValue==='number'){it.unitValue=+u.unitValue.toFixed(2);it.priceStatus='ai';}
        if(typeof u.replacementValue==='number') it.replacementValue=+u.replacementValue.toFixed(2);
        if(u.brand) it.brand=String(u.brand); if(u.modelNum) it.modelNum=String(u.modelNum);
        if(u.notes) it.notes=it.notes?(it.notes+' | '+u.notes):String(u.notes);
        await putLocal(activeAcct.id,it); n++;
      }
      render(); await pushInventoryToDrive(); V.toast('🤖 Applied AI prices to '+n+' items!');
    }catch(e){alert('Invalid JSON: '+e.message);}
  };
  $('inv-csv-btn').onclick=()=>{
    const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const rows=getFiltered();
    const out=[['ID','Owner','Domain','Code','Brand','Model','Serial','Name','Qty','UnitUSD','TotalUSD','ReplUSD','Status','Condition','Source','Location','DimsMM','Notes'].join(',')];
    rows.forEach(it=>out.push([it.id,it.owner,it.domain,it.assetTag||'',it.brand||'',it.modelNum||'',it.serialNum||'',it.name,it.qty||1,Number(it.unitValue||0).toFixed(2),(Number(it.qty||1)*Number(it.unitValue||0)).toFixed(2),Number(it.replacementValue||0).toFixed(2),normStatus(it),it.condition||'',it.salvageSource||'',it.location||'',Array.isArray(it.dimsMm)?it.dimsMm.join('x'):'',it.notes||''].map(q).join(',')));
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([out.join('\n')],{type:'text/csv'}));
    a.download=`database-${activeAcct.id}-inventory-${new Date().toISOString().slice(0,10)}.csv`; a.click();
    V.toast('Exported CSV Valuation Ledger!');
  };

  async function onWorkspaceChange(acct){
    activeAcct=acct; activeDomain='all'; activeSource=''; sharedWorkItems=[];
    if(!acct) return;
    await loadLocal(acct.id);
    render();
  }
  return {onWorkspaceChange,syncWithDrive,render};
})();