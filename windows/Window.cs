using System;
using System.IO;
using System.Diagnostics;
using System.Globalization;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Markup;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Windows.Shell;

partial class Setup {
    Window window;
    Button start, exit, folder, delete;
    ProgressBar bar;
    bool busy, removing, closing, valid, compatible;
    long used, free;
    string gpu;
    bool confirming;
    const double GiB=1073741824.0;
    readonly Stopwatch elapsed=new Stopwatch();
    T Get<T>(string name) where T:class {return (T)window.FindName(name);}
    void Text(string name,string value) { Get<TextBlock>(name).Text=value; }
    void View(string badge,string title,string description) {
        Text("Badge",badge);Text("Phase",title);Text("Detail",description);
    }
    static Visibility Visible(bool show) {return show ? Visibility.Visible : Visibility.Collapsed;}
    void Detect() {
        compatible=false;
        gpu="未找到 NVIDIA 顯示卡或驅動程式";
        try {
            var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"nvidia-smi.exe"),
                "--query-gpu=name,memory.total,compute_cap,driver_version --format=csv,noheader,nounits"){
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
            using(var p=Process.Start(info)) {
                if(!p.WaitForExit(7000)){p.Kill();return;}
                if(p.ExitCode!=0)return;
                string[] row=(p.StandardOutput.ReadLine()??"").Split(',');
                if(row.Length!=4)return;
                double cap,mem;
                int driver;
                if(!Double.TryParse(row[2],NumberStyles.Float,CultureInfo.InvariantCulture,out cap) ||
                   !Double.TryParse(row[1],out mem) || !Int32.TryParse(row[3].Split('.')[0],out driver)) return;
                gpu=String.Format("{0}  ·  {1:F1} GiB  ·  驅動 {2}",row[0],mem/1024,row[3].Trim());
                compatible=cap>=8 && mem>=2048 && driver>=570 && Environment.Is64BitOperatingSystem;
            }
        } catch(System.ComponentModel.Win32Exception) {}
    }
    bool ready, loaded;
    string current;
    string Label(string key) {return key=="Boost"?"Lite Boost":key=="Classic"?"舊版 PyTorch":key;}
    void Choice() {
        if(!loaded || busy)return;
        selection=Get<RadioButton>("Boost").IsChecked==true?"Boost":"Lite";
        bool boost=selection=="Boost",same=selection==current;
        vocals=Get<CheckBox>("Vocals").IsChecked==true;
        updateOnly=same && ready && (vocals!=HasVocals() || !File.Exists(At(@"engine\enhance.py")));
        double need=(boost?4.0:2.0)+(vocals ? 0.2 : 0);
        bool enough=free/GiB>=need;
        valid=enough && (!boost || compatible) && Environment.Is64BitOperatingSystem;
        start.IsEnabled=valid;
        start.Content=updateOnly?"套用元件變更":current==""?"開始安裝":same?"檢查與修復":"切換版本";
        Text("Disk",String.Format("可用 {0:F1} GiB  ·  另需 {1:F1} GiB{2}",free/GiB,need,current==""?"":"  ·  已用 "+(used/GiB).ToString("F2")+" GiB"));
        string download=boost?"1.89":"1.12";
        if(!enough)View("空間不足","請先釋放磁碟空間","切換時會先保留目前的版本，驗證成功後才替換。");
        else if(boost&&!compatible)View("不相容","請選 Lite 或更新 NVIDIA 驅動","Boost 建議第一張 NVIDIA 顯示卡運算能力 8.0 以上、顯存 2 GiB 以上及 570 系列以上驅動。");
        else if(updateOnly)View("更新元件",vocals?"加入遊戲與歌曲人聲分離":"更新本機引擎，不保留人聲分離",vocals?"沿用本機模型，額外下載約 92 MB。需支援 DirectML 的 GPU。":"保留語音及翻譯模型。取消勾選會移除已安裝的人聲分離元件。");
        else if(same&&ready)View("已安裝",Label(current)+" 已連接 Firefox","在外掛「AI 字幕」開啟 YouTube 或 Twitch，再按播放器 AI。可關閉此視窗。");
        else View(current==""?"尚未安裝":"現有 "+Label(current),current==""?"準備安裝 "+Label(selection):same?"重新驗證 "+Label(current):"從 "+Label(current)+" 切換至 "+Label(selection),
            "首次下載約 "+download+(vocals?" GB，另下載約 92 MB":" GB")+"。相同模型會驗證後沿用，完成後僅保留所選版本。");
    }
    async Task Refresh(string message=null) {
        valid=loaded=false;
        start.IsEnabled=Get<UniformGrid>("Choices").IsEnabled=false;
        delete.Visibility=folder.Visibility=Visibility.Collapsed;
        View("檢查中","正在檢查裝置與現有安裝","不會啟動 AI 模型。");
        try {
            await Task.Run(()=>{
                Detect();
                free=new DriveInfo(Path.GetPathRoot(Root)).AvailableFreeSpace;
                used=Inspect();current=Edition();
                ready=Registered() && Complete();
            });
            if(!window.IsLoaded)return;
            Text("Gpu",gpu);
            Text("Recommendation",compatible?"推薦 Lite Boost":"推薦 Lite");
            folder.Visibility=delete.Visibility=Visible(current!="");
            Get<RadioButton>(current=="Boost" || current=="Lite" ? current : compatible?"Boost":"Lite").IsChecked=true;
            Get<CheckBox>("Vocals").IsChecked=HasVocals();
            Get<CheckBox>("Vocals").IsEnabled=true;
            loaded=Get<UniformGrid>("Choices").IsEnabled=true;
            Choice();
            if(message!=null)View("已停止","操作未完成",message);
        } catch(Exception e){View("無法操作","請檢查安裝位置",e.Message);}
    }
    void Tick() {
        if(!busy)return;
        bar.IsIndeterminate=percent<0;
        bar.Value=Math.Max(0,percent);
        window.TaskbarItemInfo.ProgressState=percent<0 ? TaskbarItemProgressState.Indeterminate : TaskbarItemProgressState.Normal;
        window.TaskbarItemInfo.ProgressValue=bar.Value/100;
        View(removing?"移除中":cancelled?"取消中":"安裝中",cancelled?"正在停止安裝…":phase,
            detail+"   ·   "+elapsed.Elapsed.ToString(@"hh\:mm\:ss"));
    }
    void Cancel(bool close) {
        if(removing||committing){closing=closing||close;return;}
        if(cancelled){closing=closing||close;return;}
        closing=close;
        lock(sync) {
            if(committing)return;
            cancelled=true;exit.IsEnabled=false;
            if(child!=null && !child.HasExited) {
                // The venv redirector starts the interpreter as its child.
                var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"taskkill.exe"),
                    "/PID "+child.Id+" /T /F"){UseShellExecute=false,CreateNoWindow=true};
                try { using(var stop=Process.Start(info)) stop.WaitForExit(5000); }
                catch(System.ComponentModel.Win32Exception) { if(!child.HasExited) child.Kill(); }
            }
        }
    }
    async Task Work(bool remove) {
        if(busy || (!remove&&!valid))return;
        if(!remove && current!="" && current!=selection &&
           MessageBox.Show(window,"將以 "+Label(selection)+" 替換 "+Label(current)+"。驗證成功後會移除舊環境與不再需要的模型。是否繼續？",
           "切換 Windows AI 版本",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)!=MessageBoxResult.Yes)return;
        Get<CheckBox>("Vocals").IsEnabled=false;
        Get<UniformGrid>("Choices").IsEnabled=false;
        busy=true;removing=remove;cancelled=closing=false;
        start.Visibility=folder.Visibility=delete.Visibility=Visibility.Collapsed;
        exit.Content=remove?"請稍候":"取消安裝";
        exit.IsEnabled=!remove;
        bar.Visibility=Visibility.Visible;
        phase=remove?"正在移除本機 AI 元件":"正在準備安裝";detail="請稍候…";percent=-1;
        elapsed.Restart();Tick();
        string error=null;
        try {await Task.Run(()=>{if(remove) Remove(used);else Install();});}
        catch(Exception e){error=cancelled?"已取消，先前版本未變更。":e.Message;}
        elapsed.Stop();
        window.TaskbarItemInfo.ProgressState=TaskbarItemProgressState.None;
        busy=removing=false;
        if(closing){window.Close();return;}
        start.Visibility=Visibility.Visible;
        exit.Content="關閉";exit.IsEnabled=true;
        bar.Visibility=Visibility.Collapsed;bar.IsIndeterminate=false;
        await Refresh(error);
        if(remove) View(error==null?"已移除":"請檢查",error==null?"已完整移除 Windows AI 元件":"未能完成移除",error??"已清除專用環境、兩個模型、快取和 Firefox 連接設定。");
    }
#if QA
    // QA-only capture of the WPF content tree, never the desktop.
    void Capture() {
        string badge=Get<TextBlock>("Badge").Text;
        string image=null;
        if(busy && !removing && percent>=23 && percent<=85 && phase.Contains(".zip")) image="download";
        if(busy && phase.StartsWith("測試語音"))image="verify";
        if(!busy && loaded) {
            if(badge=="已安裝")image="installed-"+current;
            if(badge=="已停止")image="cancel";
            if(badge=="尚未安裝")image="setup";
            if(badge=="已移除")image="removed";
            if(badge.StartsWith("現有"))image="switch-"+current;
        }
        if(image==null)return;
        var path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"windows-"+image+".png");
        if(File.Exists(path))return;
        var content=(FrameworkElement)window.Content;
        content.UpdateLayout();
        if(content.ActualWidth<500 || content.ActualHeight<400)return;
        var bitmap=new RenderTargetBitmap((int)Math.Ceiling(content.ActualWidth*2),
            (int)Math.Ceiling(content.ActualHeight*2),192,192,System.Windows.Media.PixelFormats.Pbgra32);
        bitmap.Render(content);
        var png=new PngBitmapEncoder();
        png.Frames.Add(BitmapFrame.Create(bitmap));
        using(var output=File.Create(path))png.Save(output);
    }
#endif


    void Initialize() {
        using(var stream=Resource("Window.xaml"))window=(Window)XamlReader.Load(stream);
        window.TaskbarItemInfo=new TaskbarItemInfo();
        window.MaxHeight=SystemParameters.WorkArea.Height;
        var logo=new BitmapImage();
        using(var stream=Resource("logo.png")){
            logo.BeginInit();logo.CacheOption=BitmapCacheOption.OnLoad;logo.StreamSource=stream;logo.EndInit();
        }
        window.Icon=logo;Get<Image>("Logo").Source=logo;
        Text("Location",@"%LOCALAPPDATA%\YTBI-Voice");Get<TextBlock>("Location").ToolTip=Root;
        Text("SystemInfo","Windows  ·  x64");
        start=Get<Button>("Start");delete=Get<Button>("Delete");folder=Get<Button>("Folder");exit=Get<Button>("Exit");
        bar=Get<ProgressBar>("Bar");
        Get<RadioButton>("Lite").Checked+=(o,e)=>Choice();
        Get<RadioButton>("Boost").Checked+=(o,e)=>Choice();
        Get<CheckBox>("Vocals").Checked+=(o,e)=>Choice();
        Get<CheckBox>("Vocals").Unchecked+=(o,e)=>Choice();
        start.Click+=async (o,e)=>await Work(false);
        exit.Click+=(o,e)=>{if(busy) Cancel(false);else window.Close();};
        folder.Click+=(o,e)=>{if(Directory.Exists(Root))Process.Start("explorer.exe","\""+Root+"\"");};
        delete.Click+=async (o,e)=>{
            if(confirming||busy)return;
            confirming=true;
            if(MessageBox.Show(window,"確定要永久移除 "+(used/GiB).ToString("F2")+" GiB 的內容？\n\n"+Root+
                "\n\n包含專用 Python、模型、快取及 Firefox 連接設定。會保留外掛、單字本與其他翻譯模型。",
                "完整移除 Windows AI 元件",MessageBoxButton.YesNo,MessageBoxImage.Warning,MessageBoxResult.No)==MessageBoxResult.Yes) await Work(true);
            confirming=false;
        };
        window.Closing+=(o,e)=>{if(busy){e.Cancel=true;Cancel(true);}};
        var timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(250)};
        timer.Tick+=(o,e)=>Tick();
#if QA
        if(Environment.GetEnvironmentVariable("YTBI_QA_CAPTURE")=="1")
            timer.Tick+=(o,e)=>Capture();
#endif
        window.Loaded+=async (o,e)=>{timer.Start();await Refresh();};
        window.Closed+=(o,e)=>timer.Stop();
    }
    [STAThread] static void Main() {
        bool first;
        using(var mutex=new Mutex(true,@"Local\YTBI.Windows.Setup",out first)) {
            if(!first){MessageBox.Show("安裝程式已在執行中。");return;}
            var app=new Application();
            var ui=new Setup();
            ui.Initialize();
            app.Run(ui.window);
        }
    }
}
