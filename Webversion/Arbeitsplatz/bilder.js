'use strict'
let viewer=null,imageURL=null,uploading=false
function releaseImage(){
 if(imageURL)URL.revokeObjectURL(imageURL)
 imageURL=null;viewer?.remove();viewer=null
}
function downloadBlob(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function attachments(id,idx,can,filter=false){
 return box('Dokumente und Bildserien',`<div id="fileList" data-id="${id}" data-idx="${idx}" data-filter="${+filter}"></div>${can?'<label class="picker">Dateien oder DICOM-Schichten hinzufügen<input id="picker" type="file" multiple></label>'+hint('Bis 64 MiB je Datei. Patientenbezug und Vollständigkeit vor dem Hinzufügen prüfen. Nur vertrauenswürdige Originale öffnen.')+'<div role="status" id="progress"></div>':''}`)
}
const contextFile=t=>({id:+t.dataset.id,idx:+t.dataset.idx})
async function listFiles(refresh=false){
 let t=$('#fileList');if(!t||uploading)return
 let {files}=await api('files',{...contextFile(t),refresh})
 if(+t.dataset.filter)files=files.filter(v=>v.idx===+t.dataset.idx)
 if(t.dataset.count===String(files.length))return
 t.dataset.count=files.length;t.files=files
 let groups=new Map()
 for(let v of files){let k=v.series||v.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(v)}
 t.innerHTML=Array.from(groups.values()).map(group=>{
 let v=group[0],n=group.length
 let action=(a,f,label)=>`<button type="button" data-file="${a}" data-fid="${f.id}">${label}</button>`
 let block=f=>'<div class="line between"><div>'+e(f.name)+hint(f.actor+' · '+stamp(f.at)+' · '+Math.ceil(f.size/1024)+' KiB'+(f.idx>=0?' · Auftrag '+(f.idx+1):''))+'</div>'+row(f.series?action('single',f,'Einzelbild'):/\.(png|jpe?g|bmp|webp|gif|txt|csv|pdf)$/i.test(f.name)?action('preview',f,'Vorschau'):'',action('download',f,'Original'))+'</div>'
 return n===1?block(v):'<div class="line">'+row('<b>'+e(v.mod)+' · '+n+' Schichten</b>',action('volume',v,'Serie und 3D öffnen'))+'<details><summary>Einzeldateien</summary>'+group.map(block).join('')+'</details></div>'
 }).join('')||hint('Keine Dateien hinterlegt.')
}
async function rawRequest(path,body,more={}){
 let user=auth
 let r=await fetch(path,{method:'POST',headers:{Authorization:user.token,'Content-Type':path==='/api'?'application/json':'application/octet-stream',...more},body})
 if(user!==auth)throw Error('Sitzung beendet.')
 if(!r.ok){let d=await r.json();if(r.status===401)reset(d.error);throw Error(d.error)}
 return r
}
document.addEventListener('change',async ev=>{
 let el=ev.target;if(el.id!=='picker'||!el.files.length||uploading)return
 if(busy){el.disabled=true;while(busy&&el.isConnected)await new Promise(r=>setTimeout(r,40));if(!el.isConnected)return;el.disabled=false}
 let t=$('#fileList'),ctx=contextFile(t),progress=$('#progress'),user=auth
 let files=[...el.files]
 if(files.some(f=>!f.size||f.size>67108864)){msg('Leere oder zu große Datei in Auswahl.');el.value='';return}
 busy=uploading=el.disabled=true
 let done=0
 try{
 for(let file of files){
 if(user!==auth||!t.isConnected)throw Error('Übertragung abgebrochen.')
 progress.textContent='Übertragung · '+(done+1)+' / '+files.length
 await rawRequest('/upload',file,{Fall:ctx.id,Auftrag:ctx.idx,Datei:encodeURIComponent(file.name)})
 done++
 }
 progress.textContent=done+' Dateien gespeichert.'
 }catch(err){progress.textContent=done+' von '+files.length+' gespeichert. '+err.message}
 finally{el.value='';busy=uploading=el.disabled=false;if(t.isConnected)await listFiles().catch(err=>msg(err.message))}
})
document.addEventListener('click',async ev=>{
 let btn=ev.target.closest('[data-file]');if(!btn||busy)return
 let t=$('#fileList'),fid=+btn.dataset.fid,item=t.files.find(n=>n.id===fid),act=btn.dataset.file,img=['single','volume'].includes(act)
 busy=true;btn.disabled=true
 try{
 let user=auth
 let r=await rawRequest('/api',JSON.stringify({op:img?'volume':'download',...contextFile(t),fid,single:act==='single'}))
 let buf=await r.arrayBuffer()
 if(user!==auth||!t.isConnected)return
 if(act==='download')return downloadBlob(new Blob([buf]),item.name)
 releaseImage()
 let dialog=viewer=document.createElement('dialog');document.body.appendChild(dialog);dialog.className='viewer'
 dialog.innerHTML=title((item.mod?item.mod+' · ':'')+item.name,'<button id="leaveViewer">Schließen</button>')+'<div id="image"></div>'
 dialog.onclose=()=>{if(dialog===viewer)releaseImage()};$('#leaveViewer').onclick=()=>dialog.close();dialog.showModal()
 if(img)return scan(buf)
 let ext=item.name.split('.').pop().toLowerCase(),body=$('#image')
 if(['txt','csv'].includes(ext)){body.className='pre';body.textContent=new TextDecoder().decode(buf.slice(0,2000000))+(buf.byteLength>2000000?'\nVorschau gekürzt.':'');return}
 let type=ext==='pdf'?'application/pdf':'image/'+(ext==='jpg'?'jpeg':ext)
 imageURL=URL.createObjectURL(new Blob([buf],{type}))
 if(ext==='pdf'){body.innerHTML='<iframe title="PDF"></iframe>';body.firstChild.src=imageURL;return}
 body.innerHTML='<div class="photo"><img alt="Bildvorschau"></div><label>Zoom<input type="range" min="10" max="500" value="100"></label>'
 body.querySelector('img').src=imageURL;body.querySelector('input').oninput=ev=>body.querySelector('img').style.width=ev.target.value+'%'
 }catch(err){if(viewer)$('#image').textContent=err.message;else msg(err.message)}
 finally{busy=false;btn.disabled=false}
})
function scan(buf){
 let bytes=new Uint8Array(buf),n=bytes.indexOf(10)
 let {stride,shape:[z,y,x],spacing:[sz,sy,sx],low,high,invert}=JSON.parse(new TextDecoder().decode(bytes.slice(0,n)))
 let pixels=new Float32Array(buf.slice(n+1)),multi=z>1,center=(low+high)/2,width=Math.max(1,high-low),angle=.55,pitch=.29
 let planes=multi?[[x,y,z,sx,sy,'Axial'],[x,z,y,sx,sz,'Koronar'],[y,z,x,sy,sz,'Sagittal'],[196,196,1,1,1,'3D · MIP']]:[[x,y,z,sx,sy,'Einzelbild']]
 const range=(id,title,min,max,value,step=1)=>`<label>${title}<input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></label>`
 $('#image').innerHTML=`<div class="bar">${range('center','Fenstermitte',low,Math.max(low+1,high),center,.1)}${range('width','Fensterbreite',.1,width*2,width,.1)}<output id="wl"></output><button id="resetScan">Zurücksetzen</button></div><div class="panes ${multi?'':'one'}">${planes.map(([w,h,d,a,b,t],i)=>`<section><div class="bar"><b>${t}</b><output id="pos${i}"></output><button id="full${i}">Vergrößern</button></div><div class="port"><canvas id="canvas${i}" width="${w}" height="${h}"></canvas></div><div class="bar">${d>1?range('slice'+i,'Schicht',0,d-1,Math.floor(d/2)):''}${range('zoom'+i,'Zoom',.4,6,1,.05)}</div></section>`).join('')}</div>${hint((stride>1?'Vorschau mit reduzierter Auflösung (Faktor '+stride+'). ':'')+'Mausrad zum Zoomen · Ziehen zum Verschieben oder Drehen · 3D als Maximumintensitätsprojektion oder Oberfläche mit einstellbarer Schwelle in reduzierter Auflösung. Schichtvollständigkeit und Orientierung am Original prüfen. Keine diagnostische Freigabe.')}`
 let redraw=[],rotate=null,defaults=[],off=[]
 const shade=p=>{let v=255*((p-center)/width+.5);return invert?255-v:v}
 let surface=false,threshold=(low+high)/2
 function mip(w,h){
 let res=new Float32Array(w*h).fill(low),unit=Math.hypot(x*sx,y*sy,z*sz)/(.94*w)
 let ca=Math.cos(angle),sa=Math.sin(angle),cp=Math.cos(pitch),sp=Math.sin(pitch)
 let nx=sa*cp,ny=ca*cp,nz=sp
 let ds=Math.max(Math.min(sx,sy,sz),unit*.85)
 let dx=nx*ds/sx,dy=ny*ds/sy,dz=nz*ds/sz
 let length=Math.ceil(w*unit/ds)
 for(let row=0;row<h;row++)for(let col=0;col<w;col++){
 let u=(col-w/2)*unit,v=(row-h/2)*unit
 let tx=x/2+(ca*u+sa*sp*v)/sx-length*dx/2,ty=y/2+(-sa*u+ca*sp*v)/sy-length*dy/2,tz=z/2-cp*v/sz-length*dz/2
 let max=low
 for(let k=0;k<length;k++,tx+=dx,ty+=dy,tz+=dz){
 if(tx<0||tx>=x||ty<0||ty>=y||tz<0||tz>=z)continue
 let i=tx|0,j=ty|0,l=tz|0,index=(l*y+j)*x+i,p=pixels[index]
 if(surface&&p>=threshold){
 let gx=((i+1<x?pixels[index+1]:low)-(i?pixels[index-1]:low))/sx,gy=((j+1<y?pixels[index+x]:low)-(j?pixels[index-x]:low))/sy,gz=((l+1<z?pixels[index+x*y]:low)-(l?pixels[index-x*y]:low))/sz
 let light=Math.abs(gx*nx+gy*ny+gz*nz)/(Math.hypot(gx,gy,gz)||1)
 max=low+(high-low)*(.26+.74*light)*(1-.42*k/length)
 break
 }
 if(!surface&&p>max)max=p
 }
 res[row*w+col]=max
 }
 return res
 }
 planes.forEach(([w,h,d,a,b],i)=>{
 const canvas=$('#canvas'+i),ctx=canvas.getContext('2d'),image=ctx.createImageData(w,h),zoom=$('#zoom'+i),slice=$('#slice'+i),pos=$('#pos'+i)
 let offset=off[i]=[0,0],drag=null,projection
 function draw(){
 let k=+(slice?.value||0)
 if(i===3&&!projection)projection=mip(w,h)
 for(let row=0;row<h;row++)for(let col=0;col<w;col++){
 let j=row*w+col,p=i===0?pixels[k*y*x+j]:i===1?pixels[((z-1-row)*y+k)*x+col]:i===2?pixels[((z-1-row)*y+col)*x+k]:projection[j]
 image.data[4*j]=image.data[4*j+1]=image.data[4*j+2]=shade(p);image.data[4*j+3]=255
 }
 ctx.putImageData(image,0,0)
 pos.textContent=i===3?Math.round(angle*180/Math.PI)+'° · '+Math.round(pitch*180/Math.PI)+'°':(k+1)+' / '+d
 }
 function transform(){canvas.style.objectFit='fill';let factor=Math.min(canvas.parentElement.clientWidth/(w*a),canvas.clientHeight/(h*b));canvas.style.width=w*a*factor+'px';canvas.style.transform='translate('+offset[0]+'px,'+offset[1]+'px) scale('+zoom.value+','+(zoom.value*h*b*factor/canvas.clientHeight)+')'}
 if(i===3)rotate=()=>{projection=null;draw()}
 redraw.push(draw);defaults.push(transform);draw();transform()
 zoom.oninput=transform;if(slice)slice.oninput=draw
 canvas.onwheel=ev=>{ev.preventDefault();zoom.value=+zoom.value+(ev.deltaY<0?.12:-.12);transform()}
 canvas.onpointerdown=ev=>{canvas.setPointerCapture(ev.pointerId);drag=[ev.clientX,ev.clientY]}
 canvas.onpointerup=canvas.onpointercancel=()=>drag=null
 canvas.onpointermove=ev=>{
 if(!drag)return
 let dx=ev.clientX-drag[0],dy=ev.clientY-drag[1];drag=[ev.clientX,ev.clientY]
 if(i===3){angle+=dx*.016;pitch+=dy*.016;rotate()}else{offset[0]+=dx;offset[1]+=dy;transform()}
 }
 $('#full'+i).onclick=ev=>{let big=canvas.parentElement.parentElement.classList.toggle('big');for(let s of $$('.panes section'))s.hidden=big&&s!==canvas.parentElement.parentElement;ev.target.textContent=big?'Alle Ansichten':'Vergrößern';defaults.forEach(fn=>fn())}
 })
 if(multi){
 const bar=$('#canvas3').closest('section').querySelector('.bar:last-child')
 bar.insertAdjacentHTML('beforeend','<button id="mode3">Oberfläche</button>'+range('threshold','Schwelle',low,Math.max(low+1,high),threshold,.1))
 const mode=$('#mode3'),slider=$('#threshold')
 function refresh3(){
 mode.textContent=surface?'MIP':'Oberfläche'
 $('#canvas3').closest('section').querySelector('b').textContent=surface?'3D · Oberfläche':'3D · MIP'
 slider.parentElement.style.display=surface?'flex':'none'
 threshold=+slider.value;rotate()
 }
 mode.onclick=()=>{surface=!surface;refresh3()}
 slider.oninput=refresh3;refresh3()
 }
 function windowing(){center=+$('#center').value;width=+$('#width').value;$('#wl').textContent='C '+center.toFixed(1)+' · W '+width.toFixed(1);redraw.forEach(fn=>fn())}
 $('#center').oninput=$('#width').oninput=windowing
 $('#resetScan').onclick=()=>{for(let el of $$('#image input'))el.value=el.defaultValue;angle=.55;pitch=.29;if(surface)$('#mode3').click();else rotate?.();off.forEach(o=>o.fill(0));defaults.forEach(fn=>fn());windowing()}
 windowing()
}


