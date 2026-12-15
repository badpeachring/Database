(()=>{
  const $=id=>document.getElementById(id);
  const V=window.VAULT;
  let pages=[], curIdx=0, filterMode='doc', busy=false;
  function readDataUrl(file){return new Promise(res=>{const r=new FileReader();r.onload=e=>res(e.target.result||'');r.onerror=()=>res('');r.readAsDataURL(file);});}
  function loadImg(src){return new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src;});}
  async function renderEnhanced(rawSrc,rot,mode,maxW=1400){
    const img=await loadImg(rawSrc);
    const swap=(rot%180)!==0;
    const sc=Math.min(1,maxW/Math.max(img.width,img.height));
    const w=Math.round(img.width*sc), h=Math.round(img.height*sc);
    const cv=document.createElement('canvas');
    cv.width=swap?h:w; cv.height=swap?w:h;
    const ctx=cv.getContext('2d');
    ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,cv.width,cv.height);
    ctx.save(); ctx.translate(cv.width/2,cv.height/2); ctx.rotate(rot*Math.PI/180); ctx.drawImage(img,-w/2,-h/2,w,h); ctx.restore();
    if(mode==='doc'||mode==='bw'){
      const im=ctx.getImageData(0,0,cv.width,cv.height), d=im.data;
      for(let i=0;i<d.length;i+=4){
        const lum=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
        if(mode==='bw'){
          const v=lum>152?255:(lum<95?0:Math.max(0,Math.min(255,(lum-95)*4.5)));
          d[i]=d[i+1]=d[i+2]=v;
        }else{
          for(let c=0;c<3;c++){
            let v=(d[i+c]-128)*1.38+142;
            d[i+c]=v>236?255:(v<0?0:v);
          }
        }
      }
      ctx.putImageData(im,0,0);
    }
    return cv.toDataURL('image/jpeg',0.82);
  }
  async function makeSmallThumb(src){
    const img=await loadImg(src);
    const sc=Math.min(1,320/img.width), cv=document.createElement('canvas');
    cv.width=Math.round(img.width*sc); cv.height=Math.round(img.height*sc);
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
    return cv.toDataURL('image/jpeg',0.65);
  }
  async function updateStudioView(){
    if(!pages.length) return;
    const p=pages[curIdx];
    p.out=await renderEnhanced(p.raw,p.rot,filterMode,1400);
    $('st-preview').src=p.out;
    ['orig','doc','bw'].forEach(k=>$('st-f-'+k).classList.toggle('on',filterMode===k));
    $('st-strip').innerHTML=pages.map((pg,i)=>`<div class='pthumb ${i===curIdx?'active':''}' data-pi='${i}'><img src='${pg.out||pg.raw}'><span>${i+1}</span></div>`).join('');
    $('st-strip').querySelectorAll('[data-pi]').forEach(el=>el.onclick=()=>{curIdx=+el.dataset.pi;updateStudioView();});
  }
  async function addCameraFile(file){
    if(!file) return;
    const raw=await readDataUrl(file); if(!raw) return;
    pages.push({raw,rot:0,out:''});
    curIdx=pages.length-1;
    $('studio-modal').classList.add('open');
    await updateStudioView();
  }
  function detectFacility(text){
    if(V.getAcct()?.id!=='work') return '';
    const low=(text||'').toLowerCase();
    try{
      const zoos=JSON.parse(localStorage.getItem('law_zoos_v1')||'[]');
      for(const z of zoos){
        const nm=(z.name||'').toLowerCase();
        if(nm.length>=4&&low.includes(nm)) return z.name;
      }
    }catch{}
    const m=(text||'').match(/([A-Z][A-Za-z'&\-\s]{2,26}\s(?:Zoo|Aquarium|Wildlife|Sanctuary|BioPark|Park|Museum))/);
    return m?m[1].trim():'';
  }
  async function compileAndSaveStudio(){
    if(busy||!pages.length) return;
    busy=true;
    const pr=$('st-prog'); pr.style.display='block';
    try{
      const {jsPDF}=window.jspdf;
      const pdf=new jsPDF({unit:'pt',format:'letter'});
      const W=pdf.internal.pageSize.getWidth(), H=pdf.internal.pageSize.getHeight();
      let ocrAll='';
      for(let i=0;i<pages.length;i++){
        pr.textContent=`Processing page ${i+1} of ${pages.length} (Filter & OCR)...`;
        const out=await renderEnhanced(pages[i].raw,pages[i].rot,filterMode,1500);
        pages[i].out=out;
        if(i>0) pdf.addPage();
        const im=await loadImg(out);
        const ratio=Math.min((W-24)/im.width,(H-24)/im.height);
        const dw=im.width*ratio, dh=im.height*ratio;
        pdf.addImage(out,'JPEG',(W-dw)/2,(H-dh)/2,dw,dh);
        if(window.Tesseract){
          try{
            const r=await window.Tesseract.recognize(out,'eng',{logger:m=>{if(m.status==='recognizing text')pr.textContent=`Page ${i+1}/${pages.length} OCR ${Math.round(m.progress*100)}%`;}});
            ocrAll+=(pages.length>1?`\n--- Page ${i+1} ---\n`:'')+(r.data.text||'').trim();
          }catch{}
        }
      }
      const text=ocrAll.trim();
      const autoTag=detectFacility(text);
      const tag=$('st-tag').value.trim()||autoTag;
      const folder=$('st-folder').value;
      const firstLine=(text.split(/\r?\n/).map(s=>s.trim()).find(s=>s.length>4)||'');
      const title=$('st-title').value.trim()||(tag?`${tag} — Scan (${new Date().toLocaleDateString('en-US')})`:(firstLine.slice(0,38)||`Scan_${new Date().toISOString().slice(0,10)}`));
      const pdfBlob=pdf.output('blob');
      const fname=title.replace(/[^a-z0-9\-_ ]+/gi,'').replace(/\s+/g,'_').slice(0,48)+'.pdf';
      pr.textContent=V.isConn()?'Uploading multi-page PDF to Drive...':'Saving locally...';
      const up=await V.uploadFile(pdfBlob,fname,folder);
      const thumb=await makeSmallThumb(pages[0].out);
      const items=V.getItems();
      items.unshift({id:'doc_'+Date.now(),ts:Date.now(),title,folder,tag,text,pages:pages.length,thumb,driveId:up.id,driveLink:up.link,date:new Date().toLocaleDateString('en-US')});
      V.setItems(items); await V.pushIndex(); V.renderChips(); V.renderGrid();
      pages=[]; $('st-title').value=''; $('st-tag').value='';
      $('studio-modal').classList.remove('open');
      V.toast(up.link?`Saved ${fname} to Google Drive!`:'Saved locally (Connect Drive to upload)');
    }catch(e){V.toast('Scan error: '+(e.message||'retry'));}
    pr.style.display='none'; busy=false;
  }
  async function pdfFileToTextAndThumb(blob,onProg){
    if(!window.pdfjsLib){
      await new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';s.onload=res;s.onerror=rej;document.head.appendChild(s);});
      window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const pdf=await window.pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise;
    let out='', thumb='';
    const totalP=pdf.numPages;
    const cv=document.createElement('canvas');
    for(let p=1;p<=totalP;p++){
      onProg(`Reading page ${p}/${totalP}...`);
      const pg=await pdf.getPage(p), tc=await pg.getTextContent();
      const native=tc.items.map(i=>i.str).join(' ').trim();
      let imgUrl='';
      if(p===1||native.length<25){
        const vp=pg.getViewport({scale:1.35});
        cv.width=vp.width; cv.height=vp.height;
        await pg.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
        imgUrl=cv.toDataURL('image/jpeg',0.76);
        if(p===1) thumb=await makeSmallThumb(imgUrl);
      }
      if(native.length>=25){out+=`\n--- Page ${p} ---\n${native}`;}
      else if(window.Tesseract&&imgUrl){
        onProg(`OCR page ${p}/${totalP}...`);
        try{const r=await window.Tesseract.recognize(imgUrl,'eng'); out+=`\n--- Page ${p} ---\n${(r.data.text||'').trim()}`;}catch{}
      }
      try{pg.cleanup();}catch{}
    }
    return {text:out.trim(),thumb,pages:totalP};
  }
  async function handleImport(files){
    const arr=[...(files||[])]; if(!arr.length||busy) return;
    busy=true;
    const pr=$('work-prog'); pr.style.display='block';
    const acct=V.getAcct(), folder=acct.folders[0].id;
    try{
      for(let i=0;i<arr.length;i++){
        const f=arr[i], base=f.name.replace(/\.[^.]+$/,'')||`Import_${Date.now()}`;
        let text='', thumb='', pgCount=1;
        if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
          const res=await pdfFileToTextAndThumb(f,m=>pr.textContent=`[${i+1}/${arr.length}] ${base}: ${m}`);
          text=res.text; thumb=res.thumb; pgCount=res.pages;
        }else{
          pr.textContent=`[${i+1}/${arr.length}] Running OCR...`;
          const du=await readDataUrl(f);
          thumb=await makeSmallThumb(du);
          if(window.Tesseract){try{const r=await window.Tesseract.recognize(du,'eng');text=(r.data.text||'').trim();}catch{}}
        }
        const tag=detectFacility(base+'\n'+text);
        const title=base;
        pr.textContent=`[${i+1}/${arr.length}] Uploading to Drive...`;
        const up=await V.uploadFile(f,f.name,folder);
        const items=V.getItems();
        items.unshift({id:'doc_'+Date.now()+'_'+i,ts:Date.now(),title,folder,tag,text,pages:pgCount,thumb,driveId:up.id,driveLink:up.link,date:new Date().toLocaleDateString('en-US')});
        V.setItems(items); V.renderChips(); V.renderGrid();
      }
      await V.pushIndex();
      V.toast(`Imported ${arr.length} file(s)!`);
    }catch(e){V.toast('Import error: '+(e.message||'retry'));}
    pr.style.display='none'; busy=false;
  }
  async function indexDrivePdfs(){
    if(busy) return;
    const acct=V.getAcct();
    if(!acct) return;
    if(!V.isConn()) return V.signIn(acct.id);
    busy=true;
    const pr=$('work-prog'); pr.style.display='block';
    pr.textContent='Checking Google Drive folders for new PDFs...';
    try{
      const files=await V.listUnindexedDriveFiles();
      if(!files.length){
        V.toast('All Drive PDFs are already indexed!');
        pr.style.display='none'; busy=false; return;
      }
      for(let i=0;i<files.length;i++){
        const f=files[i], base=f.name.replace(/\.[^.]+$/,'')||`Scan_${Date.now()}`;
        pr.textContent=`[${i+1}/${files.length}] Downloading ${base}...`;
        const blob=await V.downloadDriveBlob(f.id);
        let text='', thumb='', pgCount=1;
        if(/\.pdf$/i.test(f.name)||f.mimeType==='application/pdf'){
          const res=await pdfFileToTextAndThumb(blob,m=>pr.textContent=`[${i+1}/${files.length}] ${base}: ${m}`);
          text=res.text; thumb=res.thumb; pgCount=res.pages;
        }else{
          pr.textContent=`[${i+1}/${files.length}] OCR ${base}...`;
          const du=await readDataUrl(blob);
          thumb=await makeSmallThumb(du);
          if(window.Tesseract){try{const r=await window.Tesseract.recognize(du,'eng');text=(r.data.text||'').trim();}catch{}}
        }
        const tag=detectFacility(base+'\n'+text);
        const items=V.getItems();
        items.unshift({id:'doc_'+Date.now()+'_'+i,ts:Date.now(),title:base,folder:f.folder,tag,text,pages:pgCount,thumb,driveId:f.id,driveLink:f.link,date:new Date().toLocaleDateString('en-US')});
        V.setItems(items); V.renderChips(); V.renderGrid();
        await V.pushIndex();
      }
      V.toast(`✅ Indexed all pages of ${files.length} Drive PDF(s)!`);
    }catch(e){V.toast('Drive Index Error: '+(e.message||'retry'));}
    pr.style.display='none'; busy=false;
  }
  $('cam-input').onchange=e=>{pages=[];addCameraFile(e.target.files?.[0]);e.target.value='';};
  $('st-add-page').onchange=e=>{addCameraFile(e.target.files?.[0]);e.target.value='';};
  $('pdf-input').onchange=e=>{handleImport(e.target.files);e.target.value='';};
  $('btn-index-drive')?.addEventListener('click',indexDrivePdfs);
  $('st-close').onclick=()=>{pages=[];$('studio-modal').classList.remove('open');};
  $('st-f-orig').onclick=()=>{filterMode='orig';updateStudioView();};
  $('st-f-doc').onclick=()=>{filterMode='doc';updateStudioView();};
  $('st-f-bw').onclick=()=>{filterMode='bw';updateStudioView();};
  $('st-rot').onclick=()=>{if(!pages.length)return;pages[curIdx].rot=(pages[curIdx].rot+90)%360;updateStudioView();};
  $('st-save-pdf').onclick=compileAndSaveStudio;
})();