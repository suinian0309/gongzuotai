"""Actual editor component journey. Edit only locally created, silent color clips.
Run with Python Playwright, Chromium, esbuild, ffmpeg and ffprobe from repo root."""
import os, shutil, json, pathlib, tempfile, threading, subprocess, functools, http.server
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path.cwd()
BROWSER=os.environ.get("STUDIO_BROWSER") or shutil.which("chromium") or shutil.which("google-chrome")
ESBUILD=os.environ.get("ESBUILD") or str(ROOT/"node_modules"/".bin"/("esbuild.cmd" if os.name=="nt" else "esbuild"))
def run(*a): return subprocess.run(a,check=True,stdout=subprocess.PIPE).stdout
def get_color(file,at):
    data=run("ffmpeg","-v","error","-ss",str(at),"-i",str(file),"-frames:v","1","-vf","crop=20:20:150:90,scale=1:1","-pix_fmt","rgb24","-f","rawvideo","-")
    assert len(data)==3, (at, len(data))
    return list(data)
def main():
 with tempfile.TemporaryDirectory(prefix="studio-cut-") as tmp:
    base=pathlib.Path(tmp)
    run(ESBUILD,"studio/tests/web-cut-entry.fixture.tsx","--bundle","--jsx=automatic",'--define:process.env.NODE_ENV="production"',"--outfile="+str(base/"app.js"))
    (base/"index.html").write_text('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>',encoding="utf-8")
    green=base/"warm-to-green.webm";blue=base/"blue.webm"
    run("ffmpeg","-v","error","-f","lavfi","-i","color=c=red:s=320x180:r=25:d=0.8","-f","lavfi","-i","color=c=lime:s=320x180:r=25:d=2","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-an","-c:v","libvpx","-g","10",str(green))
    run("ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=320x180:r=25:d=2","-an","-c:v","libvpx",str(blue))
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self,*args): pass
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=tmp)); threading.Thread(target=server.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(server.server_port)
    try:
      with sync_playwright() as api:
        b=api.chromium.launch(executable_path=BROWSER,headless=True,args=["--autoplay-policy=no-user-gesture-required"])
        for width in (1280,390):
          ctx=b.new_context(viewport={"width":width,"height":844},accept_downloads=True)
          unexpected=[]; ctx.route("http*/**",lambda rt:rt.continue_() if rt.request.url.startswith(origin+"/") else (unexpected.append(rt.request.url),rt.abort())[1])
          page=ctx.new_page();errs=[];page.on("pageerror",lambda exc:errs.append(str(exc)))
          page.goto(origin);page.get_by_text("专业时间线 · 源片剪辑、字幕与审片",exact=True).click()
          panel=page.locator("details.ks-cut")
          def btn(name):return panel.get_by_role('button',name=name,exact=True)
          def lab(name):return panel.get_by_label(name,exact=True)
          def att(file): lab('时间线源片').set_input_files(str(file));expect(panel.get_by_text("原件已匹配",exact=False)).to_be_visible()
          def msg(s):expect(panel.get_by_role("status")).to_contain_text(s,timeout=18000)
          def cue(a,z,text):lab('字幕起点（秒）').fill(str(a));lab('字幕终点（秒）').fill(str(z));lab('字幕文本').fill(text);btn('添加时间字幕').click()
          att(green);lab('源片入点（秒）').fill('1');btn('保存剪辑范围').click();msg('剪辑范围已保存')
          lab('源片入点（秒）').fill('2.7');btn('保存剪辑范围').click();msg('出点超过');lab('源片入点（秒）').fill('1')
          cue(0,.5,'开场一');msg('字幕已写入');cue(.3,.6,'不可重叠');msg('重叠');cue(.5,1,'开场二');msg('字幕已写入')
          btn('编辑字幕 1').click();lab('字幕文本').fill('绿色开场');btn('保存字幕修改').click();msg('字幕已写入')
          lab('标记位置（秒）').fill('.25');lab('审片意见').fill('校对绿色镜头');btn('记录审片意见').click();panel.get_by_label('校对绿色镜头',exact=False).check()
          panel.locator('.ks-cut-tracks button').nth(1).click();att(blue);btn('镜头前移').click();expect(panel.locator('.ks-cut-tracks button').first).to_contain_text('第二镜')
          cue(0,.6,'蓝色头镜');msg('字幕已写入')
          page.reload();page.get_by_text("专业时间线 · 源片剪辑、字幕与审片",exact=True).click()
          expect(panel.get_by_text("待重新选择原件",exact=False)).to_be_visible()
          btn('导出源片剪辑 WebM（静音）').click();msg('重新选择');att(blue);panel.locator('.ks-cut-tracks button').nth(1).click();att(green)
          expect(panel.get_by_text('校对绿色镜头',exact=False)).to_contain_text('已处理')
          for kind,out in [('导出定时字幕 VTT','cut.vtt'),('导出剪辑与审片清单','cut.json'),('导出源片剪辑 WebM（静音）','cut.webm')]:
            with page.expect_download(timeout=25000) as dl:btn(kind).click()
            dl.value.save_as(str(base/out))
          vtt=(base/'cut.vtt').read_text(encoding='utf-8')
          assert '00:00:01.000 --> 00:00:01.500\n绿色开场' in vtt and '00:00:00.000 --> 00:00:00.600\n蓝色头镜' in vtt,vtt
          manifest=json.loads((base/'cut.json').read_text(encoding='utf-8'));assert manifest['shots'][1]['source']['inMs']==1000 and manifest['shots'][1]['notes'][0]['done'] and not manifest['shots'][0]['issues']
          media=base/'cut.webm';probe=json.loads(run("ffprobe","-v","error","-show_streams","-show_format","-of","json",str(media)))
          streams=probe["streams"];assert len(streams)==1 and streams[0]['codec_type']=='video' and streams[0]['width']==640 and streams[0]['height']==360
          assert abs(float(probe["format"]["duration"])-2)<.5,probe
          rgb1=get_color(media,.25);rgb2=get_color(media,1.3);assert rgb1[2]>175 and rgb2[1]>175 and rgb2[0]<70,(rgb1,rgb2)
          assert panel.evaluate("(e) => e.scrollWidth <= e.clientWidth + 2")
          assert not unexpected and not errs,(unexpected,errs)
          print(json.dumps(dict(width=width,video=media.stat().st_size,duration=probe["format"]["duration"],first=rgb1,second=rgb2,cues=3,notes=1,externalRequests=0),ensure_ascii=False))
          page.goto(origin+'/?native');expect(page.get_by_text('专业时间线 · 源片剪辑、字幕与审片',exact=True)).to_have_count(0)
          ctx.close()
        b.close()
    finally:server.shutdown()
if __name__=='__main__':main()
