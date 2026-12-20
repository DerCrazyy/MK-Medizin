import ctypes as ct
import datetime as dt
import hashlib, hmac, json, os, re, secrets, sqlite3, sys, threading, time, webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import closing

ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ['LOCALAPPDATA'])/'MK Industries'/'Klinikakte'/'Daten'
PORT=0
SECRET=secrets.token_urlsafe(32)
sessions={}
failures={}
remote_tokens=set()
lock=threading.RLock()
ROLES=['Ärztlicher Dienst','Pflege','Anmeldung','Administration']
DOC,CARE,DESK,ADMIN=ROLES
SPECIAL=['Labor','Radiologie']
ROLES+=SPECIAL+['MFA','Hausarzt','Hausärztin','Arzt','Ärztin','Facharzt','Fachärztin']
def normalized(r):return DOC if r in ROLES[7:] else CARE if r=='MFA' else r
OPEN='Aufnahme'
WAIT='Wartet'
CALL='Aufgerufen'
TREAT='In Behandlung'
CLOSED='Abgeschlossen'
RANK=['Rot','Orange','Gelb','Grün','Blau']
FIELDS={
'aufnahme':'vorname name geb geschlecht strasse plz ort telefon kontakt sprache versicherung nummer ha abrechnung ankunft transport grund bereich zuweisung patientnr ident',
'anamnese':'symptome beginn verlauf vorerkrankung operationen hausmed allergie allergiestatus reaktion tetanus schwanger risiko isolation assistenz',
'triage':'stufe begruendung verfahren wieder gruppe indikator vorstufe abweichung wertecheck',
'behandlung':'diagnose code neben erreger befunde therapie prozeduren epikrise zustand arzt rueckruf',
'rechte':'aufklaerung einwilligung vertreter datenschutz widerspruch weitergabe entlassinfo entlassconsent',
'bericht':'edits massnahmen typ art ende verbleib ziel plan kontrolle leistungen au mitgegeben mitbefunde medgrund medplan empfaenger reha pflege entlassbedarf unfall unfalltag uv betrieb klassifikation komplikation psychisch beruf wiedereinstieg bemerkung',
'verlauf':'text kategorie schrift groesse farbe stil',
'werte':'messzeit sys dia puls spo2 temp atem schmerz bewusst o2 quelle',
'auftrag':'art frage ziel dringlich',
'ergebnis':'index ergebnis entscheidung',
'medikament':'stoff staerke form dosis dauer weg anlass',
'absetzen':'index grund',
'aktion':'status raum',
'abschluss':'passwort',
'korrektur':'grund',
'auskunft':'art text',
}
LABELS=dict(zip(FIELDS,['Aufnahme','Anamnese','Ersteinschätzung','Behandlung','Patientenrechte','Bericht','Verlauf','Messung','Auftrag','Befund','Medikation','Absetzen','Fallstatus','Ärztliche Freigabe','Korrektur','Anfrage / Übergabe']))
class Blob(ct.Structure):
    _fields_=[('size',ct.c_uint32),('ptr',ct.c_void_p)]
def protect(data,read=False):
    buf=ct.create_string_buffer(data)
    src=Blob(len(data),ct.addressof(buf)); dst=Blob()
    fn=ct.windll.crypt32.CryptUnprotectData if read else ct.windll.crypt32.CryptProtectData
    if not fn(ct.byref(src),None,None,None,None,1,ct.byref(dst)):
        raise RuntimeError('Windows-Datenschutz nicht verfügbar')
    try:return ct.string_at(dst.ptr,dst.size)
    finally:ct.windll.kernel32.LocalFree(ct.c_void_p(dst.ptr))
def packed(x):return protect(json.dumps(x,ensure_ascii=False).encode())
def unpack(x):return json.loads(protect(x,True))
def db():
    c=sqlite3.connect(DATA/'akte.db',timeout=8)
    c.row_factory=sqlite3.Row
    return c
def init():
    DATA.mkdir(parents=True,exist_ok=True)
    with closing(db()) as c,c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY,fall INTEGER,idx INTEGER,meta BLOB,raw BLOB);
        CREATE INDEX IF NOT EXISTS casefiles ON files(fall,idx);
        CREATE TABLE IF NOT EXISTS planner(id INTEGER PRIMARY KEY,rev INTEGER,payload BLOB);
        CREATE TABLE IF NOT EXISTS person(login TEXT PRIMARY KEY, label TEXT,role TEXT,salt BLOB,pw BLOB,enabled INTEGER);
        CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY,info BLOB);
        CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,rev INTEGER,closed INTEGER,payload BLOB);
        CREATE TABLE IF NOT EXISTS revisions(id INTEGER,rev INTEGER,at INTEGER,actor TEXT,event TEXT,payload BLOB,PRIMARY KEY(id,rev));
        CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY,at INTEGER,actor TEXT,event TEXT,id INTEGER);
        """)
class Invalid(Exception):
    def __init__(self,msg,code=400):self.code=code;super().__init__(msg)
def need(ok,msg='Eingabe prüfen.',code=400):
    if not ok:raise Invalid(msg,code)
def now():return int(time.time())
def parse(v):
    try:return int(dt.datetime.strptime(v,'%Y-%m-%dT%H:%M').timestamp())
    except (ValueError,TypeError,OverflowError,OSError):raise Invalid('Datum und Uhrzeit prüfen.')
def audit(c,actor,event,i=None):
    c.execute('INSERT INTO audit(at,actor,event,id) VALUES(?,?,?,?)',(now(),actor,event,i))
def hashed(p,salt):return hashlib.pbkdf2_hmac('sha256',p.encode(),salt,650000)
def validpw(p):
    need(14<=len(p)<=256,'Passwort mit 14 bis 256 Zeichen verwenden.')
def newuser(c,b,role):
    login=b['login'].lower().strip(); label=b['label'].strip(); validpw(b['pw'])
    need(re.fullmatch('[a-z0-9._-]{3,48}',login) and 2<=len(label)<=100 and role in ROLES,'Benutzername, Name und Rolle prüfen.')
    salt=os.urandom(24)
    need(not c.execute('SELECT 1 FROM person WHERE login=?',(login,)).fetchone(),'Benutzername ist vergeben.')
    c.execute('INSERT INTO person VALUES(?,?,?,?,?,1)',(login,label,role,salt,hashed(b['pw'],salt)))
def verify(c,login,p):
    tries=failures[login]=[x for x in failures.get(login,[]) if x>now()-300]
    need(len(tries)<6,'Zu viele Versuche. Bitte fünf Minuten warten.',429)
    u=c.execute('SELECT * FROM person WHERE login=?',(login,)).fetchone()
    result=hashed(p,u['salt'] if u else bytes(24))
    if not u or not u['enabled'] or not hmac.compare_digest(result,u['pw']):
        tries.append(now());raise Invalid('Anmeldedaten prüfen.',403)
    failures[login]=[]
    return u
FIELDS.update(erledigt='index',praxis='art text datum faellig status',quittung='index')
LABELS.update(erledigt='Wiedervorlage bearbeitet',praxis='Praxisdokumentation',quittung='Befund gelesen')
def allowed(role,action):
    if role==ADMIN:return False
    if role==DESK:return action in ['aufnahme','auskunft']
    return role==DOC or action in ['aufnahme','anamnese','triage','werte','verlauf','rechte','aktion','auskunft']
def advice(x):
    path=DATA/'Sichtungsregeln.json'
    if not path.is_file():return {}
    try:
        if path.stat().st_size>=250000:raise ValueError
        data=json.loads(path.read_text(encoding='utf-8-sig'))
        version=data['version']
        if not isinstance(version,str) or not version.strip() or data.get('aktiv') is not True:return {}
        if not isinstance(data['regeln'],list):raise ValueError
        values=x['werte'][-1] if x['werte'] else {}
        symptoms=set(x.get('anamnese',{}).get('symptome','').split(', '))
        hits=[]
        for r in data['regeln']:
            if set(r)-{'titel','stufe','symptome','messwerte'} or r['stufe'] not in RANK or not isinstance(r['titel'],str) or not r['titel'].strip():raise ValueError
            needed=r.get('symptome',[])
            terms=r.get('messwerte',[])
            if not isinstance(needed,list) or not isinstance(terms,list) or not (terms or needed):raise ValueError
            ok=all(isinstance(t,str) and t.strip() and t in symptoms for t in needed)
            for key,op,limit in terms:
                if key not in ('sys','dia','puls','spo2','temp','atem','schmerz') or type(limit) not in (int,float) or not math.isfinite(limit) or op not in ('<','<=','>=','>','='):raise ValueError
                if not values.get(key):ok=False;continue
                v=float(values[key].replace(',','.'))
                ok=ok and {'<':v<limit,'<=':v<=limit,'>':v>limit,'>=':v>=limit,'=':v==limit}[op]
            if ok:hits.append(r)
        if not hits:return dict(version=version)
        choice=min(hits,key=lambda r:RANK.index(r['stufe']))
        return dict(version=version,stufe=choice['stufe'],titel=choice['titel'])
    except Exception:return dict(error='Regeldatei ungültig. Manuell einstufen und Administration informieren.')


def view(x,role):
    if role!=DESK:return dict(x,vorschlag=advice(x) if x['status']!=CLOSED else {})
    return {k:x[k] for k in ('id','rev','status','raum','aufnahme','created','start','auskunft') if k in x}
def summary(x,role):
    a=x['aufnahme']
    y={k:x.get(k) for k in ['id','rev','status','raum','start','created','final']}
    y.update({k:a.get(k) for k in ['name','vorname','geb','ankunft','bereich','transport','patientnr','ident']})
    if role!=DESK:
        y.update(pruefen=bool(x.get('triage') and len(x['werte'])!=x['triage'].get('anzahl',0)),neu=sum(o.get('entscheidung')=='Befundet' and not o.get('gesehen') for o in x['auftrag']))
        y.update(grund=a.get('grund'),stufe=x.get('triage',{}).get('stufe',''),wieder=x.get('triage',{}).get('wieder',''),arzt=x.get('behandlung',{}).get('arzt',''),v=x['werte'][-1] if x['werte'] else None,offen=sum(not o.get('entscheidung') for o in x['auftrag']),allergie=x.get('anamnese',{}).get('allergie',''),isolation=x.get('anamnese',{}).get('isolation',''))
    return y
def required(d,fields):
    missing=[k for k in fields.split() if not d.get(k)]
    need(not missing,'Bitte ergänzen: '+', '.join(missing))
def matched(a,stoff):
    return stoff.strip().casefold() in {w.strip().casefold() for w in re.split(r'[,;\n]',a.get('allergie',''))}
def release_check(x):
    for group,keys in [('aufnahme','name vorname geb grund'),('behandlung','diagnose befunde arzt rueckruf'),('anamnese','allergiestatus'),('bericht','typ art ende verbleib plan')]:
        required(x.get(group,{}),keys)
    b=x['bericht'];a=x['anamnese']
    need(b.get('massnahmen') or x['behandlung'].get('therapie'),'Durchgeführte Maßnahmen ergänzen.')
    need(not x.get('briefAlt'),'Die Akte wurde geändert. Bericht aktualisieren und neu speichern.')
    need(x['aufnahme']['ident']=='Geprüft','Identität vor Freigabe prüfen.')
    need(x['status']==TREAT,'Behandlung zuerst starten.')
    need(x['start']//60<=parse(b['ende'])//60<=now()//60,'Abschlusszeit liegt vor Behandlungsbeginn oder in der Zukunft.')
    need(a['allergiestatus']!='Ungeklärt','Allergiestatus prüfen und dokumentieren.')
    if b['typ']=='Stationär':
        required(x['behandlung'],'neben erreger epikrise zustand')
        required(b,'ziel leistungen au mitgegeben mitbefunde medgrund medplan entlassbedarf')
        required(a,'hausmed')
        required(x.get('rechte',{}),'entlassinfo entlassconsent')
    if b['art']=='Endgültig':
        need(all(o.get('entscheidung') for o in x['auftrag']),'Offene Aufträge prüfen oder vorläufigen Bericht wählen.')
    for group in [{k:v for k,v in b.items() if k!='edits'},x['behandlung']]:
        need(not any('[' in v for v in group.values()),'Platzhalter im Bericht ersetzen.')
def mutate(c,u,x,k,d):
    user=u['login']; t=now()
    need(x['status']!=CLOSED or k in ('korrektur','auskunft','quittung','erledigt'),'Abgeschlossene Akte ist schreibgeschützt.')
    if k=='aufnahme':
        required(d,'name vorname ankunft transport ident')
        need(parse(d['ankunft'])<=t and (not x.get('start') or parse(d['ankunft'])<=x['start']),'Ankunftszeit prüfen.')
        if d['geb']:need(dt.date.fromisoformat(d['geb'])<=dt.date.fromisoformat(d['ankunft'][:10]),'Geburtsdatum prüfen.')
    if k=='anamnese':
        need(not d.get('allergie') or d.get('allergiestatus')=='Bekannt','Bei eingetragenen Allergien den Status „Bekannt“ wählen.')
        if d.get('allergiestatus')=='Bekannt':required(d,'allergie')
        for m in x['medikament']:
            if not m.get('abgesetzt') and matched(d,m['stoff']):m['gesperrt']=True
    if k=='triage':
        required(d,'stufe verfahren begruendung')
        need(d['stufe'] in RANK)
        suggest=advice(x)
        if suggest.get('stufe') and suggest['stufe']!=d['stufe']:required(d,'abweichung')
        d['regelstand']=suggest
        prev=x.get('triage',{}).get('stufe')
        if (prev and prev!=d['stufe']) or (d.get('vorstufe') and d['vorstufe']!=d['stufe']):required(d,'abweichung')
        if x['werte']:need(d.get('wertecheck')=='Messwerte geprüft','Vorliegende Vitalwerte prüfen und bestätigen.')
        if d.get('wieder'):need(parse(d['wieder'])>t,'Nächste Sichtung muss in der Zukunft liegen.')
        d.update(anzahl=len(x['werte']),messung=x['werte'][-1] if x['werte'] else None,at=t,actor=u['label'])
        x.setdefault('sichtungen',[]).append(d)
        if x['status']==OPEN:x['status']=WAIT
    if k=='werte':
        required(d,'messzeit quelle')
        when=parse(d['messzeit'])
        need(parse(x['aufnahme']['ankunft'])<=when<=t,'Messzeit muss zwischen Ankunft und jetzt liegen.')
        need(any(d.get(j) for j in ('sys','dia','puls','spo2','temp','atem','schmerz','bewusst','o2')),'Kein Messwert eingetragen.')
        for j in ('sys','dia','puls','spo2','temp','atem','schmerz'):
            if d.get(j):
                v=float(d[j].replace(',','.'))
                need(0<=v<=dict(spo2=100,schmerz=10).get(j,999),'Zahlenformat oder Einheit prüfen.')
        d['ts']=when
    if k=='medikament':
        required(d,'stoff staerke form dosis dauer weg anlass')
        need(not matched(x.get('anamnese',{}),d['stoff']),'Wirkstoff in der Allergieliste gesperrt.')
    if k=='behandlung' and x.get('bericht') and d.get('therapie')!=x.get('behandlung',{}).get('therapie'):
        if x['bericht'].get('massnahmen') and 'therapie' not in json.loads(x['bericht'].get('edits','{}')):
            x['alteMassnahmen']=x['bericht']['massnahmen']
        x['bericht']['massnahmen']=d.get('therapie','')
    if k=='bericht':
        edits=json.loads(d.get('edits','{}'))
        need(isinstance(edits,dict) and len(edits)<32)
        for key,item in edits.items():
            need(key in 'anrede einweisung dx anam all haus extra befund labor therapie verlauf zustand plan med plus schluss unfall reha'.split() and isinstance(item,dict) and isinstance(item.get('source'),str) and isinstance(item.get('text'),str) and item['text'].strip() and '[' not in item['text'],'Textkorrekturen prüfen.')
        x['briefAlt']=False
        x.pop('alteMassnahmen',None)
        need(d.get('typ') in ('Ambulant','Stationär') and d.get('art') in ('Vorläufig','Endgültig'))
    if k in ('verlauf','auskunft'):required(d,'text')
    if k=='auftrag':
        required(d,'art frage')
        if d.get('ziel'):
            p=c.execute('SELECT role FROM person WHERE enabled=1 AND login=?',(d['ziel'],)).fetchone()
            need(p and (p[0],d['art']) in [('Labor','Labor'),('Radiologie','Bildgebung')],'Fachkonto und Bereich passen nicht zusammen.')
    if k=='praxis':
        required(d,'art datum text status')
        dt.date.fromisoformat(d['datum'])
        if d.get('faellig'):dt.date.fromisoformat(d['faellig'])
        x.setdefault(k,[])
    if k=='erledigt':
        j=int(d['index']);need(0<=j<len(x.get('praxis',[])))
        v=x['praxis'][j];need(not v.get('erledigt'))
        v.update(erledigt=t,by=u['label'])
        return
    if k=='quittung':
        order=x['auftrag'][int(d['index'])]
        need(order.get('entscheidung')=='Befundet' and not order.get('gesehen'))
        order.update(gesehen=u['label'],gelesen=t)
        return
    if k in ('praxis','verlauf','werte','medikament','auftrag','auskunft'):
        x[k].append(dict(d,at=t,actor=u['label']))
        if k=='werte':x[k].sort(key=lambda m:m['ts'])
    elif k=='ergebnis':
        required(d,'ergebnis entscheidung')
        need(d['entscheidung'] in ['Befundet','Storniert'])
        order=x['auftrag'][int(d['index'])]
        need(not order.get('entscheidung'),'Auftrag bereits abgeschlossen.')
        order.update(ergebnis=d['ergebnis'],entscheidung=d['entscheidung'],by=u['label'],done=t)
    elif k=='absetzen':
        required(d,'grund')
        med=x['medikament'][int(d['index'])]
        need(not med.get('abgesetzt'))
        med.update(abgesetzt=d['grund'],by=u['label'],done=t)
    elif k=='aktion':
        status=d['status'];room=d.get('raum','')
        need(status in {OPEN:[CALL,TREAT],WAIT:[CALL,TREAT],CALL:[WAIT,TREAT,CALL],TREAT:[TREAT]}[x['status']],'Statuswechsel nicht möglich.')
        if status in (CALL,TREAT):
            required(d,'raum')
            for r in c.execute('SELECT payload FROM cases WHERE closed=0 AND id<>?',(x['id'],)):
                need(unpack(r[0]).get('raum','').casefold()!=room.casefold(),'Raum / Platz bereits belegt.')
        else:room=''
        x.update(status=status,raum=room)
        if status==TREAT and not x.get('start'):x['start']=t
    elif k=='abschluss':
        release_check(x)
        verify(c,user,d['passwort'])
        need(not any(m.get('gesperrt') and not m.get('abgesetzt') for m in x['medikament']),'Gesperrte Medikation prüfen und absetzen.')
        x.update(status=CLOSED,raum='',final=t,freigabe=u['label'],stelle=unpack(c.execute('SELECT info FROM config').fetchone()[0]))
    elif k=='korrektur':
        required(d,'grund')
        need(x['status']==CLOSED)
        x.pop('archivAuftrag',None)
        x.update(status=TREAT,korrektur=d['grund'],final=None,freigabe='')
    else:x[k]=d


import socket, ssl, ipaddress, io, tempfile, base64, math
from urllib.parse import unquote
lan=None
def addresses():
    ranges=[ipaddress.ip_network(v) for v in ('10.0.0.0/8','192.168.0.0/16','172.16.0.0/12')]
    return sorted({a[4][0] for a in socket.getaddrinfo(socket.gethostname(),None,socket.AF_INET) if any(ipaddress.ip_address(a[4][0]) in r for r in ranges)})
def starttls(ip,port):
    from cryptography import x509
    from cryptography.hazmat.primitives import serialization as ser,hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    enc=ser.Encoding.PEM
    file=DATA/('TLS-'+ip+'.bin')
    utc=dt.datetime.now(dt.timezone.utc)
    if file.exists():
        keydata,certdata=protect(file.read_bytes(),True).split(b'\0',1)
        key=ser.load_pem_private_key(keydata,None)
        cert=x509.load_pem_x509_certificate(certdata)
    if not file.exists() or cert.not_valid_after_utc<utc+dt.timedelta(days=1):
        key=ec.generate_private_key(ec.SECP256R1())
        subject=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,ip)])
        cert=(x509.CertificateBuilder().subject_name(subject).issuer_name(subject).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(utc-dt.timedelta(minutes=5)).not_valid_after(utc+dt.timedelta(days=180)).add_extension(x509.BasicConstraints(ca=False,path_length=None),critical=True).add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(ip))]),critical=False).add_extension(x509.ExtendedKeyUsage([x509.ExtendedKeyUsageOID.SERVER_AUTH]),critical=False).sign(key,hashes.SHA256()))
        certdata=cert.public_bytes(enc)
        file.write_bytes(protect(key.private_bytes(enc,ser.PrivateFormat.PKCS8,ser.NoEncryption())+b'\0'+certdata))
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version=ssl.TLSVersion.TLSv1_2
    pw=secrets.token_hex(32).encode()
    with tempfile.TemporaryDirectory(dir=DATA) as td:
        p=Path(td)/'server.pem'
        p.write_bytes(key.private_bytes(enc,ser.PrivateFormat.PKCS8,ser.BestAvailableEncryption(pw))+certdata)
        ctx.load_cert_chain(str(p),password=pw)
    class Server(ThreadingHTTPServer):
        def get_request(self):
            sock,addr=super().get_request()
            sock.settimeout(20)
            return ctx.wrap_socket(sock,server_side=True,do_handshake_on_connect=False),addr
    srv=Server((ip,port),Handler)
    srv.host=ip+':'+str(srv.server_port)
    srv.tls=True
    srv.info=dict(url='https://'+srv.host+'/',cert=base64.b64encode(cert.public_bytes(ser.Encoding.DER)).decode(),fingerprint=cert.fingerprint(hashes.SHA256()).hex().upper(),until=cert.not_valid_after_utc.date().isoformat())
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    return srv
def network(c,user,b):
    global lan
    ips=addresses()
    if b.get('start'):
        need(not lan and b['start'] in ips,'Private Netzadresse fehlt oder Dienst bereits aktiv.')
        try:lan=starttls(b['start'],8443)
        except OSError:raise Invalid('Port 8443 oder Netzadresse nicht verfügbar.')
        audit(c,user,'Netzzugang gestartet')
    if b.get('stop') and lan:
        lan.shutdown();lan.server_close();lan=None
        for key in remote_tokens:sessions.pop(key,None)
        remote_tokens.clear()
        audit(c,user,'Netzzugang beendet')
    return dict(ips=ips,active=lan.info if lan else None)
def storecase(c,user,x,title):
    i=x['id'];x['rev']+=1
    data=packed(x)
    c.execute('INSERT OR REPLACE INTO cases VALUES(?,?,?,?)',(i,x['rev'],int(x['status']==CLOSED),data))
    c.execute('INSERT INTO revisions VALUES(?,?,?,?,?,?)',(i,x['rev'],now(),user,title,data))
    audit(c,user,title,i)
def schedule(c,u,b):
    user=u['login']
    rows=[dict(unpack(r[2]),id=r[0],rev=r[1]) for r in c.execute('SELECT * FROM planner')]
    if b['op']=='plan':
        if not b.get('refresh'):audit(c,user,'Kalender geöffnet')
        return dict(events=rows)
    d=b['data']
    i=int(d.get('id',0))
    old=next((v for v in rows if v['id']==i),None)
    need(not i or (old and old['rev']==int(d['rev'])),'Termin inzwischen geändert.',409)
    val={k:d[k].strip() for k in 'typ titel von bis ressource status'.split()}
    required(val,'typ titel von bis ressource status')
    start,end=parse(val['von']),parse(val['bis'])
    need(start<end,'Ende liegt vor Beginn.')
    ref=int(d.get('fall') or 0)
    if ref:need(c.execute('SELECT 1 FROM cases WHERE id=?',(ref,)).fetchone(),'Fallnummer nicht gefunden.')
    val.update(fall=ref,actor=user)
    if val['status']!='Abgesagt':
        need(not any(y['id']!=i and y['status']!='Abgesagt' and y['ressource'].casefold()==val['ressource'].casefold() and parse(y['von'])<end and parse(y['bis'])>start for y in rows),'Zeitraum für diese Person oder diesen Raum belegt.')
    if i:c.execute('UPDATE planner SET rev=rev+1,payload=? WHERE id=?',(packed(val),i))
    else:c.execute('INSERT INTO planner(rev,payload) VALUES(1,?)',(packed(val),))
    audit(c,user,'Termin geändert' if i else 'Termin erfasst',ref or None)
    return {}
def additional(c,u,role,b):
    op=b['op'];user=u['login'];special=role in SPECIAL
    need(role!=ADMIN,'Fachkonto erforderlich.',403)
    if op in ('plan','term'):
        need(not special,'Kein Kalenderzugriff.',403)
        return schedule(c,u,b)
    if op=='roster':
        need(role==DOC,'Ärztlicher Zugang erforderlich.',403)
        return dict(team=[dict(r) for r in c.execute("SELECT login,label,role FROM person WHERE enabled=1 AND role IN ('Labor','Radiologie')")])
    if op=='inbox':
        need(role==DOC,'Ärztlicher Zugang erforderlich.',403)
        rows=[]
        for r in c.execute('SELECT payload FROM cases ORDER BY id DESC'):
            x=unpack(r[0]);a=x['aufnahme']
            for o in x['auftrag']:
                if o.get('entscheidung')=='Befundet' and not o.get('gesehen'):
                    rows.append(dict(id=x['id'],name=a['name'],kind=o['art'],text=o['frage'],tab='auftrag'))
            for v in x.get('praxis',[]):
                if v.get('faellig') and v['status'] in ('Geplant','Offen') and not v.get('erledigt'):
                    rows.append(dict(id=x['id'],name=a['name'],kind=v['art'],text=v['faellig']+' · '+v['text'],tab='praxis'))
        if not b.get('refresh'):audit(c,user,'Eingang geprüft')
        return dict(rows=rows)
    if op=='tasks':
        need(special,'Fachbereich erforderlich.',403)
        rows=[]
        for r in c.execute('SELECT payload FROM cases ORDER BY id DESC'):
            x=unpack(r[0]);a=x['aufnahme']
            for j,o in enumerate(x['auftrag']):
                if o.get('ziel')==user:
                    rows.append(dict(id=x['id'],idx=j,name=a['name'],vorname=a['vorname'],geb=a.get('geb'),order=o))
        if not b.get('refresh'):audit(c,user,'Fachaufträge geprüft')
        return dict(tasks=rows)
    i=int(b['id'])
    record=c.execute('SELECT payload FROM cases WHERE id=?',(i,)).fetchone()
    need(record,'Fall nicht verfügbar.',404)
    x=unpack(record[0]);idx=int(b.get('idx',-1))
    if special:need(0<=idx<len(x['auftrag']) and x['auftrag'][idx].get('ziel')==user,'Auftrag nicht zugewiesen.',403)
    if op=='result':
        need(special,'Nur zugewiesene Fachbereiche.',403)
        o=x['auftrag'][idx]
        need(not o.get('entscheidung'),'Befund bereits abgeschlossen.',409)
        text=b['text'].strip()
        need(0<len(text)<=12000,'Befund ergänzen.')
        if x['status']==CLOSED and 'archivAuftrag' not in x:x['archivAuftrag']=json.loads(json.dumps(x['auftrag']))
        meas=b.get('messreihe',[])
        need(isinstance(meas,list) and len(meas)<=100 and (not meas or o['art']=='Labor'))
        for line in meas:
            need(isinstance(line,list) and len(line)==5 and all(isinstance(q,str) and len(q)<=100 for q in line) and line[0].strip() and line[1].strip(),'Parameter und Ergebnis ergänzen.')
        if meas:text+='\n'+'\n'.join(' · '.join(v for v in line if v) for line in meas)
        o.update(entscheidung='Befundet',messreihe=meas,ergebnis=text,done=now(),by=u['label'])
        if x.get('bericht') and x['status']!=CLOSED:x['briefAlt']=True
        storecase(c,user,x,'Nachbefund' if x['status']==CLOSED else 'Befund eingegangen')
        return {}
    if op in ('prior','return'):
        need(role==DOC,'Ärztliches Konto erforderlich.',403)
        pid=x.get('person',i)
        others=[p for r in c.execute('SELECT payload FROM cases WHERE id<>? ORDER BY id DESC',(i,)) if (p:=unpack(r[0])).get('person',p['id'])==pid]
        if op=='prior':
            audit(c,user,'Fallverknüpfungen gelesen',i)
            return dict(visits=[summary(p,role) for p in others])
        need(x['status']==CLOSED and x['rev']==b['rev'],'Archivstand prüfen.')
        need(all(p['status']==CLOSED for p in others),'Es gibt bereits einen laufenden Fall.')
        a=dict(x['aufnahme'])
        a.update(ankunft=dt.datetime.now().isoformat(timespec='minutes'),grund=b['grund'].strip(),transport=b['transport'],ident='Ungeprüft',zuweisung='',bereich='')
        required(a,'grund transport')
        j=c.execute('SELECT MAX(id)+1 FROM cases').fetchone()[0]
        n=dict(id=j,person=pid,vorfall=i,status=OPEN,rev=0,created=now(),raum='',werte=[],verlauf=[],auftrag=[],medikament=[],auskunft=[],aufnahme=a)
        prev=x.get('anamnese',{})
        n['anamnese']={k:prev[k] for k in ('allergie','reaktion','vorerkrankung','operationen') if prev.get(k)}
        n['anamnese']['allergiestatus']='Ungeklärt'
        storecase(c,user,n,'Wiedervorstellung')
        return n
    need(role!=DESK,'Kein Dokumentenzugriff.',403)
    if op=='upload':
        need((special and not x['auftrag'][idx].get('entscheidung')) or (not special and x['status']!=CLOSED),'Vorgang bereits beendet.')
        if not special:idx=-1
        name=b['name']
        need(0<len(name)<=255 and not re.search(r'[\\/:<>"|?*\x00-\x1f\u202a-\u202e]',name),'Dateinamen prüfen.')
        raw=b['raw']
        meta=dict(name=name,size=len(raw),actor=u['label'],at=now(),idx=idx)
        if raw[128:132]==b'DICM' or name.lower().endswith(('.dcm','.dicom','.ima')):
            try:
                import pydicom
                ds=pydicom.dcmread(io.BytesIO(raw),stop_before_pixels=True,specific_tags=['SeriesInstanceUID','Modality','SOPInstanceUID'])
                meta.update(series=str(ds.SeriesInstanceUID),mod=str(ds.Modality),uid=str(ds.SOPInstanceUID))
            except Exception:meta.update(error=True)
        fid=c.execute('INSERT INTO files(fall,idx,meta,raw) VALUES(?,?,?,?)',(i,idx,packed(meta),protect(raw))).lastrowid
        audit(c,user,'Datei hinterlegt #'+str(fid),i)
        return dict(id=fid)
    files=[dict(unpack(r[1]),id=r[0]) for r in c.execute('SELECT id,meta FROM files WHERE fall=? AND (?=0 OR idx=?)',(i,int(special),idx))]
    if op=='files':
        if not b.get('refresh'):audit(c,user,'Dateiliste gelesen',i)
        return dict(files=files)
    f=next((f for f in files if f['id']==int(b['fid'])),None)
    need(f,'Datei nicht verfügbar.',403)
    audit(c,user,'Anlage geöffnet #'+str(f['id']),i)
    if op=='download':return protect(c.execute('SELECT raw FROM files WHERE id=?',(f['id'],)).fetchone()[0],True)
    need(op=='volume' and f.get('series'),'Keine unterstützte Serie.')
    return ([v for v in files if v.get('series')==f['series'] and (not b.get('single') or f['id']==v['id'])],)

renderlock=threading.BoundedSemaphore(1)
def volume(files):
    need(renderlock.acquire(False),'Bildaufbereitung belegt. Bitte erneut versuchen.',429)
    try:return decode(files)
    except Invalid:raise
    except Exception:raise Invalid('DICOM-Dekodierung nicht möglich. Original im freigegebenen Viewer prüfen.')
    finally:renderlock.release()
def decode(files):
    import numpy as np,pydicom
    need(len(files)<=1500 and len({f['uid'] for f in files})==len(files),'Zu viele oder doppelte Schichten.')
    stack=[]
    with closing(db()) as c:
        for f in files:
            raw=protect(c.execute('SELECT raw FROM files WHERE id=?',(f['id'],)).fetchone()[0],True)
            ds=pydicom.dcmread(io.BytesIO(raw))
            need(ds.PhotometricInterpretation in ('MONOCHROME1','MONOCHROME2') and int(getattr(ds,'NumberOfFrames',1))==1 and ds.SamplesPerPixel==1 and ds.BitsAllocated in (8,16,32) and (not ds.file_meta.TransferSyntaxUID.is_compressed or str(ds.file_meta.TransferSyntaxUID) in ('1.2.840.10008.1.2.5','1.2.840.10008.1.2.4.50','1.2.840.10008.1.2.4.90','1.2.840.10008.1.2.4.91')),'Vorschau unterstützt ausgewählte DICOM-Graustufen-Einzelbilder.')
            need(0<ds.Rows*ds.Columns<=16777216 and ds.Rows*ds.Columns*len(files)<=320000000,'Serie zu groß. Einzelbild öffnen.')
            stride=math.ceil(math.sqrt(ds.Rows*ds.Columns*len(files)/60000000))
            pix=ds.pixel_array[::stride,::stride].astype('float32')*float(getattr(ds,'RescaleSlope',1))+float(getattr(ds,'RescaleIntercept',0))
            need(np.isfinite(pix).all())
            invert=ds.PhotometricInterpretation=='MONOCHROME1'
            if len(files)==1:
                stack.append((0,pix));break
            need(all(hasattr(ds,t) for t in ('ImagePositionPatient','ImageOrientationPatient','PixelSpacing','FrameOfReferenceUID','StudyInstanceUID')),'Schichtgeometrie unvollständig.')
            u,v=np.array(ds.ImageOrientationPatient,float).reshape(2,3)
            normal=np.cross(u,v)
            orient=np.stack([normal,v,u])
            pos=np.array(ds.ImagePositionPatient,float)
            space=np.array(ds.PixelSpacing,float)*stride
            ref=(ds.Rows,ds.Columns,ds.StudyInstanceUID,ds.FrameOfReferenceUID,getattr(ds,'PatientID',''),pix.shape,invert,ds.Modality)
            if not stack:
                original=orient;start=pos;basis=ref;step=space
                need(np.allclose(orient,orient.round(),atol=0.0001) and np.allclose(orient@orient.T,np.eye(3),atol=0.0001) and np.all(space>0),'Schräge oder ungültige Orientierung. Einzelbild öffnen.')
            need(basis==ref and np.allclose(original,orient,atol=1e-5) and np.allclose(step,space) and np.linalg.norm((pos-start)@orient[1:].T)<0.02,'Abweichende Geometrie oder Referenz.')
            stack.append((float(pos@normal),pix))
    stack.sort(key=lambda z:z[0])
    data=np.stack([p for z,p in stack])
    spacing=[1,1,1]
    if len(stack)>1:
        gaps=np.diff([z for z,p in stack])
        need(gaps.min()>0 and np.allclose(gaps,gaps[0],rtol=.01,atol=.001),'Unregelmäßiger Schichtabstand. Einzelbild öffnen.')
        axes=np.argmax(abs(original),axis=0)[::-1]
        data=data.transpose(axes)
        spacing=np.array([gaps[0],*step])[axes].tolist()
        for i,k in enumerate(axes):
            if original[k,2-i]<0:data=np.flip(data,i)
    meta=dict(stride=stride,shape=data.shape,spacing=spacing,low=float(data.min()),high=float(data.max()),invert=invert)
    return json.dumps(meta,allow_nan=False).encode()+b'\n'+data.astype('<f4',copy=False).tobytes()


def perform(c,b,token,remote=False):
    op=b['op']
    cfg=c.execute('SELECT info FROM config').fetchone()
    if op=='state':return dict(setup=not cfg)
    if op=='setup':
        need(not remote,'Nur lokal möglich.',403)
        need(not cfg and secrets.compare_digest(b['key'],SECRET),'Einrichtung nur über den lokalen Start möglich.',403)
        required(b,'clinic address phone')
        need(b.setdefault('profil','Klinik') in ('Klinik','Hausarztpraxis'))
        c.execute('INSERT INTO config VALUES(1,?)',(packed({k:b[k] for k in ['clinic','address','phone','profil']}),))
        newuser(c,b,ADMIN)
        audit(c,b['login'],'Einrichtung')
        op='login'
    if op=='login':
        for expired in list(sessions):
            if now()-sessions[expired][1]>=900 or now()-sessions[expired][2]>=28800:del sessions[expired]
        user=b['login'].lower().strip()
        u=verify(c,user,b['pw'])
        if remote:need(u['role']!=ADMIN,'Administration nur am Hauptrechner.',403)
        token=secrets.token_urlsafe(36)
        sessions[token]=[user,now(),now()]
        if remote:remote_tokens.add(token)
        audit(c,user,'Anmeldung')
        return dict(token=token,user=user,role=u['role'],label=u['label'],cfg=unpack(c.execute('SELECT info FROM config').fetchone()[0]))
    sess=sessions.get(token)
    need(remote==(token in remote_tokens),'Sitzung neu starten.',401)
    need(sess and now()-sess[1]<900 and now()-sess[2]<28800,'Sitzung beendet. Bitte neu anmelden.',401)
    user=sess[0]
    u=c.execute('SELECT * FROM person WHERE login=? AND enabled=1',(user,)).fetchone()
    need(u,'Zugang gesperrt.',401)
    role=normalized(u['role'])
    if remote:need(role!=ADMIN,'Administration nur am Hauptrechner.',403)
    if op!='poll' and not b.get('refresh'):sess[1]=now()
    if op=='logout':
        sessions.pop(token,None);remote_tokens.discard(token);audit(c,user,'Abmeldung');return {}
    if op=='ping' or (op=='poll' and b.get('heartbeat')):return {}
    if op=='netz':
        need(role==ADMIN and not remote,'Nur lokale Administration.',403)
        return network(c,user,b)
    if op in ('inbox','tasks','result','files','upload','download','volume','plan','term','roster','prior','return'):
        return additional(c,u,role,b)
    if role in SPECIAL+[ADMIN]:need(op in ('password','clinic','admin','create','toggle','backup'),'Kein Zugriff auf die Patientenakte.',403)
    if op=='poll' and b.get('watch'):
        row=c.execute('SELECT rev,payload FROM cases WHERE id=?',(int(b['watch']),)).fetchone()
        changed=bool(row and row[0]!=b.get('version'))
        live=None
        if changed and role!=DESK:
            values=unpack(row['payload'])['werte']
            if values:
                live=values[-1]
                if sess[-1] != (b['watch'], row[0]):
                    audit(c,user,'Messstand aktualisiert',int(b['watch']))
                    sess[3:]=[(b['watch'],row[0])]
        return dict(changed=changed,live=live)
    if op=='clinic':
        need(role==ADMIN,'Administrationsrecht erforderlich.',403)
        required(b,'clinic address phone')
        need(b.setdefault('profil','Klinik') in ('Klinik','Hausarztpraxis'))
        need(not any(key!=token and now()-info[1]<900 for key,info in sessions.items()),'Bitte vor einer Änderung alle weiteren Konten abmelden.')
        c.execute('UPDATE config SET info=? WHERE id=1',(packed({k:b[k].strip() for k in ['clinic','address','phone','profil']}),))
        audit(c,user,'Einrichtungsdaten geändert')
        return dict(cfg=unpack(c.execute('SELECT info FROM config').fetchone()[0]))
    if op=='password':
        verify(c,user,b['old']);validpw(b['pw']);salt=os.urandom(24)
        c.execute('UPDATE person SET pw=?, salt=? WHERE login=?',(hashed(b['pw'],salt),salt,user))
        for key in list(sessions):
            if key!=token and sessions[key][0]==user:del sessions[key]
        audit(c,user,'Passwort geändert');return {}
    if op in ['admin','create','toggle','backup']:
        need(role==ADMIN,'Administrationsrecht erforderlich.',403)
        if op=='create':newuser(c,b,b['role']);audit(c,user,'Konto angelegt: '+b['login'])
        if op=='toggle':
            login=b['login']
            need(login!=user,'Eigenes Konto kann nicht gesperrt werden.')
            c.execute('UPDATE person SET enabled=1-enabled WHERE login=?',(login,))
            for key in list(sessions):
                if sessions[key][0]==login:del sessions[key]
            audit(c,user,'Kontostatus geändert: '+login)
        if op=='backup':
            target=DATA/('Sicherung-'+str(now())+'-'+secrets.token_hex(3)+'.db')
            with closing(sqlite3.connect(target)) as backup:c.backup(backup)
            audit(c,user,'Sicherung erstellt');return dict(path=str(target))
        return dict(users=[dict(r) for r in c.execute('SELECT login,label,role,enabled FROM person')],audit=[dict(r) for r in c.execute('SELECT * FROM audit ORDER BY n DESC LIMIT 200')])
    need(role!=ADMIN,'Getrenntes Fachkonto erforderlich.',403)
    if op in ['list','poll']:
        rev=c.execute('SELECT COALESCE(MAX(rowid),0) FROM revisions').fetchone()[0]
        if op=='poll' and rev==b.get('rev'):return dict(same=True)
        archived=bool(b.get('archived'))
        result=[summary(unpack(r[0]),role) for r in c.execute('SELECT payload FROM cases WHERE closed=? ORDER BY id DESC',(archived,))]
        audit(c,user,'Archiv gelesen' if archived else 'Fallübersicht gelesen')
        return dict(rev=rev,items=result)
    i=int(b.get('id',0))
    if i:
        r=c.execute('SELECT * FROM cases WHERE id=?',(i,)).fetchone()
        need(r,'Fall nicht gefunden.',404);x=unpack(r['payload'])
        if op in ['read','history','print','export']:
            audit(c,user,dict(read='Akte aufgerufen',history='Versionen gelesen',print='Druckansicht',export='Aktenkopie erstellt')[op],i)
            if op in ['history','export']:
                need(role!=DESK,'Fachkonto erforderlich.',403)
                return dict(versions=[dict(rev=v['rev'],at=v['at'],actor=v['actor'],event=v['event'],data=unpack(v['payload'])) for v in c.execute('SELECT * FROM revisions WHERE id=? ORDER BY rev DESC',(i,))])
            if op=='print':need(role!=DESK and not x.get('briefAlt') and b['rev']==x['rev'],'Stand prüfen.',409)
            return view(x,role)
        need(x['rev']==b.get('rev'),'Fall inzwischen geändert. Eingaben sichern und aktuellen Stand laden.',409)
    else:
        need(b.get('kind')=='aufnahme')
        i=c.execute('SELECT COALESCE(MAX(id),0)+1 FROM cases').fetchone()[0]
        x=dict(id=i,person=i,status=OPEN,rev=0,created=now(),raum='',werte=[],verlauf=[],auftrag=[],medikament=[],auskunft=[])
    k=b['kind']
    need(op=='write' and k in FIELDS,'Unbekannte Aktion.')
    need(allowed(role,k),'Keine Berechtigung für diesen Vorgang.',403)
    raw=b['data']
    need(isinstance(raw,dict) and all(j in FIELDS[k].split() and isinstance(v,str) and len(v)<=(125000 if j=='edits' else 12000) for j,v in raw.items()))
    d={j:v.strip() if j!='passwort' else v for j,v in raw.items()}
    if k in ['aufnahme','anamnese','behandlung','auftrag','ergebnis','medikament','absetzen','korrektur'] and 'bericht' in x:
        x['briefAlt']=True
    mutate(c,u,x,k,d)
    x['rev']+=1
    data=packed(x)
    c.execute('INSERT OR REPLACE INTO cases VALUES(?,?,?,?)',(i,x['rev'],int(x['status']==CLOSED),data))
    c.execute('INSERT INTO revisions VALUES(?,?,?,?,?,?)',(i,x['rev'],now(),user,LABELS[k],data))
    audit(c,user,LABELS[k],i)
    return view(x,role)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def send(self,data,content='application/json',code=200):
        if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type',content+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; frame-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers();self.wfile.write(data)
    def do_GET(self):
        if self.headers.get('Host')!=self.server.host:return self.send({},code=403)
        files={'/module.js':('module.js','text/javascript'),'/bilder.js':('bilder.js','text/javascript'),'/module.css':('module.css','text/css'),'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),'/layout.css':('layout.css','text/css')}
        if self.path not in files:return self.send({},code=404)
        name,mime=files[self.path]
        self.send(((ROOT.parent/'Webversion'/'Arbeitsplatz' if getattr(self.server,'tls',False) else ROOT)/name).read_bytes(),mime)
    def do_POST(self):
        try:
            remote=bool(getattr(self.server,'tls',False))
            binary=self.path=='/upload'
            need(self.path in ('/api','/upload') and self.headers.get('Host')==self.server.host and self.headers.get('Origin')==('https://' if remote else 'http://')+self.server.host and self.headers.get('Content-Type')==('application/octet-stream' if binary else 'application/json'),'Ungültiger Ursprung.',403)
            length=int(self.headers.get('Content-Length','0'));need(0<length<=(67108864 if binary else 250000),'Datei oder Eingabe zu groß.')
            self.connection.settimeout(45)
            data=self.rfile.read(length)
            need(len(data)==length)
            body=dict(op='upload',id=int(self.headers['Fall']),idx=int(self.headers['Auftrag']),name=unquote(self.headers['Datei']),raw=data) if binary else json.loads(data)
            need(binary or body['op']!='upload')
            with lock,closing(db()) as c,c:
                if remote:need(self.server is lan,'Netzzugang beendet.',403)
                result=perform(c,body,self.headers.get('Authorization',''),remote)
            if isinstance(result,tuple):result=volume(*result)
            self.send(result,'application/octet-stream' if isinstance(result,bytes) else 'application/json')
        except Invalid as e:self.send(dict(error=str(e)),code=e.code)
        except (ValueError,TypeError,KeyError,AttributeError,IndexError):self.send(dict(error='Bitte Eingaben prüfen.'),code=400)
        except Exception:self.send(dict(error='Lokaler Dienstfehler. Stand vor weiterer Bearbeitung prüfen.'),code=500)
def run():
    os.environ['OPENBLAS_NUM_THREADS']='1'
    import numpy,pydicom
    init()
    try:server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        print('Port belegt. Laufenden Dienst prüfen.');return
    host='127.0.0.1:'+str(server.server_port)
    server.host=host
    url='http://'+host+'/'
    with closing(db()) as c:
        if not c.execute('SELECT 1 FROM config').fetchone():url+='#'+SECRET
    if '--desktop' in sys.argv:
        def monitor():
            sys.stdin.read()
            server.shutdown()
        print(url,flush=True)
        threading.Thread(target=monitor,daemon=True).start()
    else:
        print(url,flush=True)
        if '--ohne-browser' not in sys.argv:webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        with lock:
            if lan:lan.shutdown();lan.server_close()
            server.server_close()
if __name__=='__main__':run()
