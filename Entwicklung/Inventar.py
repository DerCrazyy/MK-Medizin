from pathlib import Path
import hashlib,html

root=Path(__file__).resolve().parents[1]
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
dest=root/'Pruefung'/'SHA256.txt'
index=root/'Dateiverzeichnis.html'
paths=sorted([p for p in root.rglob('*') if p.is_file() and p not in [index,dest]]+[index,dest])
if any('vendor' not in p.parts and p.suffix.lower() in {'.db','.pyc','.log','.sqlite','.bak','.tmp','.json'} for p in paths):
    raise SystemExit('Unerwartete Dateien. Bitte prüfen.')
names={
 'Klinikakte.exe':'Startprogramm und Verwaltung des lokalen Dienstes',
 'Zuerst lesen.html':'Ersteinrichtung, Systemanforderungen und Supportwege',
 'Dateiverzeichnis.html':'Dieses Verzeichnis mit allen Dateien im Paket',
 'Handbuch.html':'Betrieb, Berechtigungen und Patientendokumentation',
 'Nutzungsrechte.html':'Vertragsentwurf für die Übergabe an M&K Industries',
 'Abnahme.html':'Prüfumfang und Voraussetzungen für die Freigabe',
 'Start.cs':'Quellcode des Windows-Startprogramms',
 'Erstellen.cmd':'Windows-Build des Startprogramms mit anschließender Inventur',
 'Inventar.py':'Erstellt Dateiverzeichnis und Prüfsummen',
 'Klinikakte.ico':'Programmsymbol',
 'SHA256.txt':'Prüfsummen für alle übrigen Dateien',
 'klinik.py':'Lokaler Dienst, Anmeldung, Rollen und versionierte Speicherung',
 'app.js':'Oberfläche, Fallabläufe, Briefentwurf und Druckausgabe',
 'layout.css':'Darstellung am Bildschirm und im Druck',
 'index.html':'Startseite der lokalen Oberfläche',
 'LICENSE.txt':'Lizenztexte der mitgelieferten Laufzeit',
 'python.exe':'Python-Interpreter für den lokalen Dienst',
 'pythonw.exe':'Fensterlose Variante der Standardlaufzeit',
 'python314.zip':'Python-Standardbibliothek',
 'python314._pth':'Lokale Suchpfade der Laufzeit',
 'python.cat':'Signaturkatalog der Laufzeit',
 'sqlite3.dll':'Lokale Datenbankbibliothek',
 'libcrypto-3.dll':'Kryptografische Bibliothek der Laufzeit',
 'libssl-3.dll':'SSL-Bibliothek der Laufzeit'
}
groups={'.':'Start und Orientierung','Entwicklung':'Entwicklung und Build','Laufzeit':'Python und Bibliotheken für Windows x64','Programm':'Anwendung und Datenhaltung','Pruefung':'Integritätskontrolle','Unterlagen':'Betriebs- und Übergabeunterlagen'}
page="""<!doctype html><html lang="de"><meta charset="utf-8"><title>Dateiverzeichnis · M&amp;K Industries</title><style>body{font:15px/1.45 Segoe UI,Arial;margin:auto;max-width:1070px;padding:36px 4%;color:#153653;border-top:5px solid #134e81}td{padding:9px 5px;border-bottom:1px solid #d6e0e9}table{border-collapse:collapse;width:100%;font-size:14px}td:first-child{overflow-wrap:anywhere;width:24%;font-family:Consolas,monospace}td:nth-child(2){width:43%}td:nth-child(3){width:12%;text-align:right;padding-right:20px}td:last-child{font-family:monospace;font-size:10px;overflow-wrap:anywhere;width:21%}h2{font-size:18px;background:#edf4fa;padding:10px;break-after:avoid}tr{break-inside:avoid}a{color:#145382}footer{margin-top:20px;text-align:right;font-size:12px}</style><small>M&amp;K MEDIZIN &nbsp; / &nbsp; M&amp;K INDUSTRIES &nbsp; / &nbsp; 2.0.0</small><h1>Dateiverzeichnis</h1>"""
page+=f'<p>{len(paths)} Dateien im entpackten Paket. Angegeben sind Dateiname, Aufgabe, Größe in Bytes und SHA-256. Verzeichnis und Prüfliste sind von der Selbstreferenz ausgenommen. Die Prüfliste enthält den Hash dieses Verzeichnisses.</p><p><a href="Zuerst%20lesen.html">Erste Schritte</a> · <a href="Unterlagen/Handbuch.html">Handbuch</a> · <a href="Pruefung/SHA256.txt">SHA-256</a></p>'
groups['Webversion']='Öffentliches Zugangsportal und interne Browseroberfläche'
names.update({'bilder.js':'Dateien, DICOM-Vorschau, Schnittebenen und 3D','module.css':'Zusätzliche Fachansichten','module.js':'Aufträge, Praxis, Kalender, Notizen und Netzzugang','portal.js':'Prüft die private Zieladresse und öffnet den Arbeitsplatz','portal.css':'Gestaltung des Webportals','Betrieb.html':'Netz, Rollen, Bildformate und Konfiguration'})
for folder,heading in groups.items():
    page+=f'<h2>{folder if folder!="." else "Hauptordner"} &nbsp; / &nbsp; {heading}</h2><table>'
    for p in paths:
        if (p.parent==root and folder!='.') or (p.parent!=root and p.relative_to(root).parts[0]!=folder):continue
        desc=names.get(p.name,('Python-Erweiterung · '+p.stem.strip('_')) if p.suffix=='.pyd' else 'Laufzeitbibliothek · '+p.stem)
        if 'vendor' in p.parts:desc='Komponente · '+p.relative_to(root/'Laufzeit/vendor').parts[0]
        if 'Website' in p.parts and p.name=='index.html':desc='Öffentlicher Einstieg für die Unternehmenswebsite'
        size,digest=('–','–') if p in [index,dest] else (str(p.stat().st_size),sha(p))
        page+=f'<tr><td>{html.escape(p.relative_to(root/folder).as_posix())}</td><td>{html.escape(desc)}</td><td>{size}</td><td>{digest}</td></tr>'
    page+='</table>'
page+='<p>Lokale Daten liegen außerhalb des Pakets unter <code>%LOCALAPPDATA%\\MK Industries\\Klinikakte\\Daten</code>. Die Datei akte.db enthält Konten, Fälle und Protokoll. Sicherungen liegen im selben Ordner. Exportierte Dokumente verbleiben am gewählten Speicherort.</p><footer>Powered by M&amp;K Industries · © 2026 M&amp;K Industries</footer></html>'
index.write_text(page,encoding='utf8')
dest.write_text(''.join(f'{sha(p)}  {p.relative_to(root).as_posix()}\n' for p in paths if p!=dest),encoding='utf8')
print(len(paths),'Dateien')

