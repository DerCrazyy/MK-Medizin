'use strict'
const praxis=()=>auth?.cfg.profil==='Hausarztpraxis',special=()=>['Labor','Radiologie'].includes(auth?.role)
const profile=v=>f('profil','Arbeitsbereich',v,['Klinik','Hausarztpraxis'])
let jobs=[],calendar=[],networkState=null,day=local().slice(0,10),lastFeed=''
const hidden=(key,val)=>`<input type="hidden" name="${key}" value="${e(val)}">`
function clearExtras(){jobs=[];calendar=[];networkState=null;lastFeed='';releaseImage()}
const symptomGroups=['','Bauch und Flanke','Arm und Hand','Bein und Fuß','Atmung','Brustkorb','Schwäche und Allgemeinzustand','Rücken und Wirbelsäule','Neurologische Beschwerden','Bewusstsein','Blutung','Kopf und Gesicht','Sturz und Trauma','Wunde und Haut','Infekt und Fieber','Hals und Ohr','Auge','Allergische Reaktion','Vergiftung','Krampfanfall','Urologie','Gynäkologie','Schwangerschaft','Kinder und Säuglinge','Psychische Krise','Umwelteinwirkung','Verbrennung','Postoperativer Verlauf','Sonstiges']
function triagePanel(x){
 let t=x.triage||{},a=x.werte.at(-1),v=x.werte.at(-2)
 let rule=x.vorschlag||{}
 let advice=rule.stufe?'<div class="notice blue">'+row(tag(rule.stufe),'<b>Vorschlag · '+e(rule.titel)+'</b>',button('Übernehmen','suggest'))+hint('Lokale Regeln · '+rule.version+' · Bei Abweichung Grund angeben.')+'</div>':hint(rule.error||(rule.version?'Keine passende Regel · '+rule.version:'Keine lokalen Regeln hinterlegt.'))
 return advice+hint('MTS-Dokumentation nach dem Verfahren der Einrichtung. Die Stufe legt das geschulte Fachpersonal fest.')+
 (a?`<div class="notice ${t.anzahl===x.werte.length?'blue':''}"><b>${t.anzahl===x.werte.length?'Letzte Messung':'Neue Messwerte prüfen'} · ${stamp(a.messzeit)}</b><div class="trend">${Object.entries(vitalFields).filter(([k])=>a[k]).map(([k,l])=>{let d=v?.[k]?Number(a[k].replace(',','.'))-Number(v[k].replace(',','.')):NaN;return '<div><small>'+e(l)+'</small><b>'+e(a[k])+'</b> '+(isFinite(d)?(d>0?'↑ +':d<0?'↓ ':'→ ')+e(+d.toFixed(2)):'')+'</div>'}).join('')}</div></div>`+f('wertecheck','Beurteilung der aktuellen Messung','',['','Messwerte geprüft'],true):'<p class="notice">Keine Messung dokumentiert.</p>')+
 grid(f('gruppe','Beschwerdegruppe',t.gruppe,symptomGroups),f('indikator','Leitmerkmal / Diskriminator',t.indikator),f('vorstufe','Voreinschätzung',t.stufe||'',['',...ranks]),f('abweichung','Grund bei Abweichung'))}
function checks(x){return box('Sichtungsverlauf',previous(x.sichtungen||[],v=>historyLine(v,tag(v.stufe)+' '+e(v.gruppe)+' · '+e(v.begruendung)+hint(v.abweichung||'')+(v.messung?hint(valuesText(v.messung)):''))))}
const fonts=['Segoe UI','Arial','Georgia','Consolas','Verdana','Times New Roman'],sizes=['14','16','18','20','22','24','28'],styles=['Normal','Fett','Kursiv','Unterstrichen','Fett und kursiv']
function noteFields(){return grid(f('schrift','Schriftart','Segoe UI',fonts),f('groesse','Größe in Pixeln','16',sizes),f('farbe','Schriftfarbe','#123554','color'),f('stil','Schnitt','Normal',styles))}
function styledNote(v){return `<span data-style="${e(JSON.stringify([v.schrift,v.groesse,v.farbe,v.stil]))}">${e(v.text)}</span>`}
function formatNote(el,[font,size,color,style]){
 if(!el)return
 Object.assign(el.style,{fontFamily:fonts.includes(font)?font:fonts[0],fontSize:(sizes.includes(size)?size:16)+'px',color:/^#[0-9a-f]{6}$/i.test(color)?color:'#123554',fontWeight:style?.includes('Fett')?'bold':'normal',fontStyle:[styles[2],styles[4]].includes(style)?'italic':'normal',textDecoration:style===styles[3]?'underline':'none'})
}
document.addEventListener('input',ev=>{let t=ev.target.form;if(t?.dataset.op==='verlauf')formatNote(t.elements.text,['schrift','groesse','farbe','stil'].map(k=>t.elements[k].value))})
const teamField=()=>'<label>Zuständiges Fachkonto<select name="ziel" id="team"><option value="">Ohne Zuweisung</option></select></label>'
function resultActions(o,i){return row(button('Befund öffnen','result:'+i),o.gesehen?hint('Gelesen von '+o.gesehen):doc()&&o.entscheidung==='Befundet'?button('Gelesen bestätigen','seen:'+i):'')}
function journal(x,two){
 return two(box('Hausärztliche Dokumentation',form('praxis',grid(f('art','Bereich','',['Konsultation','Impfung','Vorsorge','DMP','Dauerdiagnose','Hausbesuch','Überweisung','Heilmittel','Arbeitsunfähigkeit','Rezeptanfrage','Telefonat','Rückruf']),f('datum','Datum',local().slice(0,10),'date',true),f('faellig','Wiedervorlage','','date'),f('status','Bearbeitung','',['Offen','Geplant','Erledigt','Entfällt']))+f('text','Eintrag / Maßnahme / Ziel','','area',true)+hint('Interne Dokumentation. Keine elektronische Übermittlung oder Abrechnung.'),'Eintrag speichern',closed()||!doc())),box('Praxisverlauf',previous(x.praxis||[],(v,i)=>historyLine(v,'<b>'+e(v.art)+' · '+date(v.datum)+'</b> · '+e(v.status)+'<p>'+e(v.text)+'</p>'+(v.erledigt?hint('Erledigt · '+v.by+' · '+stamp(v.erledigt)):v.faellig?hint('Wiedervorlage '+date(v.faellig))+(doc()&&['Offen','Geplant'].includes(v.status)?button('Erledigt','done:'+i):''):'')))))}
async function enhance(){
 try{
 for(const el of $$('[data-style]'))formatNote(el,JSON.parse(el.dataset.style))
 let target=$('#team')
 if(target&&doc()){let {team}=await api('roster');for(let p of team)target.add(new Option(p.role+' · '+p.label+' ('+p.login+')',p.login))}
 target=$('#prior')
 if(target){let {visits}=await api('prior',{id:current.id});target.innerHTML=visits.map(v=>'<div class="line">'+row(button(code(v)+' öffnen','case:'+v.id),stamp(v.ankunft),tag(v.status),e(v.grund))+'</div>').join('')||hint('Keine weiteren verknüpften Fälle.')}
 if($('#fileList'))await listFiles()
 }catch(err){msg(err.message)}
}
function drawJobs(){
 let panel=$('#feed');if(!panel)return
 let build=(list)=>list.map(({id,idx,name,vorname,geb,order:o})=>`<div class="task"><div>${tag(o.entscheidung||o.dringlich)}<small>${stamp(o.at)}</small></div><div><b>${who({name,vorname})}</b><small>${date(geb)} · ${code({id})}</small></div><div><b>${e(o.art)} · ${e(o.frage)}</b><small>${e(o.actor)}</small></div>${button(o.entscheidung?'Lesen':'Bearbeiten','job:'+jobs.findIndex(t=>t.id===id&&t.idx===idx),'primary')}</div>`).join('')||hint('Keine Aufträge.')
 panel.innerHTML=box('Offene Anforderungen',build(jobs.filter(j=>!j.order.entscheidung)))+box('Abgeschlossene Anforderungen',build(jobs.filter(j=>j.order.entscheidung)))
}
async function tasks(){view='tasks';current=null;dirty=false;lastFeed='';shell(title(auth.role+' · Arbeitsliste',button('Aktualisieren','tasks'))+'<div id="feed"></div>');await liveView(true)}
function drawCalendar(){
 let list=calendar.filter(t=>t.von.slice(0,10)<=day&&t.bis.slice(0,10)>=day).sort((a,b)=>a.von.localeCompare(b.von))
 $('#feed').innerHTML=box('Tagesplan · '+date(day),list.map(t=>`<div class="task"><div><b>${e(t.von.slice(11))} – ${e(t.bis.slice(11))}</b>${t.bis.slice(0,10)!==t.von.slice(0,10)?hint(stamp(t.von)+' bis '+stamp(t.bis)):''}<small>${e(t.ressource)}</small></div><div>${tag(t.typ)}<small>${e(t.status)}</small></div><div>${e(t.titel)} ${t.fall?button(code({id:t.fall}),'case:'+t.fall,'light'):''}</div>${button('Bearbeiten','term:'+t.id)}</div>`).join('')||hint('Keine Termine an diesem Tag.'))}
function term(t={}){
 popup(t.id?'Termin bearbeiten':'Neuer Termin',form('term',hidden('id',t.id||0)+hidden('rev',t.rev||0)+grid(f('typ','Art',t.typ,['Sprechstunde','Akut','Labor','Impfung','Vorsorge','Hausbesuch','Kontrolle','Telefon','Notdienst','Freizeit','Urlaub','Sperrzeit']),f('status','Status',t.status,['Geplant','Bestätigt','Anwesend','Erledigt','Abgesagt']),f('von','Beginn',t.von||day+'T09:00','datetime-local',true),f('bis','Ende',t.bis||day+'T09:20','datetime-local',true),f('ressource','Person oder Raum',t.ressource||auth.label,'text',true),f('fall','Fallnummer ohne F-',t.fall||'','number'))+f('titel','Kurzbezeichnung',t.titel,'text',true)+hint('Im gemeinsamen Kalender sichtbar. Keine Diagnosen oder vertraulichen Angaben.')))}
async function openFeed(v){
 view=v;current=null;dirty=false;lastFeed=''
 shell((v==='plan'?title('Kalender',row(button('Vortag','yesterday'),`<input aria-label="Tag" id="day" type="date" value="${day}">`,button('Folgetag','tomorrow'),button('Neuer Termin','term','primary','plus'))):title('Befunde und Wiedervorlagen',button('Aktualisieren','inbox')))+'<div id="feed"></div>')
 if($('#day'))$('#day').onchange=ev=>{if(ev.target.value){day=ev.target.value;drawCalendar()}}
 await liveView(true)}
async function liveView(first=false){
 let v=view;if(modal.open&&!first){if($('#fileList'))await listFiles(true);return}
 let res=await api(v,{refresh:!first})
 if(v!==view||!$('#feed')||modal.open)return
 let str=JSON.stringify(res);if(lastFeed===str)return;lastFeed=str
 if(v==='tasks'){jobs=res.tasks;drawJobs()}
 if(v==='plan'){calendar=res.events;drawCalendar()}
 if(v==='inbox')$('#feed').innerHTML=box('Noch zu prüfen',res.rows.map(t=>'<div class="task">'+button(code(t)+' · '+t.name,'case:'+t.id)+tag(t.kind)+'<div>'+e(t.text)+'</div>'+button('Öffnen','jump:'+t.id+'-'+t.tab)+'</div>').join('')||hint('Keine offenen Einträge.'))
}

async function netz(data={}){
 let a=networkState=await api('netz',data),n=a.active
 popup('Netzzugang · Hauptrechner',n?'<p>Erreichbar, solange dieser Dienst läuft.</p><strong>'+e(n.url)+'</strong><p>SHA-256 · gültig bis '+date(n.until)+'</p><p class="pre">'+e(n.fingerprint)+'</p>'+row(button('Öffentliches Zertifikat','certificate'),button('Netzzugang beenden','netstop')):hint('Nur in einem geschützten internen Netz starten. Zertifikat vor dem Anmelden über die IT prüfen und vertrauen. Keine Portweiterleitung ins Internet.')+(a.ips.length?row(...a.ips.map(ip=>button('HTTPS starten · '+ip,'netstart:'+ip))):hint('Keine private IPv4-Adresse verfügbar.')))
}
async function extraSubmit(op,d){
 if(op==='term'){await api(op,{data:d});modal.close();day=d.von.slice(0,10);await openFeed('plan');return true}
 if(op==='return'){let r=await api('return',{id:current.id,rev:current.rev,...d});modal.close();await load(r.id,'aufnahme');msg('Stammdaten und Allergien erneut prüfen.');return true}
 if(op==='result'){await api('result',{id:+d.id,idx:+d.idx,text:d.text,messreihe:labValues()});modal.close();await tasks();msg('Befund an die Akte übergeben.');return true}
 return false
}
const extraActions=['done','tasks','job','result','seen','return','plan','term','tomorrow','yesterday','netz','certificate','netstart','netstop','inbox','jump']
async function extended(a,arg){
 if(dirty&&!['result','netz','certificate','netstart','netstop'].includes(a))return msg('Bitte zuerst speichern.')
 if(a==='netz')return netz()
 if(a==='netstart')return netz({start:arg})
 if(a==='netstop')return netz({stop:true})
 if(a==='certificate')return downloadBlob(new Blob([Uint8Array.from(atob(networkState.active.cert),c=>c.charCodeAt(0))]),'MK-Server.cer')
 if(a==='plan'||a==='inbox')return openFeed(a)
 if(a==='jump'){let [id,k]=arg.split('-');return load(+id,k)}
 if(a==='tasks')return tasks()
 if(a==='term')return term(calendar.find(t=>t.id===+arg))
 if(['tomorrow','yesterday'].includes(a)){let t=new Date(day+'T12:00');t.setDate(t.getDate()+(a==='tomorrow'?1:-1));day=local(+t).slice(0,10);$('#day').value=day;drawCalendar();return}
 if(a==='return')return popup('Wiedervorstellung · '+code(current),form('return',hint('Neuer Fall für '+current.aufnahme.vorname+' '+current.aufnahme.name+'. Identität und bisherige Angaben erneut prüfen.')+f('grund','Neuer Vorstellungsgrund','','text',true)+f('transport','Ankunftsart','',['Zu Fuß','Rettungsdienst mit Blaulicht','Rettungsdienst ohne Blaulicht','Privater Pkw','Verlegung','Sonstige','Unbekannt']),'Neuen Fall anlegen'))
 if(a==='job'){
 let j=jobs[+arg],o=j.order
 popup(o.art+' · '+code(j),'<b>'+who(j)+' · '+date(j.geb)+'</b><p class="pre">'+e(o.frage)+'</p>'+attachments(j.id,j.idx,!o.entscheidung)+(o.entscheidung?'<p class="pre">'+e(o.ergebnis)+'</p>':form('result',hidden('id',j.id)+hidden('idx',j.idx)+(o.art==='Labor'?labTable():'')+f('text','Befund mit Probenzeit, Messwerten, Einheiten und Referenzbereichen','','area',true),'Befund abschließen')))
 return listFiles()}
 if(a==='result'){let o=current.auftrag[+arg];return popup(o.art+' · '+code(current),'<b>'+e(o.frage)+'</b><p class="pre">'+e(o.ergebnis)+'</p>'+labReport(o)+hint(o.by+' · '+stamp(o.done))+attachments(current.id,+arg,false,true)),listFiles()}
 if(a==='seen'||a==='done'){current=await api('write',{id:current.id,rev:current.rev,kind:a==='seen'?'quittung':'erledigt',data:{index:arg}});showCase()}
}

function labTable(){
 return '<details class="mt"><summary>Einzelwerte erfassen</summary><div id="labRows"></div><button type="button" id="addValue">Wert hinzufügen</button></details>'
}
document.addEventListener('click',ev=>{
 if(ev.target.id==='addValue'){
 const line=document.createElement('div')
 line.className='labRow'
 line.innerHTML=['Parameter','Ergebnis','Einheit','Referenzbereich'].map(s=>'<label>'+s+'<input maxlength="100"></label>').join('')+'<label>Kennzeichnung<select>'+opts(['','Im Bereich','Erhöht','Erniedrigt','Kritisch'])+'</select></label><button type="button" aria-label="Wert entfernen">×</button>'
 line.querySelector('button').onclick=()=>line.remove()
 $('#labRows').appendChild(line)
 line.querySelector('input').focus()
 }
})
function labValues(){
 return $$('.labRow').map(line=>Array.from(line.querySelectorAll('input,select'),el=>el.value.trim()))
}
function labReport(o){
 return o.messreihe?.length?'<div class="scroll"><table><thead><tr><th>Parameter</th><th>Ergebnis</th><th>Einheit</th><th>Referenz</th><th>Hinweis</th></tr></thead><tbody>'+o.messreihe.map(row=>'<tr>'+row.map(val=>'<td>'+e(val)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':''
}

