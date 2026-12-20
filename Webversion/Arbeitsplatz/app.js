'use strict'
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)],app=$('#app'),modal=$('dialog')
const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const paths={plus:'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',list:'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',case:'M3 6h6l2 3h10v11H3Z',person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 5 0 0 1 16 0v2',pulse:'M2 12h5l3-9 4 18 3-9h5',doc:'M5 2h10l5 5v15H5z M14 2v6h6 M9 12h7m-7 5h7',pill:'M5 14 14 5a4 4 0 0 1 6 6l-9 9a4 4 0 0 1-6-6 M9 10l6 6',time:'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18M12 7v5l4 2',shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-6',print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6Z'}
const icon=k=>k?`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`:''
const button=(txt,act,c='',ic='')=>`<button type="button" class="${c}" data-act="${e(act)}">${icon(ic)}${e(txt)}</button>`
const brand='<div class="brand">'+icon('plus')+' M&amp;K <span class="city">Medizin</span></div>',box=(t,b)=>`<section class="box"><h2>${e(t)}</h2><div class="inner">${b}</div></section>`
const grid=(...s)=>'<div class="grid">'+s.join('')+'</div>',hint=s=>'<small class="mt">'+e(s)+'</small>',row=(...a)=>'<div class="row">'+a.join('')+'</div>',title=(t,b='')=>`<div class="title"><h1>${e(t)}</h1>${b}</div>`
const opts=(a,v)=>a.map(y=>`<option ${y===v?'selected':''}>${e(y)}</option>`).join('')
let fieldNames={}
function f(k,label,v='',type='text',required=false){
 fieldNames[k]=label
 const at=`name="${k}" ${required?'required':''}`
 let el=Array.isArray(type)?`<select ${at}>${opts(type,v)}</select>`:type==='area'?`<textarea ${at} maxlength="12000">${e(v)}</textarea>`:`<input type="${type}" ${at} maxlength="${type==='password'?256:500}" value="${e(v)}">`
 return `<label>${e(label)}${required?' *':''}${el}</label>`
}
const form=(op,body,label='Speichern',disabled=false)=>`<form data-op="${op}" autocomplete="off"><fieldset ${disabled?'disabled':''}>${body}<div class="error" role="alert"></div><div class="actions"><button type="submit" class="primary">${label}</button></div></fieldset></form>`
const local=(ms=Date.now())=>{const d=new Date(ms);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const sec=()=>Math.floor(Date.now()/1000),ts=t=>typeof t==='number'?t:Date.parse(t)/1000
const date=v=>v?e(v.slice(0,10).split('-').reverse().join('.')):'–'
const stamp=v=>{if(!v)return '–';let a=typeof v==='number'?local(v*1000):v;return date(a)+' · '+e(a.slice(11,16))}
const code=x=>'F-'+String(x.id).padStart(6,'0'),who=x=>e(x.name+', '+x.vorname)
const ranks=['Rot','Orange','Gelb','Grün','Blau']
const tag=v=>`<span class="tag r${ranks.indexOf(v)}">${e(v||'Offen')}</span>`
const symptoms=['Bauchschmerzen','Arm- oder Handschmerz','Arm- oder Handverletzung','Bein- oder Fußschmerz','Bein- oder Fußverletzung','Atemnot','Brustschmerz (kardial)','Allgemeine Schwäche','Rückenschmerzen','Schlaganfallzeichen','Schwindel','Kopfschmerz','Brustschmerz','Übelkeit','Erbrechen','Ohrenschmerzen','Fieber','Wunde','Husten','Sturz','Schmerzen','Verletzung','Müdigkeit','Hautausschlag','Halsschmerzen','Krampfanfall','Schwellung','Blutung','Durchfall','Schnupfen','Bewusstlosigkeit','Sonstiges']
const setupKey=location.hash.slice(1);history.replaceState(null,'','/')
let auth=null,current=null,view='login',tab='',items=[],rev=-1,archived=false,query='',filter='',sort='Dringlichkeit',prio='',dirty=false,busy=false,lastContact=0,stale=false,epoch=0,lastInput=0,timer,entry,versions=[]
const doc=()=>['Ärztlicher Dienst','Arzt','Ärztin','Hausarzt','Hausärztin','Facharzt','Fachärztin'].includes(auth?.role),desk=()=>auth?.role==='Anmeldung',admin=()=>auth?.role==='Administration',closed=()=>current?.status==='Abgeschlossen'
function msg(t){let n=$('#message');n.hidden=false;n.textContent=t;clearTimeout(timer);timer=setTimeout(()=>n.hidden=true,4500)}
function reset(t){clearExtras();epoch++;auth=current=null;items=[];versions=[];entry=null;dirty=false;view='login';modal.close();modal.innerHTML='';$('#printout')?.remove();login(false,t)}
async function api(op,body={}){
 const user=auth
 let r
 try{r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','Authorization':user?.token||''},body:JSON.stringify({op,...body}),signal:AbortSignal.timeout(12000)})}catch{lastContact=0;tick();throw Error('Dienst nicht erreichbar. Datenstand vor dem nächsten Speichern prüfen.')}
 let data=await r.json()
 if(user!==auth)throw Error('Sitzung gewechselt.')
 if(r.status===401)reset(data.error)
 if(!r.ok){
 let err=data.error||'Vorgang fehlgeschlagen.'
 if(err.startsWith('Bitte ergänzen: '))err='Bitte ergänzen: '+err.split(': ')[1].split(', ').map(k=>fieldNames[k]||Object.values(schemas).flat().find(a=>a[0]===k)?.[1]||k).join(', ')
 throw Error(err)
}
 lastContact=Date.now();return data
}
function login(first,t=''){
 let b=first?profile()+f('clinic','Einrichtung','','text',true)+f('address','Anschrift','','text',true)+f('phone','Telefonzentrale','','text',true)+f('label','Name der Administration','','text',true):''
 app.innerHTML=`<div class="login">${brand}<h1>${first?'Arbeitsplatz einrichten':'Persönliche Anmeldung'}</h1>${first?hint('Erstes Verwaltungskonto anlegen. Medizinische Fachkonten werden anschließend getrennt eingerichtet.'):hint('Webarbeitsplatz · Internes Netz')}${form(first?'setup':'login','<div class="stack">'+b+f('login','Benutzername','','text',true)+f('pw',first?'Passwort (mind. 14 Zeichen)':'Passwort','','password',true)+(first?f('confirm','Passwort bestätigen','','password',true):'')+'</div>',first?'Einrichtung abschließen':'Anmelden')}<p class="notice blue">Zugriff nur für berechtigte Personen. Zugriffe und Änderungen werden protokolliert.</p>${hint(t)}</div>`
}
const menu=[['aufnahme','Stammdaten','person'],['anamnese','Anamnese','doc'],['triage','Einstufung','list'],['werte','Vitalwerte','pulse'],['behandlung','Behandlung','plus'],['auftrag','Diagnostik','case'],['medikament','Medikation','pill'],['verlauf','Notizen & Verlauf','time'],['rechte','Patientenrechte','shield'],['bericht','Arztbrief','doc'],['files','Bildarchiv & Dateien','case'],['praxis','Praxisjournal','doc'],['prior','Weitere Fälle','person'],['history','Versionen','list']]
function shell(content){history.replaceState(null,'','/');
 app.innerHTML=`<header>${brand}<div class="separator"><b>${e(auth.cfg.clinic)}</b><small>${praxis()?'Hausarztpraxis':'Klinik · Notaufnahme'}</small></div><div class="identity"><span class="live" id="live"></span><div><b>${e(auth.label)}</b><small>${e(auth.role)}</small></div>${button('Konto','konto','light','person')}${button('Abmelden','logout')}</div></header>${admin()?'':special()?`<nav>${button('Meine Aufträge','tasks','active','list')}</nav>`:`<nav>${button(praxis()?'Sprechstunde':'Warteliste','board',view==='list'&&!archived?'active':'','list')}${button('Neuaufnahme','new',view==='new'?'active':'','plus')}${button('Archiv','archive',view==='list'&&archived?'active':'','case')}${button('Kalender','plan',view==='plan'?'active':'','time')}${doc()?button('Befunde','inbox',view==='inbox'?'active':'','doc'):''}${current?button(code(current)+' · '+current.aufnahme.name,'case:'+current.id,'active','doc'):''}</nav>`}<main>${content}</main>`
 tick();enhance()
}
function popup(t,b){modal.innerHTML=title(t,button('Schließen','close'))+b;modal.showModal()}
async function manage(data){
 view='admin';const r=data||await api('admin')
 shell(title('Benutzerverwaltung',row(button('Netzzugang','netz'),button('Datenbank sichern','backup','','case')))+`<div class="twocol"><div>${box('Persönliche Zugänge',r.users.map(u=>`<div class="line between"><div><b>${e(u.label)}</b> · ${e(u.login)}<small>${e(u.role)} · ${u.enabled?'Aktiv':'Gesperrt'}</small></div>${u.login!==auth.user?button(u.enabled?'Sperren':'Aktivieren','toggle:'+u.login):''}</div>`).join(''))}${box('Konto hinzufügen',form('create',grid(f('label','Vollständiger Name','','text',true),f('login','Benutzername','','text',true),f('role','Rolle','',['Anmeldung','Pflege','Ärztlicher Dienst','Hausarzt','Hausärztin','MFA','Labor','Radiologie','Administration']),f('pw','Passwort ab 14 Zeichen','','password',true))+hint('Konten sind personenbezogen. Die Administration hat keinen Zugriff auf die Patientenansicht.'),'Konto anlegen'))}${box('Einrichtung und Briefkopf',form('clinic','<div class="stack">'+profile(auth.cfg.profil)+f('clinic','Einrichtung',auth.cfg.clinic,'text',true)+f('address','Anschrift',auth.cfg.address,'text',true)+f('phone','Telefon',auth.cfg.phone,'text',true)+'</div>'+hint('Änderungen sind nur ohne weitere aktive Sitzungen möglich. Bereits freigegebene Briefe behalten ihren Briefkopf.')))}</div>${box('Zugriffsprotokoll · letzte 200 Vorgänge','<div class="scroll">'+r.audit.map(a=>`<div class="line">${e(a.event)} ${a.id?code({id:a.id}):''}<small>${stamp(a.at)} · ${e(a.actor)}</small></div>`).join('')+'</div>')}</div>`)
}


function duration(n){if(!Number.isFinite(n))return '–';let a=Math.max(0,Math.floor(n));return [Math.floor(a/3600),Math.floor(a/60)%60,a%60].map(i=>String(i).padStart(2,'0')).join(':')}
const clock=(a,b)=>`<span class="timer" data-since="${ts(a)}" data-end="${b||0}">${duration((b||sec())-ts(a))}</span>`
function tick(){
 if(view==='list'&&!dirty&&$('[name=ankunft]'))$('[name=ankunft]').value=local()
 if(view==='case'&&!dirty&&$('[name=messzeit]'))$('[name=messzeit]').value=local()
 if($('#live')){let online=Date.now()-lastContact<16000;$('#live').className=online?'live':'live bad';$('#live').textContent=online?'Verbunden · '+new Date(lastContact).toLocaleTimeString('de-DE'):'Verbindung prüfen'}
 $$('[data-since]').forEach(n=>n.textContent=duration((+n.dataset.end||sec())-n.dataset.since))
 $$('[data-age]').forEach(n=>n.textContent='vor '+Math.max(0,Math.floor((sec()-n.dataset.age)/60))+' min')
 $$('[data-due]').forEach(n=>n.classList.toggle('bad',sec()>=+n.dataset.due))
}
function summaryV(v){if(!v)return '<small>Keine Messung</small>';return `<div>${e([v.sys||v.dia?'RR '+(v.sys||'–')+'/'+(v.dia||'–'):'',v.puls?'P '+v.puls:'',v.spo2?'SpO₂ '+v.spo2+'%':'',v.temp?v.temp+' °C':''].filter(Boolean).join(' · ')||'Messung')}</div><small>${stamp(v.ts)} · <span data-age="${v.ts}"></span></small>`}
function stats(){return ['Alle','Aufnahme','Wartet','Aufgerufen','In Behandlung'].map((m,i)=>`<button class="metric ${filter===(i?m:'')?'active':''}" data-act="filter:${i?m:''}"><b>${i?items.filter(x=>x.status===m).length:items.length}</b>${i?m:'Aktive Fälle'}</button>`).join('')}
function rows(){
 const rank=x=>x.stufe?ranks.indexOf(x.stufe):-1
 let list=items.filter(x=>(!filter||filter===x.status)&&(!prio||prio===x.stufe)&&[code(x),x.name,x.vorname,x.vorname+' '+x.name,x.patientnr,x.raum,x.grund,x.arzt,x.geb,date(x.geb)].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
 list.sort((a,b)=>archived?b.final-a.final:sort==='Name'?a.name.localeCompare(b.name,'de'):((sort==='Dringlichkeit'?rank(a)-rank(b):0)||ts(a.ankunft)-ts(b.ankunft)))
 return list.map(x=>`<tr><td>${button(x.name+', '+x.vorname,'case:'+x.id,'light')}<small>${date(x.geb)} · ${code(x)}</small><small>${e(x.patientnr||x.ident)}</small></td>${desk()?'':`<td>${tag(x.stufe)}${x.pruefen&&!x.final?'<small class="bad">Neue Messung prüfen</small>':''}${x.wieder&&!x.start?`<small data-due="${ts(x.wieder)}">Kontrolle ${stamp(x.wieder)}</small>`:''}</td><td>${e(x.grund)}${x.allergie?'<small class="bad">Allergie: '+e(x.allergie)+'</small>':''}${x.isolation?'<small>'+e(x.isolation)+'</small>':''}</td>`}<td>${stamp(x.ankunft)}<small>Erfasst ${stamp(x.created)}</small><small>${e(x.transport)}</small></td><td>${clock(x.ankunft,x.start||x.final)}<small>${x.start?'bis Behandlung':'seit Ankunft'}</small><small>Ab Erfassung ${clock(x.created,x.start||x.final)}</small></td><td>${clock(x.ankunft,x.final)}<small>${x.final?stamp(x.final):e(x.bereich)}</small></td>${desk()?'':'<td>'+summaryV(x.v)+'</td>'}<td>${tag(x.status)}<small>${e([x.raum,x.arzt].filter(Boolean).join(' · '))}</small>${x.neu?'<small class="bad">Neue Befunde · '+x.neu+'</small>':''}${x.offen?'<small>'+x.offen+' Aufträge offen</small>':''}</td><td>${button(archived?'Öffnen':desk()?'Stammdaten':!x.stufe?'Einstufen':x.start?'Zur Akte':'Aufrufen','open:'+x.id)}</td></tr>`).join('')||'<tr><td colspan="10" class="empty">'+(items.length?'Keine passenden Fälle.':archived?'Noch keine abgeschlossenen Fälle.':'Keine aktiven Fälle. Unten einen Patienten aufnehmen.')+'</td></tr>'
}
function admission(a={}){
 const input=(k,t,ty='text',req=false)=>f(k,t,a[k],ty,req)
 return form('aufnahme',`<div class="four">${input('name','Nachname','text',true)}${input('vorname','Vorname','text',true)}${input('geb','Geburtsdatum','date')}${input('geschlecht','Geschlecht',['Keine Angabe','Weiblich','Männlich','Divers'])}${input('patientnr','Patienten-ID / KIS-Nr.')}${input('ident','Identität',['Ungeprüft','Geprüft','Vorläufige Identität'],true)}${f('ankunft','Ankunft',a.ankunft||local(),'datetime-local',true)}${input('transport','Ankunftsart',['Zu Fuß','Rettungsdienst mit Blaulicht','Rettungsdienst ohne Blaulicht','Privater Pkw','Verlegung','Sonstige','Unbekannt'],true)}${input('bereich','Bereich / Fachabteilung')}${input('zuweisung','Zuweisende Stelle')}<div>${input('grund','Vorstellungsgrund')}</div>${input('sprache','Sprache / Dolmetschbedarf')}</div><details class="mt"><summary>Adresse, Kontakt, Versicherung und Hausarztpraxis</summary><div class="four mt">${[['strasse','Straße / Hausnummer'],['plz','PLZ'],['ort','Ort'],['telefon','Telefon'],['kontakt','Kontaktperson / Telefon'],['versicherung','Kostenträger'],['nummer','Mitgliedsnummer'],['ha','Hausarztpraxis'],['abrechnung','Versicherungsstatus']].map(([k,t])=>input(k,t)).join('')}</div></details>${hint('* Pflichtfeld · Bei unbekannter Identität die vor Ort vorgesehene vorläufige Kennung verwenden.') }`,current?'Stammdaten speichern':'Patient aufnehmen',closed())
}
function listPage(){
 shell(title(archived?'Abgeschlossene Fälle':praxis()?'Sprechstunde · Wartezimmer':'Aktuelle Warteliste',row(button('Aktualisieren','refresh','','time'),button('Neuaufnahme','new','primary','plus')))+(archived?'':'<div class="stats" id="stats">'+stats()+'</div>')+`<section class="box"><div class="tools"><input type="search" id="query" aria-label="Suche" placeholder="Name, Fallnummer, Geburtsdatum, Raum …" value="${e(query)}">${archived?'':(desk()?'':'<select aria-label="Stufe" id="prio"><option value="">Alle Stufen</option>'+opts(ranks,prio)+'</select>')+'<select id="sort" aria-label="Sortierung">'+opts(desk()?['Ankunft','Name']:['Dringlichkeit','Ankunft','Name'],sort)+'</select>'}${button('Filter löschen','clear','light')}</div><div class="scroll"><table><thead><tr><th>Patient / Fall</th>${desk()?'':'<th>Stufe</th><th>Anlass / Hinweise</th>'}<th>Ankunft</th><th>Wartezeit</th><th>Aufenthalt</th>${desk()?'':'<th>Letzte Messung</th>'}<th>Status / Platz</th><th>Aktion</th></tr></thead><tbody id="rows">${rows()}</tbody></table></div><div class="footer">Zeit in Stunden, Minuten und Sekunden · Aktualisierung alle 5 Sekunden${desk()?'':' · Werte manuell erfasst, kein Monitor'}</div></section>`+(archived?'':box('Patienteninformationen bei Vorstellung',admission())))
}
function updateRows(){if($('#rows')){$('#rows').innerHTML=rows();if($('#stats'))$('#stats').innerHTML=stats();tick()}}
async function board(archive=false){
 const id=++epoch;archived=archive;query=filter=prio='';sort=desk()||praxis()?'Ankunft':'Dringlichkeit'
 const r=await api('list',{archived});if(id!==epoch)return
 current=null;items=r.items;rev=r.rev;dirty=false;view='list';listPage();scrollTo(0,0)
}


const vitalFields={sys:'RR syst. (mmHg)',dia:'RR diast. (mmHg)',puls:'Puls (/min)',spo2:'SpO₂ (%)',temp:'Temperatur (°C)',atem:'AF (/min)',schmerz:'Schmerz (0–10)',bewusst:'Bewusstseinslage',o2:'Sauerstoffgabe'}
const choices=['Ungeklärt','Nein','Ja','Nicht zutreffend']
const schemas={
 anamnese:[['beginn','Beginn / Dauer'],['verlauf','Verlauf, Auslöser, Begleitsymptome','area'],['vorerkrankung','Relevante Vorerkrankungen','area'],['operationen','Operationen / Vorbehandlungen','area'],['hausmed','Hausmedikation mit Aufnahmedosis','area'],['allergiestatus','Allergiestatus',['Ungeklärt','Keine bekannt','Bekannt']],['allergie','Allergene / Wirkstoffe, mit Komma trennen'],['reaktion','Reaktion / Unverträglichkeit'],['tetanus','Tetanusschutz',['Unbekannt','Dokumentiert','Nicht dokumentiert']],['schwanger','Schwangerschaft',choices],['risiko','Risiken und Warnhinweise'],['isolation','Isolation / Hygienehinweis'],['assistenz','Unterstützungsbedarf / Kommunikation']],
 triage:[['stufe','Dringlichkeit',['',...ranks],true],['verfahren','Verfahren / Version','text',true],['begruendung','Beobachtung und Begründung','area',true],['wieder','Erneute Sichtung am','datetime-local']],
 behandlung:[['arzt','Behandelnde Ärztin / behandelnder Arzt'],['rueckruf','Telefon für Rückfragen'],['diagnose','Hauptdiagnose / Verdachtsdiagnose','area'],['code','Diagnosecode und Sicherheit'],['neben','Nebendiagnosen','area'],['erreger','Infektionen / MRE inklusive Besiedelung','area'],['befunde','Untersuchungsbefund','area'],['therapie','Therapie / Maßnahmen','area'],['prozeduren','Eingriffe und Prozeduren','area'],['epikrise','Epikrise und Behandlungsverlauf','area'],['zustand','Entlassungsbefund','area']],
 rechte:[['aufklaerung','Gespräch, Risiken, Alternativen, Zeitpunkt und Beteiligte','area'],['einwilligung','Einwilligung, Ablehnung oder dokumentierte Ausnahme','area'],['vertreter','Einwilligungsfähigkeit / Vertretung','area'],['datenschutz','Datenschutzhinweise und ausgehändigte Unterlagen','area'],['widerspruch','Widerrufe und Einschränkungen','area'],['weitergabe','Empfänger, Zweck und Grundlage der Übermittlung','area'],['entlassinfo','Information zum Entlassmanagement','area'],['entlassconsent','Einwilligung / Widerruf zum Entlassmanagement','area']],
 bericht:[['typ','Behandlung',['Ambulant','Stationär']],['art','Briefstatus',['Vorläufig','Endgültig']],['ende','Behandlungsende','datetime-local'],['verbleib','Verbleib',['','Nach Hause','Stationäre Aufnahme','Verlegung','Gegen ärztlichen Rat','Sonstiges']],['ziel','Anschlussversorgung / Einrichtung'],['empfaenger','Adressat des Briefs'],['plan','Empfehlung und weiteres Vorgehen','area'],['kontrolle','Kontrolltermin und Anlaufstelle'],['leistungen','Veranlasste Leistungen und Verordnungen','area'],['au','Arbeitsunfähigkeit / Bescheinigung'],['mitgegeben','Mitgegebene Arzneimittel'],['mitbefunde','Mitgegebene Befunde'],['medgrund','Änderungen der Medikation und Gründe','area'],['medplan','Medikationsplan / Aushändigung'],['entlassbedarf','Versorgungsbedarf, Organisation und offene Maßnahmen','area'],['pflege','Pflege und Hilfsmittel'],['reha','Rehabilitation und Beginn'],['komplikation','Komplikationen'],['psychisch','Psychische Belastungen und Maßnahmen'],['beruf','Arbeitsfähigkeit'],['wiedereinstieg','Wiedereingliederung'],['bemerkung','Anmerkungen','area']],
 unfall:[['unfall','Unfallhergang','area'],['unfalltag','Unfalltag','date'],['uv','Unfallversicherungsträger'],['betrieb','Betrieb, Anschrift und Tätigkeit'],['klassifikation','Verletzungsklassifikation / VAV / SAV']],
 medikament:[['stoff','Wirkstoff'],['staerke','Stärke'],['form','Darreichungsform'],['dosis','Dosis und Häufigkeit'],['dauer','Dauer'],['weg','Anwendung / Hinweise'],['anlass','Grund der Verordnung']]
}
schemas.briefkopf=schemas.bericht.slice(0,6)
schemas.empfehlung=schemas.bericht.slice(6,8)
schemas.nachsorge=schemas.bericht.slice(8)
const templates={verlauf:['Die Beschwerden bestehen seit […] und haben sich […] verändert.','Angaben durch […] wegen […].'],befunde:['Bei der Untersuchung am […] zeigte sich […].'],therapie:['Durchgeführt wurde […]. Der anschließende Befund war […].'],epikrise:['Die Aufnahme erfolgte wegen […]. Unter […] zeigte sich […].'],plan:['Kontrollvorstellung am […] bei […].','Bei […] bitte […] kontaktieren.','Ausstehender Befund: […]. Die Rückmeldung übernimmt […] bis […].']}
function renderFields(id,values={}){
 return schemas[id].map(([k,t,type,req])=>'<div>'+f(k,t,values[k]??'',type,req||id==='medikament')+(templates[k]?`<select data-template="${k}" aria-label="Textbaustein für ${t}"><option value="">Textbaustein anfügen …</option>${opts(templates[k])}</select>`:'')+'</div>').join('')
}
function section(id,heading,extra='',end='',label='Speichern'){
 const val={...(current[id]||{})}
 if(id==='behandlung'&&!closed()){val.arzt??=doc()?auth.label:'';val.rueckruf??=auth.cfg.phone}
 return box(heading,form(id,extra+'<div class="grid mt">'+renderFields(id,val)+'</div>'+end,label,closed()||id==='behandlung'&&!doc()))
}
function historyLine(a,t){return `<div class="line"><small>${stamp(a.at)} · ${e(a.actor)}</small><div class="pre">${t}</div></div>`}
const previous=(arr,fn)=>arr.length?arr.map(fn).reverse().join(''):'<small>Keine Einträge vorhanden.</small>'
const medText=m=>[m.stoff,m.staerke,m.form,m.dosis,m.dauer,m.weg,m.anlass].filter(Boolean).join(' · ')
const valuesText=v=>Object.entries(vitalFields).filter(([k])=>v[k]).map(([k,t])=>t+': '+v[k]).join(' · ')
function lastVitals(x){
 let v=x.werte?.at(-1)
 return box('Zuletzt erfasster Zustand',v?`<div class="between"><b>${stamp(v.ts)}</b><span data-age="${v.ts}"></span></div><div class="values mt">${Object.entries(vitalFields).filter(([k])=>v[k]).map(([k,t])=>`<div><small>${t}</small><b>${e(v[k])}</b></div>`).join('')}</div>${hint('Quelle: '+v.quelle+' · '+v.actor+' · Kein Gerätemonitor')}`:'<small>Keine Messung dokumentiert.</small>')
}
function tabContent(){
 let x=current,a=x.anamnese||{},b=x.bericht||{},y=x.aufnahme
 let access=desk()?'':'<div id="lastValues">'+lastVitals(x)+'</div>'
 const detail=box('Vorstellung',`<p class="pre">${e(y.grund||'Kein Grund hinterlegt')}</p>${hint([y.transport,y.zuweisung,y.bereich].filter(Boolean).join(' · '))}${a.symptome?'<p class="mt">'+e(a.symptome)+'</p>':''}${a.risiko?'<p class="notice">'+e(a.risiko)+'</p>':''}`)
 const two=(l,r)=>`<div class="sheetgrid"><div>${l}</div><div>${r}</div></div>`
 let action=closed()?'':box('Platz & Aufruf',form('aktion',grid(f('status','Nächster Status','',x.start?['In Behandlung']:x.status==='Aufgerufen'?['In Behandlung','Wartet','Aufgerufen']:['Aufgerufen','In Behandlung']),f('raum','Raum / Bett',x.raum)) +hint('Der Aufruf aktualisiert den Status an diesem Arbeitsplatz.'),'Status übernehmen'))
 switch(tab){
 case 'aufnahme':return box('Patientendaten und Ankunft',admission(y))
 case 'anamnese':return two(section(tab,'Strukturierte Anamnese',`<input type="hidden" name="symptome" value="${e(a.symptome)}"><div class="chips">${symptoms.map((s,i)=>button(s,'sym:'+i,(a.symptome||'').split(', ').includes(s)?'on':'')).join('')}</div>${hint('Mehrfachauswahl · Nur Fachpersonal legt die Dringlichkeit fest.') }`),detail+access)
 case 'prior':return box('Zugehörige Behandlungsfälle','<div id="prior"></div>')
 case 'files':return attachments(x.id,-1,!closed())
 case 'praxis':return journal(x,two)
 case 'triage':return two(section(tab,'Einstufung durch Fachpersonal',triagePanel(x),'','Stufe dokumentieren')+action,detail+access+checks(x))
 case 'werte':return two(box('Messwerte erfassen',form('werte',grid(f('messzeit','Zeitpunkt der Messung',local(),'datetime-local',true),f('quelle','Quelle / Gerät','Manuelle Eingabe','text',true),...Object.entries(vitalFields).map(([k,t])=>f(k,t)))+hint('Nur tatsächlich gemessene Werte eintragen. Keine automatische Alarmierung.'),'Messung speichern',closed())),access+box('Messverlauf',previous(x.werte,v=>historyLine(v,'Messzeit '+stamp(v.ts)+' · '+e(v.quelle)+'<br>'+e(valuesText(v))))))
 case 'behandlung':return two(section(tab,'Ärztlicher Befund und Maßnahmen'),action+access+detail+box('Anamnese',dataBlock(a)))
 case 'auftrag':return two(box('Untersuchung beauftragen',form('auftrag','<div class="selection"><h3>Untersuchung wählen</h3><div class="chips">'+['Labor','EKG','Sonografie','Röntgen','CT','MRT','Konsil'].map(n=>button(n,'preset')).join('')+'</div></div>'+grid(f('art','Bereich','',['Labor','Bildgebung','EKG','Sonografie','Konsil','Sonstiges']),teamField()+f('dringlich','Priorität','Routine',['Routine','Dringend','Sofort']),f('frage','Untersuchung und Fragestellung','','area',true))+hint('Eine Zuweisung erscheint im persönlichen Eingang des gewählten Fachkontos.'),'Auftrag dokumentieren',closed()||!doc())),box('Aufträge und Befunde',previous(x.auftrag,(o,i)=>historyLine(o,'<b>'+e(o.art)+'</b> · '+e(o.frage)+hint([o.ziel,o.dringlich].filter(Boolean).join(' · '))+(o.entscheidung?'<p>'+e(o.entscheidung)+': '+e(o.ergebnis)+'</p><small>'+e(o.by)+' · '+stamp(o.done)+'</small>'+resultActions(o,i):doc()&&!closed()?button('Bearbeiten','order:'+i):' · Offen')))))
 case 'medikament':return two(box('Medikation dokumentieren',`<p class="notice">Allergien: ${e(a.allergie||a.allergiestatus||'Ungeklärt')}<br>Gesperrt werden exakt übereinstimmende Wirkstoffnamen. Keine Prüfung auf Synonyme, Wechselwirkungen oder Dosierungsfehler.</p>`+form(tab,'<div class="grid">'+renderFields(tab)+'</div><div class="error" id="block"></div>','In Plan aufnehmen',closed()||!doc())),box('Medikationsplan',previous(x.medikament,(m,i)=>historyLine(m,e(medText(m))+(m.abgesetzt?'<p>Abgesetzt: '+e(m.abgesetzt)+' · '+e(m.by)+'</p>':(m.gesperrt?'<p class="notice">Gesperrt · Allergiekonflikt</p>':'')+(doc()&&!closed()?button('Absetzen','stop:'+i):'')))))+box('Hausmedikation',e(a.hausmed||'Keine Angaben')))
 case 'verlauf':return two(box('Verlauf ergänzen',form(tab,f('kategorie','Eintrag','',['Beobachtung','Pflege','Übergabe','Rücksprache','Korrekturhinweis','Sonstiges'])+noteFields()+f('text','Dokumentation','','area',true),'Eintragen',closed()))+access,box('Bisherige Einträge',previous(x.verlauf,v=>historyLine(v,'<b>'+e(v.kategorie)+'</b><br>'+styledNote(v)))))
 case 'rechte':return box('Formulare und Patienteninformation','<div class="row"><a href="https://www.dkgev.de/fileadmin/Mediapool/2_Themen/2.3_Versorgung-Struktur/2.3.3_Entlassmanagement/Patienteninformation_zum_Entlassmanagement.pdf" target="_blank" rel="noopener noreferrer">Patienteninformation · Anlage 1a</a><a href="https://www.dkgev.de/fileadmin/Mediapool/2_Themen/2.3_Versorgung-Struktur/2.3.3_Entlassmanagement/Einwilligung_Entlassmanagement.pdf" target="_blank" rel="noopener noreferrer">Einwilligung · Anlage 1b</a><a href="https://www.dguv.de/medien/formtexte/aerzte/f_2102/f2102.pdf" target="_blank" rel="noopener noreferrer">DGUV F 2102 · stationärer Unfallbericht</a></div>'+hint('Externe PDF-Vorlagen. Ausgefüllte Formulare separat in der zuständigen Akte ablegen.'))+(desk()?'':section(tab,'Aufklärung und Selbstbestimmung',hint('Gespräche, Entscheidungen und Ausnahmen konkret dokumentieren. Erforderliche Erklärungen und Nachweise separat aufbewahren.')))+two(box('Anfrage oder Übergabe dokumentieren',form('auskunft',f('art','Vorgang','',['Einsicht beantragt','Identität geprüft','Aktenkopie','Berichtigung','Widerspruch','Widerruf','Brief ausgehändigt','Übermittlung','Andere Anfrage'])+f('text','Zeitpunkt, Identitätsprüfung, Umfang, Bearbeitungsstand und nächste Schritte','','area',true)+hint('Für die Anmeldung sichtbar. Keine klinischen Einzelheiten eintragen.'),'Vorgang erfassen')),box('Bearbeitungsverlauf',previous(x.auskunft,v=>historyLine(v,e(v.art)+' · '+e(v.text))))+(desk()?'':button('Aktenauszug zur Prüfung','export','','doc')))
 case 'history':return box('Versionen der Behandlungsakte','<div id="versions">Lade Einträge …</div>')
 case 'bericht':return reporting(x)
 }
}
function dataBlock(o){
 return Object.entries(o).filter(([k,v])=>v!==''&&v!=null).map(([k,v])=>`<div class="line"><small>${e(fieldNames[k]||names[k]||k)}</small><div class="pre">${typeof v==='object'?dataBlock(v):e(v)}</div></div>`).join('')
}
const names={id:'Fall',rev:'Version',created:'Erstellt',at:'Zeitpunkt',actor:'Erfasst von',final:'Freigabe',start:'Behandlungsbeginn',aufnahme:'Aufnahme',anamnese:'Anamnese',triage:'Einstufung',werte:'Vitalwerte',verlauf:'Verlauf',medikament:'Medikation',behandlung:'Behandlung',auftrag:'Diagnostik',rechte:'Patientenrechte',auskunft:'Anfragen',bericht:'Bericht',status:'Status',raum:'Platz',ts:'Messzeit',freigabe:'Freigabe durch'}
function showCase(){
 let x=current,a=x.aufnahme,n=x.anamnese||{}
 const links=menu.filter(([k])=>(!desk()||['aufnahme','rechte'].includes(k))&&(k!=='prior'||doc())&&(k!=='praxis'||praxis()||current.praxis?.length))
 shell(`<div class="patient"><div><strong>${who(a)}</strong><small>${date(a.geb)} · ${code(x)} · ${e(a.ident)}</small></div><div><small>Ankunft</small>${stamp(a.ankunft)}</div><div><small>Wartezeit</small>${clock(a.ankunft,x.start||x.final)}</div><div><small>Status / Platz</small>${e(x.status)} ${e(x.raum)}</div>${desk()?'':`<div><small>Stufe</small>${tag(x.triage?.stufe)}</div><div class="allergy"><small>Allergien</small>${e(n.allergie||n.allergiestatus||'Ungeklärt')}</div>`}<div><small>Version ${x.rev}</small>${button('Neu laden','reload','light')}</div></div><div class="notice" id="stale" hidden>Eine neue Version liegt vor. Nicht gespeicherte Eingaben vor dem Neuladen abgleichen.</div><div class="split"><aside><small>Behandlungsakte</small>${links.map(([k,t,ic])=>button(t,'tab:'+k,k===tab?'active':'',ic)).join('')}</aside><div>${closed()?'<div class="notice blue">Abgeschlossen · Für inhaltliche Änderungen eine neue Version beginnen.</div>':''}${closed()&&doc()?row(button('Wiedervorstellung','return','primary','plus'),button('Weitere Fälle','tab:prior')):''}${tabContent()}</div></div>`)
 if(tab==='history')historyView()
}
async function historyView(){
 let x=current
 try{let r=await api('history',{id:x.id});if(x!==current||!$('#versions'))return
 versions=r.versions
 $('#versions').innerHTML=versions.map((v,i)=>`<details><summary>${v.rev} · ${stamp(v.at)} · ${e(v.event)} · ${e(v.actor)}</summary>${button('Stand anzeigen','version:'+i,'light')}<div id="ver${i}"></div></details>`).join('')
 }catch(err){msg(err.message)}
}


function sentence(v){
 v=(v||'').trim()
 return v&&!/[.!?…]$/.test(v)?v+'.':v
}
function reportParts(x){
 const y=x.aufnahme,a=x.anamnese||{},b=x.behandlung||{},r=x.bericht||{},st=r.typ==='Stationär'
 const join=(...items)=>items.filter(Boolean).join('\n'),pair=(t,v)=>v?t+': '+sentence(v):''
 const when=t=>t?t.slice(0,10).split('-').reverse().join('.')+' um '+t.slice(11,16)+' Uhr':''
 const arrival={'Zu Fuß':'Die Vorstellung erfolgte zu Fuß.','Rettungsdienst mit Blaulicht':'Die Einlieferung erfolgte durch den Rettungsdienst mit Blaulicht.','Rettungsdienst ohne Blaulicht':'Die Einlieferung erfolgte durch den Rettungsdienst ohne Blaulicht.','Privater Pkw':'Die Anreise erfolgte im privaten Pkw.','Verlegung':'Die Aufnahme erfolgte im Rahmen einer Verlegung.'}
 let lab=(x.archivAuftrag||x.auftrag).filter(o=>o.entscheidung!=='Storniert').map(o=>o.art+' · '+o.frage+'\n'+(o.ergebnis||'Befund ausstehend')).join('\n')
 const med=x.medikament.map(m=>m.abgesetzt?'Abgesetzt: '+m.stoff+' · '+m.abgesetzt:(m.gesperrt?'Gesperrt wegen Allergiehinweis: ':'')+medText(m)).join('\n')
 const text=r.massnahmen||b.therapie||''
 let measures=text.split(/\r?\n/).map(t=>t.replace(/^\s*[-•]\s*/,'').trim()).filter(Boolean)
 let summary=measures.length?('Im Rahmen der Behandlung wurden folgende Maßnahmen dokumentiert:\n'+measures.map(t=>'• '+sentence(t)).join('\n')):''
 let parts=[
 ['anrede','Einleitung','Sehr geehrte Kolleginnen und Kollegen,\n\nwir berichten über die '+(st?'stationäre':'ambulante')+' Behandlung '+(st?'in unserer Klinik':(x.stelle||auth.cfg).profil==='Hausarztpraxis'?'in unserer Praxis':'in unserer zentralen Notaufnahme')+' ab '+when(y.ankunft)+(r.ende?' bis '+when(r.ende):'')+'. '+(arrival[y.transport]||'')],
 ['einweisung','Aufnahmegrund',join(sentence(y.grund),pair('Zuweisung',y.zuweisung))],
 ['dx','Diagnosen',join([b.code,b.diagnose].filter(Boolean).join(' · '),pair('Nebendiagnosen',b.neben),pair('Infektionen und Besiedelung',b.erreger))],
 ['anam','Anamnese',join(pair('Beschwerden',a.symptome),pair('Beginn',a.beginn),sentence(a.verlauf),pair('Vorerkrankungen',a.vorerkrankung),pair('Vorbehandlungen',a.operationen))],
 ['all','Allergien und Unverträglichkeiten',join(a.allergie||a.allergiestatus,a.reaktion)],
 ['haus','Medikation bei Aufnahme',a.hausmed],
 ['extra','Weitere Angaben',join(pair('Tetanusschutz',a.tetanus),pair('Schwangerschaft',a.schwanger))],
 ['befund','Untersuchungsbefund',sentence(b.befunde)],
 ['labor','Diagnostik und Befunde',lab],
 ['therapie','Therapie und Prozeduren',join(summary,pair('Prozeduren',b.prozeduren))],
 ['verlauf','Epikrise',join(sentence(b.epikrise),pair('Komplikationen',r.komplikation))],
 ['zustand','Entlassungsbefund',sentence(b.zustand)],
 ['plan','Weiteres Vorgehen',join(sentence(r.plan),pair('Kontrolle',r.kontrolle))],
 ['med','Arzneimittel',join(med,pair('Änderungen und Gründe',r.medgrund),pair('Mitgegebene Arzneimittel',r.mitgegeben),pair('Medikationsplan',r.medplan))],
 ['plus','Anschlussversorgung',join(pair('Einrichtung',r.ziel),pair('Versorgungsbedarf',r.entlassbedarf),pair('Leistungen und Verordnungen',r.leistungen),pair('Arbeitsunfähigkeit',r.au),pair('Mitgegebene Befunde',r.mitbefunde))],
 ['schluss','Bemerkungen',r.bemerkung]]
 if(st){
 parts.splice(2,0,['unfall','Unfallbezogene Angaben',join(r.unfalltag?r.unfalltag.split('-').reverse().join('.'):'',r.unfall,r.uv,r.betrieb,r.klassifikation)])
 parts.splice(-1,0,['reha','Weitere Versorgung',join(pair('Pflege und Hilfsmittel',r.pflege),pair('Rehabilitation',r.reha),pair('Psychische Belastungen',r.psychisch),pair('Arbeitsfähigkeit',r.beruf),pair('Wiedereingliederung',r.wiedereinstieg))])
 }
 return parts.map(([id,t,v])=>[id,t,v||''])
}
function corrections(x){
 try{return JSON.parse(x.bericht?.edits||'{}')}catch{return {}}
}
function report(x){
 const y=x.aufnahme,b=x.behandlung||{},r=x.bericht||{},c=x.stelle||auth.cfg,st=r.typ==='Stationär',join=(...l)=>l.filter(Boolean).join(' · '),over=corrections(x)
 const heading=st?'Stationärer Entlassungsbericht':(x.stelle||auth.cfg).profil==='Hausarztpraxis'?'Hausärztlicher Behandlungsbericht':'Ambulanter Behandlungsbericht'
 let out=`<article class="report"><h2>${e(c.clinic)}<small>${e(c.address)} · ${e(c.phone)}</small></h2><p class="between"><b>${heading}</b>${date(r.ende)}</p><small>${e(r.art||'Vorläufig')} · ${x.final?'Ärztlich freigegeben':'ENTWURF · Nicht freigegeben'} · ${code(x)}</small><p>${e(r.empfaenger||'')}</p><b>${who(y)}</b> · geb. ${date(y.geb)}<div class="blocks"><div><small>Anschrift / Telefon</small>${e(join(y.strasse,[y.plz,y.ort].filter(Boolean).join(' '),y.telefon)||'–')}</div><div><small>Kostenträger / Mitgliedsnummer</small>${e(join(y.versicherung,y.nummer)||'–')}</div><div><small>Aufnahme</small>${stamp(y.ankunft)} Uhr · ${e(y.transport)}</div><div><small>Behandlungsende / Verbleib</small>${stamp(r.ende)} · ${e(r.verbleib)}</div></div>`
 for(let [k,t,v] of reportParts(x)){
 if(k==='plan'&&st)out+=`<div class="pagebreak"><h2>Weiterbehandlung und Nachsorge</h2><p>${who(y)} · ${date(y.geb)} · ${code(x)}</p></div>`
 let value=over[k]?.text??v
 if(value)out+=`<div class="part">${k==='anrede'?'':'<b>'+e(t)+'</b>'}${e(value)}</div>`
 }
 return out+`<div class="sign">Mit freundlichen Grüßen<p>${e(join(b.arzt,y.bereich))}<br>Rückfragen: ${e(b.rueckruf||c.phone)}</p>${x.final?'<small>Freigabe: '+e(x.freigabe)+' · '+stamp(x.final)+'</small>':''}<br>_______________________________<small>Ärztliche Unterschrift</small></div></article>`
}
function openPoints(x){
 const b=x.behandlung||{},r=x.bericht||{},a=x.anamnese||{},y=x.aufnahme,l=[]
 if(!y.geb||y.ident!=='Geprüft'||!y.grund)l.push(['aufnahme','Identität, Geburtsdatum und Anlass'])
 if(!a.allergiestatus||a.allergiestatus==='Ungeklärt')l.push(['anamnese','Allergiestatus'])
 if(!x.start)l.push(['triage','Behandlungsbeginn'])
 if(!b.diagnose||!b.befunde||!b.arzt||!b.rueckruf)l.push(['behandlung','Diagnose, Befund, Arzt und Rückrufnummer'])
 if(!(r.massnahmen||b.therapie))l.push(['bericht','Maßnahmen'])
 if(!r.ende||!r.verbleib||!r.plan)l.push(['bericht','Ende, Verbleib und Empfehlung'])
 if(r.typ==='Stationär'){
 if(!b.zustand||!b.epikrise||!b.neben||!b.erreger)l.push(['behandlung','Stationäre Befunde und Epikrise'])
 if(!a.hausmed)l.push(['anamnese','Aufnahmemedikation'])
 if(!x.rechte?.entlassinfo||!x.rechte?.entlassconsent)l.push(['rechte','Information und Einwilligungsstatus'])
 if(['ziel','leistungen','au','mitgegeben','mitbefunde','medgrund','medplan','entlassbedarf'].some(k=>!r[k]))l.push(['bericht','Anschlussversorgung und Übergabe'])
 }
 if(x.medikament.some(m=>m.gesperrt&&!m.abgesetzt))l.push(['medikament','Gesperrter Wirkstoff'])
 if(r.art==='Endgültig'&&x.auftrag.some(o=>!o.entscheidung))l.push(['auftrag','Offene Befunde'])
 const over=corrections(x)
 for(const [k,t,v] of reportParts(x))if(over[k]&&over[k].source!==v)l.push(['bericht','Text abgleichen: '+t])
 return l.length?'<div class="notice"><b>Vor Freigabe prüfen</b><div class="chips mt">'+l.map(([k,t])=>button(t,k==='bericht'?'focusReport':'tab:'+k)).join('')+'</div></div>':'<div class="notice blue">Bitte den gesamten Text ärztlich prüfen.</div>'
}
function reporting(x){
 const b={typ:'Ambulant',art:'Vorläufig',ende:local(),empfaenger:x.aufnahme.ha||'',...x.bericht},over=corrections(x)
 let top=renderFields('briefkopf',b),kit=renderFields('nachsorge',b)

 let editor=form('bericht',`<input type="hidden" name="edits" value="${e(JSON.stringify(over))}"><div class="grid">${top}</div><div class="mt">${f('massnahmen','Durchgeführte Maßnahmen · eine pro Zeile',b.massnahmen||x.behandlung?.therapie||'','area')}</div>${hint('Der Brief entsteht lokal aus Akte und Eingaben. Nur bestätigte Angaben verwenden.')}<div class="grid mt">${renderFields('empfehlung',b)}</div><details class="mt" id="more" ${b.typ==='Stationär'?'open':''}><summary>Leistungen, Übergabe und Nachsorge</summary><div class="grid mt">${kit}</div></details><details class="mt"><summary>Unfallbezogene Angaben für den stationären Bericht</summary><div class="grid mt">${renderFields('unfall',b)}</div></details><div class="mt">${row(button('Brieftext bearbeiten','editText'),button('Aus Akte neu erstellen','rebuild'))}</div><div id="points">${openPoints({...x,bericht:b})}</div>`,'Bericht speichern')
 return (x.briefAlt?'<div class="notice">Akte geändert. Angaben und Textkorrekturen abgleichen und neu speichern.'+(x.alteMassnahmen?'<p class="pre">Bisherige Maßnahmen im Brief: '+e(x.alteMassnahmen)+'</p>':'')+'</div>':'')+`<div class="twocol letterwork"><div>${!closed()&&doc()?box('Brief erstellen',editor):''}${box('Dokumentausgabe',row(button('Drucken / PDF','print','','print'),doc()?(closed()?button('Korrektur beginnen','reopen'):button('Ärztliche Freigabe','release','primary')):'')+hint('Nur gespeicherte Inhalte werden gedruckt. Interne Freigabe ohne qualifizierte elektronische Signatur.'))}</div><div id="preview">${report({...x,bericht:closed()||!doc()?x.bericht:b})}</div></div>`
}
function working(){return {...current,bericht:Object.fromEntries(new FormData($('form[data-op=bericht]')))}}
function changeText(){
 const x=working(),o=corrections(x)
 let body=reportParts(x).filter(([k,t,v])=>v||o[k]).map(([k,t,v])=>`<div><label>${e(t)}<textarea data-section="${k}" rows="3" maxlength="8000">${e(o[k]?.text??v)}</textarea></label>${o[k]?.source!==undefined&&o[k].source!==v?'<div class="notice pre">Akte geändert. Aktueller Inhalt:<br>'+e(v)+'</div>':''}${button('Aus Akte übernehmen','original:'+k,'light')}</div>`).join('')
 popup('Brieftext prüfen','<div class="notice blue">Korrekturen gelten nur für diesen Brief. Klinische Angaben auch in der Akte berichtigen. Ausführliche Prüfung vor Freigabe erforderlich.</div><div class="stack">'+body+'</div><div class="actions">'+button('Änderungen übernehmen','applyText','primary')+'</div>')
}
function textAction(a,arg){
 const h=$('input[name=edits]')
 if(a==='focusReport'){$('#more').open=true;h.form.scrollIntoView();return}
 if(a==='editText'){changeText();return}
 if(a==='rebuild'){
 const base=current.behandlung?.therapie
 if(base&&h.form.elements.massnahmen.value!==base&&confirm('Maßnahmen im Brief durch die dokumentierte Therapie aus der Akte ersetzen?')){h.form.elements.massnahmen.value=base;dirtyChange(h)}
 if(h.value!=='{}'&&!confirm('Textkorrekturen zurücksetzen? Die Eingabefelder bleiben erhalten.'))return
 h.value='{}';dirtyChange(h);return
 }
 const parts=reportParts(working())
 if(a==='original'){$('[data-section="'+arg+'"]').value=parts.find(([k])=>k===arg)[2];return}
 let edits={}
 for(let el of $$('dialog [data-section]')){
 const k=el.dataset.section,source=parts.find(p=>p[0]===k)[2],text=el.value.trim()
 if(!text){el.focus();msg('Bitte Abschnitt ergänzen.');return}
 if(text!==source)edits[k]={text,source}
 }
 h.value=JSON.stringify(edits);modal.close();dirtyChange(h)
}

function changeTab(k){tab=k;dirty=false;view='case';showCase();scrollTo(0,0)}
async function load(id,k='',open=false){
 const n=++epoch,x=await api('read',{id})
 if(epoch!==n)return
 current=x;stale=false;versions=[]
 changeTab(k||(desk()?'aufnahme':closed()?'bericht':praxis()?'behandlung':!x.triage?'triage':x.start?'behandlung':'triage'))
}
function leave(){return !dirty||confirm('Nicht gespeicherte Eingaben verwerfen?')}
function printDoc(html){$('#printout')?.remove();const el=document.createElement('div');el.id='printout';el.hidden=true;el.innerHTML=html;document.body.appendChild(el);window.print();el.remove()}
function preview(){
 if(tab==='bericht'&&$('#preview')&&$('form[data-op=bericht]')){$('#preview').innerHTML=report(working());$('#points').innerHTML=openPoints(working())}
}
function dirtyChange(el){
 if(!el.closest('form')||modal.contains(el)||!auth)return
 if(!dirty){entry=el.closest('form');if($$('main form').length>1)entry.insertAdjacentHTML('afterbegin','<div class="notice blue">Zuerst diesen Abschnitt speichern. Über „Neu laden“ lassen sich Eingaben verwerfen.</div>');for(const form of $$('main form'))if(form!==entry)form.querySelector('fieldset').disabled=true}
 dirty=true
 if(el.name==='stoff'){
 let clash=(current.anamnese?.allergie||'').split(/[,;\n]/).some(s=>s.trim()&&s.trim().toLowerCase()===el.value.trim().toLowerCase())
 $('#block').textContent=clash?'Wirkstoff wegen eingetragener Allergie gesperrt.':''
 entry.querySelector('[type=submit]').disabled=clash
 }
 preview()
}
document.addEventListener('input',ev=>{let t=ev.target;if(t.id==='query'){query=t.value;updateRows()}else dirtyChange(t)})
document.addEventListener('change',ev=>{
 let t=ev.target
 if(t.name==='typ'&&t.value==='Stationär'&&$('#more'))$('#more').open=true
 if(t.id==='sort'){sort=t.value;updateRows()}
 else if(t.id==='prio'){prio=t.value;updateRows()}
 else if(t.dataset.template&&t.value){const field=t.form.elements[t.dataset.template];field.value+=(field.value?'\n':'')+t.value;t.value='';dirtyChange(field);field.focus()}
 else dirtyChange(t)
})
document.addEventListener('submit',async ev=>{
 ev.preventDefault();if(busy)return
 const el=ev.target,op=el.dataset.op,d=Object.fromEntries(new FormData(el)),err=el.querySelector('.error')
 err.textContent='';busy=true;let submit=el.querySelector('button[type=submit]');submit.disabled=true
 try{
 if(d.confirm!==undefined&&d.pw!==d.confirm)throw Error('Passwörter stimmen nicht überein.')
 if(op==='login'||op==='setup'){auth=await api(op,{...d,key:setupKey});query=filter=prio='';sort=praxis()?'Ankunft':'Dringlichkeit';lastInput=Date.now();if(admin())await manage();else if(special())await tasks();else await board();return}
 if(await extraSubmit(op,d))return
 if(op==='clinic'){let result=await api('clinic',d);auth.cfg=result.cfg;dirty=false;await manage();msg('Briefkopf gespeichert');return}
 if(op==='bericht'){let x=working(),o=corrections(x);for(const [k,t,v] of reportParts(x))if(o[k]&&o[k].source!==v)throw Error('Akte geändert. Bitte „Brieftext bearbeiten“ öffnen und '+t+' abgleichen.')}
 if(op==='create'){await manage(await api('create',d));dirty=false;msg('Konto angelegt');return}
 if(op==='password'){await api(op,d);modal.close();msg('Passwort geändert');return}
 if(!modal.contains(el)&&dirty&&entry!==el)throw Error('Bitte zuerst die geänderte Eingabemaske speichern.')
 if(op==='aufnahme'&&!current&&items.some(x=>x.geb&&x.geb===d.geb&&x.name.toLowerCase()===d.name.toLowerCase()&&x.vorname.toLowerCase()===d.vorname.toLowerCase())&&!confirm('Gleiche Stammdaten in der aktuellen Liste. Eigenen Fall anlegen?'))return
 let fresh=!current
 let result=await api('write',{id:current?.id||0,rev:current?.rev,kind:op,data:d})
 current=result;dirty=false;stale=false;versions=[];modal.close();epoch++
 changeTab(fresh?(desk()?'aufnahme':'anamnese'):op==='aktion'&&result.start?'behandlung':tab)
 msg(op==='abschluss'?'Bericht freigegeben und Fall archiviert':'Gespeichert · '+code(result))
 }catch(ex){err.textContent=ex.message;err.scrollIntoView({block:'nearest'})}
 finally{busy=false;submit.disabled=false}
})
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-act]');if(!b||busy)return
 const [action,arg]=b.dataset.act.split(':')
 if(['editText','applyText','original','rebuild','focusReport'].includes(action)){textAction(action,arg);return}
 if(extraActions.includes(action)){busy=true;try{await extended(action,arg,b)}catch(ex){msg(ex.message)}finally{busy=false}return}
 if(action==='suggest'){const field=b.form.elements.stufe;field.value=current.vorschlag.stufe;dirtyChange(field);return}
 if(action==='preset'){const input=b.closest('form').elements.frage;input.form.elements.art.value=['CT','MRT','Röntgen'].includes(b.textContent)?'Bildgebung':b.textContent;if(['CT','MRT','Röntgen'].includes(b.textContent))input.value=b.textContent+' · ';input.focus();dirtyChange(input);return}
 if(action==='sym'){
 b.classList.toggle('on');let field=b.form.elements.symptome;field.value=$$('.chips .on').map(el=>el.textContent).join(', ');dirtyChange(field);return
 }
 if(action==='close'){modal.close();return}
 if(action==='filter'||action==='clear'){filter=arg||'';if(action==='clear'){query=prio='';$('#query').value='';if($('#prio'))$('#prio').value=''}updateRows();return}
 if(dirty&&['release','print','order','stop','reopen','export'].includes(action))return msg('Bitte zunächst speichern.')
 if(!['konto','version','backup','export','print','release','order','stop','reopen'].includes(action)&&!leave())return
 busy=true
 try{
 switch(action){
 case 'konto':popup('Passwort ändern',form('password',f('old','Aktuelles Passwort','','password',true)+f('pw','Neues Passwort ab 14 Zeichen','','password',true)+f('confirm','Wiederholung','','password',true)));break
 case 'logout':try{await api('logout')}finally{reset('Abgemeldet.')}break
 case 'toggle':if(confirm('Zugangsstatus für '+arg+' ändern?')){await manage(await api('toggle',{login:arg}));dirty=false}break
 case 'backup':popup('Sicherung erstellt','<p class="pre">'+e((await api('backup')).path)+'</p>'+hint('Wiederherstellung nur mit passendem Windows-Schlüssel.'));break
 case 'refresh':case 'board':case 'archive':await board(action==='archive'||action==='refresh'&&archived);break
 case 'new':current=null;dirty=false;view='new';shell(title('Neuaufnahme')+box('Patienteninformationen bei Vorstellung',admission()));break
 case 'case':case 'open':await load(+arg);break
 case 'reload':await load(current.id,tab);break
 case 'tab':changeTab(arg);break
 case 'order':popup('Auftrag bearbeiten',form('ergebnis',`<input type="hidden" name="index" value="${arg}">`+f('entscheidung','Status','',['Befundet','Storniert'])+f('ergebnis','Befund oder Stornogrund','','area',true)));break
 case 'stop':popup('Medikation absetzen',form('absetzen',`<input type="hidden" name="index" value="${arg}">`+f('grund','Begründung','','area',true)));break
 case 'reopen':popup('Korrektur dokumentieren',form('korrektur',hint('Die freigegebene Fassung bleibt in den Versionen erhalten.')+f('grund','Anlass','','area',true),'Neue Version beginnen'));break
 case 'release':if(current.briefAlt||!current.bericht)return msg('Bericht zunächst speichern.');popup('Ärztliche Freigabe',form('abschluss',`<p>${who(current.aufnahme)} · ${code(current)}</p>`+hint('Der gespeicherte Brief wird freigegeben und der Fall archiviert. Inhalt, Medikation und Nachsorge vorab prüfen.')+f('passwort','Persönliches Passwort','','password',true),'Freigeben und abschließen'));break
 case 'print':if(current.briefAlt||!current.bericht)return msg('Bericht zunächst speichern.');printDoc(report(await api('print',{id:current.id,rev:current.rev})));break
 case 'export':if(confirm('Nur zur internen Prüfung einer Auskunft. Der Auszug enthält alle Versionen dieses Falls. Identität, Drittangaben und weiteren Aktenumfang vor Herausgabe prüfen.')){let r=await api('export',{id:current.id});let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));link.download=code(current)+'-Aktenpruefung.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),4000)}break
 case 'version':{let v=versions[arg],holder=$('#ver'+arg);holder.innerHTML=v.data.final?report(v.data)+dataBlock(v.data):dataBlock(v.data);break}
 }
 }catch(ex){msg(ex.message)}finally{busy=false}
})
window.addEventListener('beforeunload',ev=>{if(dirty){ev.preventDefault();ev.returnValue=''}})
modal.addEventListener('close',()=>{if(!modal.open)modal.innerHTML=''})
let lastPing=0,polling=false
for(let event of ['pointerdown','keydown'])window.addEventListener(event,()=>{if(auth)lastInput=Date.now()})
setInterval(tick,1000)
setInterval(async()=>{
 if(!auth||busy||polling)return
 if(Date.now()-lastInput>=900000){api('logout').catch(()=>{});reset('Wegen Inaktivität abgemeldet.');return}
 polling=true
 try{
 if(lastInput>lastPing&&Date.now()-lastPing>45000){await api('ping');lastPing=Date.now()}
 if(['tasks','plan','inbox'].includes(view)){await liveView();return}
 if(view==='admin'||view==='new'){await api('poll',{rev:-2,heartbeat:true});return}
 const id=epoch,old=current,ctx=view,archive=ctx==='list'?archived:closed()
 if($('#fileList')&&!modal.open)await listFiles(true)
 const r=await api('poll',{rev:ctx==='list'?rev:-1,archived:archive,watch:ctx==='case'?current.id:0,version:current?.rev})
 if(epoch!==id||ctx!==view||old!==current||r.same||busy)return
 if(view==='list'){items=r.items;rev=r.rev;updateRows()}
 else if(current&&r.changed){
 if(dirty||modal.open){
 stale=true;$('#stale').hidden=false
 if(r.live&&$('#lastValues'))$('#lastValues').innerHTML=lastVitals({werte:[r.live]})
}
 else{let x=await api('read',{id:current.id});if(id===epoch&&current===old&&!dirty&&!modal.open&&!busy){current=x;showCase()}}
 }
 }catch{lastContact=0}finally{polling=false}
},5000)
api('state').then(r=>login(r.setup,r.setup&&!setupKey?'Einrichtung bitte über das Startprogramm öffnen.':'')).catch(err=>app.textContent=err.message)
