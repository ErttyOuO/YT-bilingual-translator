using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;
using System.Web.Script.Serialization;

[assembly: AssemblyTitle("YT Bilingual Translator — Windows AI")]
[assembly: AssemblyProduct("YT Bilingual Translator")]
[assembly: AssemblyVersion("0.69.0.0")]

partial class Setup {
#if QA
    const string Host = "com.ytbbi.voice.liteqa";
#else
    const string Host = "com.ytbbi.voice";
#endif
    const string Key = @"Software\Mozilla\NativeMessagingHosts\" + Host;
    static readonly string Base = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
#if QA
    static readonly string Home = Path.Combine(Base,"YTBI-Setup-LiteQA");
#else
    static readonly string Home = Base;
#endif
    static readonly string Root = Path.Combine(Home,"YTBI-Voice");
    static string At(string file) { return Path.Combine(Root,file); }

    static readonly string[] Names = {"engine","edition","CohereLabs","pfnet","hf","venv","deps.log","torch.log","preflight.log",
        ".ytbi-voice","runtime",".install","voice-host.py","voice-host.json","voice-host.bat"};
    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    static string Edition() {
        if (!Directory.Exists(Root)) return "";
        if (!File.Exists(At("edition"))) return "Classic";
        var name=File.ReadAllText(At("edition")).Trim();
        if(name!="Lite" && name!="Boost")throw new IOException("無法識別版本。");
        return name;
    }
    static bool Complete() {
        return new[]{@"engine\python\python.exe",@"engine\host.py",@"engine\llama-server.exe",
            @"engine\asr\encoder\model.onnx.data",@"engine\plamo-3-translate-0.8b-Q4_K_M.gguf",
            "voice-host.json","voice-host.bat"}.All(f=>File.Exists(At(f))) &&
            (Edition()!="Boost" || File.Exists(At(@"engine\ggml-cuda.dll")));
    }
    static bool Registered() {
        using (var key=Registry.CurrentUser.OpenSubKey(Key)) {
            if(key==null) return false;
            if(key.ValueCount!=1 || key.SubKeyCount!=0 || (string)key.GetValue("")!=At("voice-host.json"))
                throw new IOException("偵測到其他安裝的 Firefox 設定，未變更登錄項目。");
            return true;
        }
    }
    static long Scan(string dir) {
        if ((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0) throw new IOException("此目錄含有連結，已停止操作。");
        long size=0;
        foreach(string path in Directory.EnumerateFileSystemEntries(dir)) {
            if(dir==Root && !Names.Contains(Path.GetFileName(path))) throw new IOException("含其他檔案，請先檢查 " + path);
            var attr=File.GetAttributes(path);
            if((attr&FileAttributes.ReparsePoint)!=0) throw new IOException("拒絕存取連結 " + path);
            size+=(attr&FileAttributes.Directory)!=0 ? Scan(path) : new FileInfo(path).Length;
        }
        return size;
    }
    static long Inspect() {
        if(Directory.Exists(Home) && (File.GetAttributes(Home)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("拒絕存取重新導向的安裝位置。");
        if(!Directory.Exists(Root)) return 0;
        long size=Scan(Root);
        if(File.Exists(At(".ytbi-voice")) && File.ReadAllText(At(".ytbi-voice")).Trim()=="ytbbi-voice-v1") return size;
        if(File.Exists(At(@"venv\pyvenv.cfg")) &&
           File.ReadAllText(At(@"CohereLabs\revision")).Trim()=="bb5db01cc62986c11ea68c7e141ca95a262cc35b" &&
           File.ReadAllText(At(@"pfnet\revision")).Trim()=="81cf269eda669a128657aae7337fe6518eda772a") return size;
        throw new IOException("無法確認資料夾來源，已停止操作。");
    }
    static void Inactive() {
        foreach(var p in Process.GetProcessesByName("python").Concat(Process.GetProcessesByName("llama-server"))) using(p) {
            try {
                if(p.MainModule!=null && p.MainModule.FileName.StartsWith(Root+"\\",StringComparison.OrdinalIgnoreCase))
                    throw new IOException("請先停止所有分頁的 AI 辨識，並關閉手動服務。");
            } catch(System.ComponentModel.Win32Exception) {} catch(InvalidOperationException) {}
        }
    }
    void Remove(long confirmed) {
        Inactive();
        if(Inspect()!=confirmed) throw new IOException("目錄內容已變更，請重新確認。");
        bool registered=Registered();
        Directory.Delete(Root,true);
        if(registered) Registry.CurrentUser.DeleteSubKey(Key);
        CleanQA();
    }
    volatile bool cancelled;
    volatile string phase="", detail="";
    volatile int percent=-1;
    readonly object sync=new object();
    Process child;
    string work;
    // Temporary downloads stay on the installation drive and belong only to this run.
    string TempFile(string file) { return Path.Combine(work,file); }
    void Check() { if(cancelled) throw new OperationCanceledException(); }
    void Stage(string s) { Check(); phase=s; detail="處理中，請稍候…"; percent=-1; }
    void Progress(long done,long total) {
        if(total<1024*1024) return;
        percent=(int)Math.Min(100,100*done/total);
        detail=String.Format("{0:N1} / {1:N1} MiB   ·   {2}%",done/1048576.0,total/1048576.0,percent);
    }
    void Run(string exe,string args) {
        Check();
        var info=new ProcessStartInfo(exe,"-I -B -u -X utf8 "+args) {
            WorkingDirectory=work,CreateNoWindow=true,UseShellExecute=false,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
        };
        info.EnvironmentVariables["LOCALAPPDATA"]=Home;
        info.EnvironmentVariables["TEMP"]=info.EnvironmentVariables["TMP"]=work;
        info.EnvironmentVariables.Remove("YTBI_CPU");
        string last="";
        using(var p=new Process{StartInfo=info}) {
            p.ErrorDataReceived+=(o,e)=>{if(!String.IsNullOrWhiteSpace(e.Data)) last=e.Data;};
            lock(sync) { Check(); p.Start(); child=p; }
            p.BeginErrorReadLine();
            string line;
            while((line=p.StandardOutput.ReadLine())!=null) {
                int n;
                if(line.EndsWith("%") && Int32.TryParse(line.TrimEnd('%'),out n)){
                    percent=Math.Min(100,Math.Max(0,n));detail="目前檔案 "+percent+"%";
                }
            }
            p.WaitForExit();
            lock(sync) child=null;
            Check();
            if(p.ExitCode!=0) throw new IOException(last.Length>0 ? last : "安裝程序結束，代碼 "+p.ExitCode);
        }
    }
    static void CleanQA() {
#if QA
        if(Directory.Exists(Home) && !Directory.EnumerateFileSystemEntries(Home).Any())Directory.Delete(Home);
#endif
    }
    class Asset {
        public string kind {get;set;}
        public string name {get;set;}
        public string url {get;set;}
        public string sha {get;set;}
        public long size {get;set;}
    }
    static bool Verified(string path,Asset a) {
        if(!File.Exists(path) || new FileInfo(path).Length!=a.size)return false;
        using(var sha=SHA256.Create())
        using(var file=File.OpenRead(path))
            return BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant()==a.sha;
    }
    void Fetch(Asset a,string dest) {
        var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"curl.exe"),
            "-q -fsSL --proto =https --proto-redir =https --retry 2 --connect-timeout 20 --speed-time 40 --speed-limit 512 -o \""+dest+"\" \""+a.url+"\"") {
            WorkingDirectory=work,CreateNoWindow=true,UseShellExecute=false,RedirectStandardError=true
        };
        using(var p=new Process{StartInfo=info}) {
            lock(sync){Check();p.Start();child=p;}
            try {
                var err=p.StandardError.ReadToEndAsync();
                while(!p.WaitForExit(180)) {
                    if(File.Exists(dest))Progress(new FileInfo(dest).Length,a.size);
                }
                Check();
                if(p.ExitCode!=0)throw new IOException(a.name+" 下載失敗。"+err.Result.Trim());
            } finally {lock(sync)child=null;}
        }
        if(!Verified(dest,a))throw new IOException(a.name+" SHA-256 驗證失敗。");
    }
    void Unpack(Asset a,string file,string engine) {
        string target=engine;
        if(a.kind=="python")target=Path.Combine(engine,"python");
        if(a.kind=="wheel")target=Path.Combine(engine,@"python\Lib\site-packages");
        using(var zip=ZipFile.OpenRead(file))foreach(var entry in zip.Entries) {
            Check();
            if(entry.Name=="")continue;
            string name=entry.FullName;
            if(a.kind=="cpu" || a.kind=="boost") {
                name=entry.Name;
                bool cuda=name=="ggml-cuda.dll" || name=="cublasLt64_12.dll" || name=="cublas64_12.dll" || name=="cudart64_12.dll";
                if(a.kind=="boost" && !cuda)continue;
                if(a.kind=="cpu" && !(name=="llama-server.exe" || name.StartsWith("LICENSE") ||
                    (name.EndsWith(".dll") && name!="ggml-rpc.dll" && (!name.EndsWith("-impl.dll") || name=="llama-server-impl.dll"))))continue;
            }
            string path=Path.GetFullPath(Path.Combine(target,name));
            if(!path.StartsWith(target+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("套件路徑錯誤");
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            entry.ExtractToFile(path,true);
        }
        File.Delete(file);
    }
    bool vocals,updateOnly;
    static bool HasVocals(){
        return File.Exists(At(@"engine\vocals\voc-ft.onnx")) &&
            File.Exists(At(@"engine\vocals\dml\onnxruntime\__init__.py"));
    }
    void CopyEngine(string from,string to) {
        Directory.CreateDirectory(to);
        foreach(string path in Directory.EnumerateFileSystemEntries(from)) {
            Check();
            string name=Path.GetFileName(path);
            if(name=="vocals" || name=="__pycache__")continue;
            var attr=File.GetAttributes(path);
            if((attr&FileAttributes.ReparsePoint)!=0)throw new IOException("請移除安裝目錄中的連結。");
            string dest=Path.Combine(to,name);
            if((attr&FileAttributes.Directory)!=0)CopyEngine(path,dest);
            else File.Copy(path,dest);
        }
    }
    void Prepare(string choice) {
        string engine=TempFile("engine");
        Directory.CreateDirectory(engine);
        var json=new JavaScriptSerializer();
        Asset[] all;
        using(var reader=new StreamReader(Resource("packages.json")))all=json.Deserialize<Asset[]>(reader.ReadToEnd());
        var assets=all.Where(x=>x.kind!="boost" || choice=="Boost").ToArray();
        int index=0;
        if(updateOnly) {
            Stage("沿用現有 Windows AI 與模型");
            CopyEngine(At("engine"),engine);
        } else foreach(var a in assets) {
            Stage((++index)+" / "+assets.Length+"   "+a.name);
            if(a.kind=="model") {
                string path=Path.Combine(engine,a.name);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                string prior=At(Path.Combine("engine",a.name));
                if(Verified(prior,a)){
                    detail="沿用已驗證模型";File.Copy(prior,path);
                    if(!Verified(path,a))throw new IOException("複製模型失敗。");
                } else Fetch(a,path);
            } else {
                string file=TempFile("download.zip");
                Fetch(a,file);
                detail="正在解壓縮…";percent=-1;
                Unpack(a,file,engine);
            }
        }
        File.WriteAllText(Path.Combine(engine,@"python\python312._pth"),"python312.zip\r\n.\r\nLib/site-packages\r\n..\r\n",Encoding.ASCII);
        foreach(string f in new[]{"cores.py","speech.py","host.py","lite.py","lifetime.py","check.py","demo.wav","vocal_setup.py","vocal_worker.py","enhance.py"})
            using(var src=Resource(f))using(var dst=File.Create(Path.Combine(engine,f)))src.CopyTo(dst);
        if(vocals){
            string python=Path.Combine(engine,@"python\python.exe");
            Stage("下載共用人聲分離元件");
            Run(python,@"engine\vocal_setup.py");
            Stage("驗證人聲分離與 DirectML");
            Run(python,@"engine\vocal_worker.py --check");
        }
        Stage("測試語音辨識與繁中翻譯");
        Run(Path.Combine(engine,@"python\python.exe"),@"engine\check.py "+choice);
        File.WriteAllText(TempFile("edition"),choice);
        File.WriteAllText(TempFile(".ytbi-voice"),"ytbbi-voice-v1");
        File.WriteAllText(TempFile("voice-host.bat"),"@echo off\r\n\"%~dp0engine\\python\\python.exe\" -I -B -u -X utf8 \"%~dp0engine\\host.py\"\r\n",Encoding.ASCII);
        File.WriteAllText(TempFile("voice-host.json"),json.Serialize(new {
            name=Host,description="YT Bilingual Translator Voice",type="stdio",path=At("voice-host.bat"),
            allowed_extensions=new[]{"yt-bilingual-subtitle-translator@github-ErttyOuO"}
        }));
    }
    volatile bool committing;
    string selection;
    void Install() {
        Stage("正在準備安裝");
        Inactive();Inspect();Registered();
        Directory.CreateDirectory(Home);
        work=Path.Combine(Home,"YTBI-Voice.stage-"+Guid.NewGuid().ToString("N"));
        string backup=work+".old";
        Directory.CreateDirectory(work);
        try {
            Prepare(selection);
            Inactive();
            if(Inspect()!=used)throw new IOException("安裝內容有變動，請重試。");
            bool registered=Registered();
            Stage("正在啟用 Firefox 連線");
            lock(sync){Check();committing=true;}
            if(Directory.Exists(Root))Directory.Move(Root,backup);
            try {
                Directory.Move(work,Root);
                if(!registered)using(var key=Registry.CurrentUser.CreateSubKey(Key))key.SetValue("",At("voice-host.json"));
            } catch {
                if(Directory.Exists(Root))Directory.Move(Root,work);
                if(Directory.Exists(backup))Directory.Move(backup,Root);
                throw;
            }
            if(Directory.Exists(backup)){Scan(backup);Directory.Delete(backup,true);}
        } finally {
            lock(sync){child=null;committing=false;}
            if(Directory.Exists(work)){Scan(work);Directory.Delete(work,true);}
            CleanQA();
        }
    }
}
