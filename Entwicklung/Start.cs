using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Diagnostics;
using System.Reflection;
using System.Threading;
using System.Security.Cryptography;

[assembly: AssemblyTitle("M&K Medizin")]
[assembly: AssemblyDescription("Klinik und Hausarztpraxis")]
[assembly: AssemblyCompany("M&K Industries")]
[assembly: AssemblyProduct("M&K Medizin")]
[assembly: AssemblyCopyright("© 2026 M&K Industries")]
[assembly: AssemblyVersion("2.0.0.0")]

sealed class Arbeitsplatz : Form {
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly Process dienst = new Process();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Label status = new Label();
    readonly Button starten = new Button();
    readonly Color blau = Color.FromArgb(8,68,109);
    bool ende, fehler;
    string url;
    [STAThread] static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (args.Length == 1 && args[0] == "--pruefen") {
            try { Pruefen(); Environment.ExitCode = 0; }
            catch { Environment.ExitCode = 2; }
            return;
        }
        bool first;
        using (var single = new Mutex(true,@"Local\MKIndustries.Klinikakte.1",out first)) {
            if (!first) { MessageBox.Show("M&K Medizin läuft bereits. Öffnen Sie das Symbol im Infobereich der Taskleiste.","M&K Medizin"); return; }
            Application.Run(new Arbeitsplatz());
        }
    }
    static void Pruefen() {
        string basePath = AppDomain.CurrentDomain.BaseDirectory;
        string manifest = Path.Combine(basePath,@"Pruefung\SHA256.txt");
        int count=0;
        using(var sha=SHA256.Create()) {
            foreach(var row in File.ReadAllLines(manifest)){
                if (row.Length<67) throw new InvalidDataException("Ungültige Prüfliste.");
                var name=row.Substring(66);
                var path=Path.GetFullPath(Path.Combine(basePath,name));
                if (!path.StartsWith(basePath,StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                using(var f=File.OpenRead(path)){
                    if (!String.Equals(BitConverter.ToString(sha.ComputeHash(f)).Replace("-",""),row.Substring(0,64),StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Abweichende Datei: "+name);
                }
                count++;
            }
        }
        if(count<10)throw new InvalidDataException("Prüfliste unvollständig.");
    }
    void Textfeld(string text,int x,int y,int w,int h,float size,FontStyle style) {
        var label=new Label{UseMnemonic=false,Text=text,Location=new Point(x,y),Size=new Size(w,h),Font=new Font("Segoe UI",size,style),ForeColor=blau};
        Controls.Add(label);
    }
    void Knopf(Button b,string text,int x,int w,EventHandler click){
        b.Text=text;b.Location=new Point(x,156);b.Size=new Size(w,39);b.FlatStyle=FlatStyle.Flat;b.ForeColor=blau;b.Click+=click;
        Controls.Add(b);
    }
    Arbeitsplatz(){
        Text="M&K Medizin  |  M&&K Industries".Replace("&&","&");
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font=new Font("Segoe UI",10);BackColor=Color.White;StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;
        ClientSize=new Size(525,254);
        Controls.Add(new Panel{BackColor=blau,Dock=DockStyle.Top,Height=6});
        Textfeld("M&K Medizin",24,23,470,40,20,FontStyle.Bold);
        Textfeld("KLINIK UND HAUSARZTPRAXIS     /     2.0",27,67,460,26,9,FontStyle.Bold);
        status.SetBounds(27,104,475,48);status.Text="Lokaler Dienst wird vorbereitet …";Controls.Add(status);
        Knopf(starten,"Arbeitsplatz öffnen",26,180,delegate{Oeffnen();});starten.Enabled=false;starten.BackColor=blau;starten.ForeColor=Color.White;
        Knopf(new Button(),"Handbuch",218,126,delegate{Process.Start(Path.Combine(root,@"Unterlagen\Handbuch.html"));});
        Knopf(new Button(),"Beenden",356,139,delegate{Close();});
        Textfeld("Powered by M&K Industries   ·   © 2026 M&K Industries",193,221,332,24,8.5f,FontStyle.Regular);
        tray.Icon=Icon;tray.Text="M&K Medizin · M&K Industries";tray.Visible=true;
        var menu=new ContextMenuStrip();
        menu.Items.Add("M&K Medizin öffnen",null,delegate{Oeffnen();});
        menu.Items.Add("Dienst anzeigen",null,delegate{Show();WindowState=FormWindowState.Normal;Activate();});
        menu.Items.Add("Dienst beenden",null,delegate{Close();});
        tray.ContextMenuStrip=menu;tray.DoubleClick+=delegate{Oeffnen();};
        Shown+=delegate{StartDienst();};
    }
    void StartDienst(){
        try{
            Pruefen();
            dienst.StartInfo=new ProcessStartInfo(Path.Combine(root,@"Laufzeit\python.exe"),"-I -B klinik.py --desktop"){
                UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Path.Combine(root,"Programm"),
                RedirectStandardInput=true,RedirectStandardOutput=true
            };
            dienst.Start();
            dienst.EnableRaisingEvents=true;
            dienst.Exited+=delegate{if(!ende&&IsHandleCreated)BeginInvoke(new Action(delegate{if(!ende)Fehler("Der lokale Dienst wurde beendet. Bitte starten Sie die Anwendung neu.");}));};
            var start=dienst.StandardOutput.ReadLineAsync();
            if(!start.Wait(30000)||String.IsNullOrEmpty(start.Result)||!start.Result.StartsWith("http://127.0.0.1:"))throw new Exception("Der lokale Dienst konnte nicht starten. Entpacken Sie alle Dateien und prüfen Sie die Schreibrechte für das Windows-Profil.");
            url=start.Result;status.ForeColor=Color.FromArgb(13,103,72);
            status.Text="Dienst aktiv. Der Arbeitsplatz läuft lokal auf diesem PC.\nBei minimiertem Fenster bleibt der Dienst erreichbar.";
            starten.Enabled=true;Oeffnen();
        }catch(Exception ex){Fehler(ex.Message);}
    }
    void Fehler(string text){if(fehler)return;fehler=true;starten.Enabled=false;WindowState=FormWindowState.Normal;status.Text="Start fehlgeschlagen.";MessageBox.Show(this,text,"M&K Medizin",MessageBoxButtons.OK,MessageBoxIcon.Error);}
    void Oeffnen(){
        if(!starten.Enabled)return;
        try{
            var browser=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Microsoft\Edge\Application\msedge.exe");
            if(File.Exists(browser))Process.Start(new ProcessStartInfo(browser,"--app="+url+" --start-maximized"){UseShellExecute=false});
            else Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
            WindowState=FormWindowState.Minimized;
        }catch{MessageBox.Show("Bitte richten Sie einen aktuellen Standardbrowser ein.","M&K Medizin");}
    }
    protected override void OnFormClosing(FormClosingEventArgs e){
        if(!fehler&&e.CloseReason==CloseReason.UserClosing&&MessageBox.Show("Alle Arbeitsfenster gespeichert und abgemeldet? Beim Beenden des Dienstes gehen ungespeicherte Eingaben verloren.","Lokalen Dienst beenden",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){e.Cancel=true;return;}
        ende=true;tray.Visible=false;tray.Dispose();
        try {if(!dienst.HasExited){dienst.StandardInput.Close();dienst.WaitForExit(6000);}}catch(InvalidOperationException){}
        dienst.Dispose();base.OnFormClosing(e);
    }
}
