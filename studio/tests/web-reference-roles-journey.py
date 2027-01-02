"""Actual Web product: explicitly owned synthetic stills, diagnostic audio and color video."""
import array,functools,hashlib,http.server,json,math,os,pathlib,shutil,subprocess,tempfile,threading,wave
from PIL import Image
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path('.artifacts/web').resolve()
EVIDENCE=pathlib.Path('.artifacts/web-reference-roles-journey').resolve()
BROWSER=os.environ.get('STUDIO_BROWSER') or shutil.which('chromium') or shutil.which('google-chrome')
def main():
 assert (ROOT/'index.html').is_file()
 EVIDENCE.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='reference-roles-') as temp:
  fixtures=pathlib.Path(temp);files={}
  for name,size,color in [('ordinary-a',(80,60),'red'),('ordinary-b',(96,64),'green'),('head',(100,56),'blue'),('tail',(120,68),'orange'),('new-head',(128,72),'purple')]:
   files[name]=fixtures/(name+'.png');Image.new('RGB',size,color).save(files[name])
  audio=fixtures/'diagnostic-tone.wav'
  with wave.open(str(audio),'wb') as w:
   w.setnchannels(1);w.setsampwidth(2);w.setframerate(48000);w.writeframes(array.array('h',(int(1800*math.sin(2*math.pi*1400*i/48000)) for i in range(48000))).tobytes())
  video=fixtures/'local-color.webm'
  subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=lime:s=160x90:r=20:d=1','-an','-c:v','libvpx',str(video)],check=True)
  writes=[]
  class Server(http.server.SimpleHTTPRequestHandler):
   def log_message(self,*args):pass
   def do_GET(self):
    if self.path.startswith('/studio/api/'):
     self.send_response(501);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(b'{"version":1,"state":"unavailable"}');return
    return super().do_GET()
   def do_POST(self):writes.append(self.path);self.send_error(405)
   def do_PUT(self):self.do_POST()
   def do_PATCH(self):self.do_POST()
   def do_DELETE(self):self.do_POST()
  srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=str(ROOT)));threading.Thread(target=srv.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(srv.server_port)
  try:
   with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=BROWSER,headless=True,args=['--autoplay-policy=no-user-gesture-required'])
    for width in (1280,390):
     ctx=b.new_context(viewport={'width':width,'height':774},reduced_motion='reduce',accept_downloads=True);external=[]
     ctx.route('http*/**',lambda rt:rt.continue_() if rt.request.url.startswith(origin+'/') else (external.append(rt.request.url),rt.abort())[1])
     p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.goto(origin+'/#/create')
     desk=p.get_by_role('region',name='Web 创作工作台');prompt=desk.get_by_label('创作提示词',exact=True);prompt.fill('我自己制作的场景与角色输入')
     desk.get_by_role('button',name='参考素材角色装配',exact=True).click()
     panel=desk.get_by_role('region',name='本机参考素材角色装配')
     def btn(n):return panel.get_by_role('button',name=n,exact=True)
     def lab(n):return panel.get_by_label(n,exact=True)
     def status(n):expect(panel.get_by_role('status')).to_contain_text(n,timeout=18000)
     def rights():panel.get_by_label('我有权将本次选中的文件作为本机参考使用',exact=False).check()
     def slot(name):return panel.locator('.kc-irs-slot').filter(has_text=name)
     def add(role,file,label):
      lab('选择输入角色').select_option(role);rights();lab('选择本机参考原件').set_input_files(str(file));status(label+'已加入本机组合')
     def preview(name,selector):
      c=slot(name);c.get_by_text('打开本机预览',exact=True).click();return c.locator(selector)
     expect(lab('选择本机参考原件')).to_be_disabled()
     add('reference-image',files['ordinary-a'],'普通参考图');add('reference-image',files['ordinary-b'],'普通参考图')
     img=preview('ordinary-a.png','img');expect(img).to_be_visible();assert img.evaluate('(e)=>e.naturalWidth===80&&e.naturalHeight===60&&e.src.startsWith("blob:")')
     add('start-frame',files['head'],'首帧图');add('end-frame',files['tail'],'尾帧图')
     lab('选择输入角色').select_option('start-frame');rights();expect(lab('选择本机参考原件')).to_be_disabled()
     slot('ordinary-b.png').get_by_label('调整素材角色').select_option('start-frame');status('首帧图最多 1');expect(slot('ordinary-b.png').get_by_label('调整素材角色')).to_have_value('reference-image')
     slot('head.png').get_by_label('替换此槽原件').set_input_files(str(files['new-head']));status('首帧图已替换');expect(slot('new-head.png')).to_contain_text('128 × 72 px')
     add('reference-audio',audio,'本机参考音频');add('reference-video',video,'本机参考视频')
     expect(panel.locator('.kc-irs-slot')).to_have_count(6)
     a=preview(audio.name,'audio');p.wait_for_function("(e)=>e.readyState>=1&&Math.abs(e.duration-1)<.08",arg=a.element_handle())
     v=preview(video.name,'video');p.wait_for_function("(e)=>e.readyState>=1&&e.videoWidth===160&&Math.abs(e.duration-1)<.1",arg=v.element_handle())
     lab('选择输入角色').select_option('reference-video');rights();lab('选择本机参考原件').set_input_files(str(files['ordinary-a']));status('不符合所选角色');expect(panel.locator('.kc-irs-slot')).to_have_count(6)
     expect(slot('new-head.png')).to_contain_text('目录未提供此角色能力')
     desk.get_by_text('视频创建前置核对',exact=True).click();expect(desk.locator('[data-check="references"]')).to_have_attribute('data-state','blocked')
     assert prompt.input_value()=='我自己制作的场景与角色输入'
     btn('保存本机参考组合').click();status('已保存本机参考组合及原件副本')
     with p.expect_download(timeout=15000) as dl:btn('下载角色清单 JSON').click()
     out=fixtures/f'manifest-{width}.json';dl.value.save_as(str(out));manifest=json.loads(out.read_text())
     assert manifest['mediaIncluded'] is False and manifest['submissionAuthorized'] is False and len(manifest['slots'])==6
     assert set(s['role'] for s in manifest['slots'])=={'reference-image','start-frame','end-frame','reference-audio','reference-video'}
     assert next(s['digest'] for s in manifest['slots'] if s['role']=='reference-audio')==hashlib.sha256(audio.read_bytes()).hexdigest()
     assert next(s['digest'] for s in manifest['slots'] if s['role']=='reference-video')==hashlib.sha256(video.read_bytes()).hexdigest()
     assert panel.evaluate('(e)=>e.scrollWidth<=e.clientWidth+2') and p.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
     panel.locator('.kc-irs-slot').nth(2).scroll_into_view_if_needed();p.screenshot(path=str(EVIDENCE/f'{width}-media-slots.png'))
     desk.get_by_role('button',name='模型广场',exact=True).first.click();desk.get_by_role('button',name='创作台',exact=True).first.click();expect(panel.locator('.kc-irs-slot')).to_have_count(6)
     # Offline review shows only role/count metadata and never media/filename.
     p.get_by_role('button',name='开启本机演示目录',exact=True).click()
     desk.get_by_role('button',name='视频创作',exact=True).click();desk.get_by_label('创作厂商').select_option('Studio 本地示例');desk.get_by_label('创作模型').select_option('demo-video-shot')
     desk.get_by_role('button',name='进入生成确认',exact=False).click();review=p.get_by_role('dialog',name='核对本次演示')
     expect(review.get_by_label('本机输入角色核对')).to_contain_text('普通参考图 2');expect(review.get_by_label('本机输入角色核对')).to_contain_text('本机参考音频 1');assert audio.name not in review.inner_text()
     review.get_by_role('button',name='返回修改',exact=False).click()
     p.reload();desk.get_by_role('button',name='参考素材角色装配',exact=True).click();expect(panel.locator('.kc-irs-slot')).to_have_count(0)
     btn('恢复已保存组合').click();status('已恢复并重新核对 6 个本机素材原件');expect(panel.locator('.kc-irs-slot')).to_have_count(6)
     expect(slot('new-head.png')).to_contain_text('128 × 72 px')
     with p.expect_download(timeout=15000) as dl:btn('下载角色清单 JSON').click()
     restored=fixtures/f'restored-{width}.json';dl.value.save_as(str(restored));assert json.loads(restored.read_text())==manifest
     rv=preview(video.name,'video');p.wait_for_function("(e)=>e.readyState>=1&&e.videoWidth===160",arg=rv.element_handle())
     slot(audio.name).get_by_role('button',name='移除此槽').click();expect(panel.locator('.kc-irs-slot')).to_have_count(5)
     btn('恢复已保存组合').click();status('已恢复并重新核对 6 个本机素材原件')
     btn('删除本机保存').click();status('已删除此浏览器保存的组合');expect(panel.locator('.kc-irs-slot')).to_have_count(6)
     btn('清空当前组合').click();expect(panel.locator('.kc-irs-slot')).to_have_count(0)
     btn('恢复已保存组合').click();status('没有已保存的本机参考组合')
     assert not errors and not writes and not external,(errors,writes,external)
     print(json.dumps({'width':width,'slots':6,'images':4,'audioDuration':1,'videoDuration':1,'shaVerified':True,'restoreExact':True,'roleLimitRejected':True,'offlineReview':True,'realCreationBlocked':True,'externalRequests':0,'networkWrites':0},ensure_ascii=False));ctx.close()
    b.close()
  finally:srv.shutdown()
if __name__=='__main__':main()
