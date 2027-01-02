"""Actual Chromium local audio export and synchronization using self-made diagnostic tones (not music)."""
import re, array, math, wave, json, pathlib, tempfile, threading, functools, http.server, os
from types import SimpleNamespace
from runpy import run_path
from playwright.sync_api import sync_playwright, expect
base=SimpleNamespace(**run_path(str(pathlib.Path(__file__).with_name("web-cut-timeline-journey.py"))))
RATE=48000
def make_wav(path,seconds,f,level,other=None):
 with wave.open(str(path),"wb") as w:
  w.setnchannels(1);w.setsampwidth(2);w.setframerate(RATE)
  w.writeframes(array.array("h",(int(32767*level*math.sin(2*math.pi*(other if other and k<RATE*.25 else f)*k/RATE)) for k in range(int(seconds*RATE)))).tobytes())
def amplitude(samples,f,a,b):
 data=samples[int(a*RATE):int(b*RATE)]
 assert data
 if f==0:return math.sqrt(sum(x*x for x in data)/len(data))
 return 2*abs(sum(x*complex(math.cos(2*math.pi*f*j/RATE),-math.sin(2*math.pi*f*j/RATE)) for j,x in enumerate(data)))/len(data)
def main():
 with tempfile.TemporaryDirectory(prefix="cut-audio-") as tmp:
  root=pathlib.Path(tmp);a=root/"visual.webm";voice=root/"voice-diagnostic.wav";amb=root/"ambient-diagnostic.wav"
  base.run(base.ESBUILD,"studio/tests/web-cut-entry.fixture.tsx","--bundle","--jsx=automatic",'--define:process.env.NODE_ENV="production"',"--outfile="+str(root/"app.js"))
  (root/"index.html").write_text('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>',encoding="utf-8")
  base.run("ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=320x180:r=25:d=2","-an","-c:v","libvpx",str(a))
  make_wav(voice,1,1000,.4,300);make_wav(amb,1,2400,.3)
  class Quiet(http.server.SimpleHTTPRequestHandler):
   def log_message(self,*args):pass
  srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=tmp));threading.Thread(target=srv.serve_forever,daemon=True).start();origin="http://127.0.0.1:"+str(srv.server_port)
  try:
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=base.BROWSER,headless=True,args=["--autoplay-policy=no-user-gesture-required"])
    for width in tuple(map(int,os.environ.get("STUDIO_TEST_WIDTHS","1280,390").split(","))):
     ctx=browser.new_context(viewport={"width":width,"height":774},reduced_motion="reduce",accept_downloads=True)
     ctx.add_init_script("""window.__soundStarts=[];(()=>{const original=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){window.__soundStarts.push(args);return original.apply(this,args)}})()""")
     external=[];ctx.route("http*/**",lambda rt:rt.continue_() if rt.request.url.startswith(origin+"/") else (external.append(rt.request.url),rt.abort())[1])
     p=ctx.new_page();errors=[];p.on("pageerror",lambda e:errors.append(str(e)));p.goto(origin)
     allowed=[False];dialog_count=[0]
     def dialog(d):
      dialog_count[0]+=1
      if allowed[0]:d.accept()
      else:d.dismiss()
     p.on("dialog",dialog)
     p.get_by_text("专业时间线 · 源片剪辑、字幕与审片",exact=True).click()
     panel=p.locator("details.ks-cut")
     def btn(n):return panel.get_by_role("button",name=n,exact=True)
     def lab(n):return panel.get_by_label(n,exact=True)
     def status(n):expect(panel.get_by_role("status")).to_contain_text(n,timeout=10000)
     def attach_video():lab("时间线源片").set_input_files(str(a));expect(panel.get_by_text("原件已匹配",exact=False).first).to_be_visible()
     def attach_sound(kind,path):
      lab(kind+"原音频").set_input_files(str(path));status(kind+"原件已核对")
     def settings(kind,i,at,dur,g):
      for field,val in (("源入点（秒）",i),("镜头内起点（秒）",at),("时长（秒）",dur),("音量（%）",g)):lab(kind+field).fill(str(val))
      btn("保存"+kind+"轨设置").click()
     def jump(s):lab("全局定位（秒）").fill(str(s));btn("定位播放头").click()
     attach_video();lab("配音原音频").set_input_files(str(voice));expect(panel.get_by_text("未添加配音。",exact=False)).to_be_visible();assert dialog_count[0]==1
     allowed[0]=True;attach_sound("配音",voice);settings("配音",.25,.2,.45,50);status("配音轨设置已保存")
     btn("试听配音").click();expect(panel.get_by_role("status")).to_contain_text(re.compile("正在试听配音|配音试听结束"));p.wait_for_function("window.__soundStarts.some(x=>Math.abs(x[1]-.25)<.002&&Math.abs(x[2]-.45)<.002)");btn("停止配音试听").click()
     attach_sound("环境声",amb);settings("环境声",0,.35,.25,25);status("环境声轨设置已保存")
     settings("环境声",0,.35,.25,80);status("音量和不得超过");settings("环境声",0,.35,.25,25);status("环境声轨设置已保存")
     panel.get_by_role("button",name="定位配音：镜头 1",exact=True).click();expect(lab("全局播放头")).to_have_text("00:00:00.200")
     jump(.3);lab("预览时同步本地声音").check();btn("从播放头连续预览").click()
     p.wait_for_function("window.__soundStarts.some(x=>x[1]>.32&&x[1]<.45&&x[2]>.2&&x[2]<.4)")
     btn("暂停预览").click()
     jump(1);attach_video();attach_sound("环境声",amb);settings("环境声",0,.15,.85,25);status("环境声轨设置已保存")
     p.reload();p.get_by_text("专业时间线 · 源片剪辑、字幕与审片",exact=True).click()
     expect(panel.get_by_text("待重新选择音频原件",exact=False).first).to_be_visible()
     btn("导出源片剪辑 WebM（含声音）").click();status("重新选择配音")
     attach_video();attach_sound("配音",voice);attach_sound("环境声",amb);expect(lab("配音源入点（秒）")).to_have_value("0.25");expect(lab("配音镜头内起点（秒）")).to_have_value("0.2");expect(lab("配音音量（%）")).to_have_value("50")
     jump(1);attach_video() # digest reused; explicitly selects actual local file.
     try:
      with p.expect_download(timeout=25000) as dl:btn("导出源片剪辑 WebM（含声音）").click()
     except Exception:
      print("EXPORT_STATUS",panel.get_by_role("status").inner_text(),flush=True);raise
     out=root/("mixed-"+str(width)+".webm");dl.value.save_as(str(out));status("本地带声音剪辑")
     probe=json.loads(base.run("ffprobe","-v","error","-show_streams","-show_format","-of","json",str(out)))
     assert len(probe["streams"])==2 and {s["codec_type"] for s in probe["streams"]}=={"video","audio"},probe
     sound=next(s for s in probe["streams"] if s["codec_type"]=="audio");assert sound["codec_name"]=="opus"
     assert abs(float(probe["format"]["duration"])-2)<.45,probe["format"]
     pcm=array.array("f");pcm.frombytes(base.run("ffmpeg","-v","error","-i",str(out),"-vn","-af","aresample=async=1:first_pts=0,apad","-t","2","-ac","1","-ar",str(RATE),"-f","f32le","-"))
     packets=json.loads(base.run("ffprobe","-v","error","-select_streams","a:0","-show_packets","-of","json",str(out)))["packets"]
     last_pts=float(packets[-1]["pts_time"])+float(packets[-1]["duration_time"]);assert last_pts>=1.94,last_pts
     estimates={"early":amplitude(pcm,0,.05,.12),"voice":amplitude(pcm,1000,.26,.32),"excluded":amplitude(pcm,300,.26,.32),"both_voice":amplitude(pcm,1000,.43,.51),"both_ambient":amplitude(pcm,2400,.43,.51),"gap":amplitude(pcm,0,.8,.94),"second_ambient":amplitude(pcm,2400,1.3,1.45),"tail_ambient":amplitude(pcm,2400,1.83,1.91)}
     assert estimates["early"]<.025 and estimates["gap"]<.025,estimates
     assert .08<estimates["voice"]<.32 and estimates["excluded"]<.02 and estimates["both_voice"]>.08 and estimates["both_ambient"]>.025 and .025<estimates["second_ambient"]<.15 and estimates["tail_ambient"]>.025,estimates
     assert panel.evaluate("(e)=>e.scrollWidth<=e.clientWidth+2"),panel.evaluate("(e)=>[e.scrollWidth,e.clientWidth]")
     assert not external and not errors,(external,errors)
     print(json.dumps({"width":width,"duration":probe["format"]["duration"],"codec":sound["codec_name"],"audioEndpoint":last_pts,"levels":{k:round(v,4) for k,v in estimates.items()},"dialogs":dialog_count[0],"externalRequests":0},ensure_ascii=False));ctx.close()
    browser.close()
  finally:srv.shutdown()
if __name__=="__main__":main()
