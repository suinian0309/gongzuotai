"""Real StoryboardEditor in Chromium; local generated solid colors, no media network."""
import pathlib, tempfile, threading, functools, http.server, json
from playwright.sync_api import sync_playwright, expect
from types import SimpleNamespace
from runpy import run_path
base_test=SimpleNamespace(**run_path(str(pathlib.Path(__file__).with_name("web-cut-timeline-journey.py"))))
def main():
 with tempfile.TemporaryDirectory(prefix="cut-head-") as tmp:
  root=pathlib.Path(tmp)
  base_test.run(base_test.ESBUILD,"studio/tests/web-cut-entry.fixture.tsx","--bundle","--jsx=automatic",'--define:process.env.NODE_ENV="production"',"--outfile="+str(root/"app.js"))
  (root/"index.html").write_text('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>',encoding="utf-8")
  a=root/"two-colors.webm";b=root/"blue.webm"
  base_test.run("ffmpeg","-v","error","-f","lavfi","-i","color=c=red:s=320x180:r=25:d=0.5","-f","lavfi","-i","color=c=lime:s=320x180:r=25:d=2","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-an","-c:v","libvpx","-g","10",str(a))
  base_test.run("ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=320x180:r=25:d=2","-an","-c:v","libvpx",str(b))
  class Quiet(http.server.SimpleHTTPRequestHandler):
   def log_message(self,*args):pass
  srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=tmp))
  threading.Thread(target=srv.serve_forever,daemon=True).start(); origin="http://127.0.0.1:"+str(srv.server_port)
  try:
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=base_test.BROWSER,headless=True,args=["--autoplay-policy=no-user-gesture-required"])
    for width in (1280,390):
     ctx=browser.new_context(viewport={"width":width,"height":774},reduced_motion="reduce")
     external=[];ctx.route("http*/**",lambda rt:rt.continue_() if rt.request.url.startswith(origin+"/") else (external.append(rt.request.url),rt.abort())[1])
     page=ctx.new_page(); errors=[]; page.on("pageerror",lambda e:errors.append(str(e)));page.goto(origin)
     page.get_by_text("专业时间线 · 源片剪辑、字幕与审片",exact=True).click()
     panel=page.locator("details.ks-cut")
     def btn(n):return panel.get_by_role("button",name=n,exact=True)
     def lab(n):return panel.get_by_label(n,exact=True)
     def head(expected):expect(lab("全局播放头")).to_have_text(expected)
     def status(expected):expect(panel.get_by_role("status")).to_contain_text(expected)
     def attach(f):lab("时间线源片").set_input_files(str(f));expect(panel.get_by_text("原件已匹配",exact=False)).to_be_visible()
     def jump(s):lab("全局定位（秒）").fill(str(s));btn("定位播放头").click()
     def color(expected,t=None):
      expr="""([code,t])=>{const v=document.querySelector('details.ks-cut video');if(!v||v.seeking||v.readyState<2||t!==null&&Math.abs(v.currentTime-t)>.035)return false;const c=document.createElement('canvas');c.width=c.height=1;const q=c.getContext('2d');q.drawImage(v,0,0,1,1);const p=q.getImageData(0,0,1,1).data;return p[code]>175&&p[(code+1)%3]<70&&p[(code+2)%3]<70?[...p].slice(0,3):false}"""
      return page.wait_for_function(expr,arg=[expected,t],timeout=7000).json_value()
     attach(a);lab("源片入点（秒）").fill(".8");btn("保存剪辑范围").click();status("剪辑范围已保存")
     jump(.321);head("00:00:00.321");green=color(1,1.121)
     btn("播放头设为字幕起点").click();expect(lab("字幕起点（秒）")).to_have_value("0.321")
     jump(.8);btn("播放头设为字幕终点").click();expect(lab("字幕终点（秒）")).to_have_value("0.8");lab("字幕文本").fill("绿色待校字幕");btn("添加时间字幕").click();status("字幕已写入")
     jump(.321);expect(lab("实时字幕")).to_have_text("绿色待校字幕");btn("播放头前进0.1秒").click();head("00:00:00.421")
     btn("使用播放头时间").click();expect(lab("标记位置（秒）")).to_have_value("0.421");lab("审片意见").fill("此处复核");btn("记录审片意见").click();status("审片意见已保存")
     jump(1);head("00:00:01.000");expect(panel.locator(".ks-cut-span.is-selected .ks-cut-clip")).to_contain_text("第二镜");expect(btn("从播放头连续预览")).to_be_disabled()
     jump(.75);btn("从播放头连续预览").click();status("预览停在 第二镜");head("00:00:01.000")
     attach(b);blue=color(2,0);jump(1.2);expect(lab("全局播放头")).to_have_text("00:00:01.200")
     firstcue=panel.get_by_role("button",name="轨道编辑字幕：镜头 1，1，绿色待校字幕");firstcue.click();head("00:00:00.321");expect(lab("字幕文本")).to_have_value("绿色待校字幕")
     lab("字幕文本").fill("绿色已修改");btn("保存字幕修改").click();status("字幕已写入");expect(lab("实时字幕")).to_have_text("绿色已修改")
     panel.get_by_role("button",name="定位审片标记：镜头 1，1，此处复核").click();head("00:00:00.421");expect(lab("标记位置（秒）")).to_have_value("0.421")
     jump(.9);btn("从播放头连续预览").click();expect(panel.locator(".ks-cut-span.is-selected .ks-cut-clip")).to_contain_text("第二镜",timeout=5000);color(2);status("已到达时间线末尾");head("00:00:02.000");btn("从播放头连续预览").click();status("已到达时间线末尾");head("00:00:02.000")
     jump(1.4);btn("镜头前移").click();head("00:00:00.400");expect(panel.locator(".ks-cut-span.is-selected .ks-cut-clip")).to_contain_text("第二镜")
     lab("轨道缩放").select_option("2");rail=panel.get_by_role("region",name="可横向滚动的多镜头轨道")
     if width==390:assert rail.evaluate("(e)=>e.scrollWidth>e.clientWidth")
     assert panel.evaluate("(e)=>e.scrollWidth<=e.clientWidth+2"),panel.evaluate("(e)=>[e.scrollWidth,e.clientWidth]")
     page.reload();page.get_by_text("专业时间线 · 源片剪辑、字幕与审片",exact=True).click()
     expect(panel.get_by_text("待重新选择原件",exact=False)).to_be_visible()
     panel.get_by_role("button",name="轨道编辑字幕：镜头 2，1，绿色已修改").click();head("00:00:01.321")
     expect(lab("字幕文本")).to_have_value("绿色已修改")
     assert not errors and not external,(errors,external)
     print(json.dumps(dict(width=width,green=green,blue=blue,precisionMs=321,reviewMs=421,continued=True,stoppedMissing=True,persisted=True,externalRequests=0),ensure_ascii=False));ctx.close()
    browser.close()
  finally:srv.shutdown()
if __name__=="__main__":main()
