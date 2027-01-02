"""Actual built Web editor; synthetic quadrants with transparent corner, local only."""
import pathlib,tempfile,threading,functools,http.server,os,shutil,hashlib,json
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path('.artifacts/web').resolve()
EVIDENCE=pathlib.Path('.artifacts/web-image-workshop-journey').resolve()
BROWSER=os.environ.get('STUDIO_BROWSER') or shutil.which('chromium') or shutil.which('google-chrome')
def main():
 assert (ROOT/'index.html').is_file()
 EVIDENCE.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='studio-image-edit-') as temp:
  tmp=pathlib.Path(temp);original=tmp/'owned-quadrants.png'
  src=Image.new('RGBA',(100,80),(0,0,0,0));d=ImageDraw.Draw(src)
  d.rectangle((0,0,49,39),fill=(230,0,0,255));d.rectangle((50,0,99,39),fill=(0,220,0,255));d.rectangle((0,40,49,79),fill=(0,0,240,255));src.save(original)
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
    b=pw.chromium.launch(executable_path=BROWSER,headless=True)
    for width in (1280,390):
     ctx=b.new_context(viewport={'width':width,'height':774},accept_downloads=True,reduced_motion='reduce');external=[]
     ctx.route('http*/**',lambda rt:rt.continue_() if rt.request.url.startswith(origin+'/') else (external.append(rt.request.url),rt.abort())[1])
     p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
     p.goto(origin+'/#/create');desk=p.get_by_role('region',name='Web 创作工作台')
     prompt=desk.get_by_label('创作提示词',exact=True);prompt.fill('原有提示词保持不变')
     desk.get_by_role('button',name='本地图像后期',exact=True).click();dlg=p.get_by_role('dialog',name='本地图像后期工坊')
     def btn(name):return dlg.get_by_role('button',name=name,exact=True)
     def lab(name):return dlg.get_by_label(name,exact=True)
     def status(text):expect(dlg.get_by_role('status')).to_contain_text(text,timeout=12000)
     def rights():dlg.get_by_label('我有权处理所选原图，并仅在本机保存或引用',exact=False).check()
     def download(button,path):
      with p.expect_download(timeout=20000) as dl:btn(button).click()
      dl.value.save_as(str(path))
     def canvas_size(w,h):expect(dlg.get_by_text(f'{w} × {h} px · 旋转',exact=False).last).to_be_visible()
     expect(lab('选择后期原图')).to_be_disabled();rights();lab('选择后期原图').set_input_files(str(original));status('原图已载入');canvas_size(100,80)
     unchanged=tmp/f'{width}-original.png';download('下载未修改原图',unchanged);assert unchanged.read_bytes()==original.read_bytes()
     lab('裁剪左边 X').fill('99');lab('裁剪宽度').fill('60');btn('应用裁剪框').click();status('裁剪框必须完整位于原图内');canvas_size(100,80)
     dragbox=dlg.locator('.kc-iw-source');dlg.get_by_label('在原图上拖出裁剪框',exact=False).check();dragbox.scroll_into_view_if_needed();box=dragbox.bounding_box()
     p.mouse.move(box['x']+box['width']*.2,box['y']+box['height']*.25);p.mouse.down();p.mouse.move(box['x']+box['width']*.8,box['y']+box['height']*.75,steps=4);p.mouse.up()
     assert abs(int(lab('裁剪左边 X').input_value())-20)<=1 and abs(int(lab('裁剪高度').input_value())-40)<=1
     dlg.get_by_label('在原图上拖出裁剪框',exact=False).uncheck()
     for k,v in [('裁剪左边 X',20),('裁剪上边 Y',20),('裁剪宽度',60),('裁剪高度',40)]:lab(k).fill(str(v))
     btn('应用裁剪框').click();canvas_size(60,40)
     btn('右转 90°').click();canvas_size(40,60);btn('水平翻转').click();expect(btn('水平翻转')).to_have_attribute('aria-pressed','true')
     btn('撤销').click();expect(btn('水平翻转')).to_have_attribute('aria-pressed','false');btn('重做').click();expect(btn('水平翻转')).to_have_attribute('aria-pressed','true')
     lab('输出宽度').fill('80');expect(lab('输出高度')).to_have_value('120');btn('应用输出尺寸').click();canvas_size(80,120)
     # A numerically invalid output request must leave the actual edit untouched.
     lab('输出宽度').fill('5000');btn('应用输出尺寸').click();status('输出尺寸须为');canvas_size(80,120)
     lab('输出宽度').fill('80');btn('应用输出尺寸').click()
     dlg.get_by_role('img',name='编辑结果预览').scroll_into_view_if_needed()
     assert dlg.evaluate('(e)=>e.scrollWidth<=e.clientWidth+2'),(width,dlg.evaluate('(e)=>[e.scrollWidth,e.clientWidth]'))
     p.screenshot(path=str(EVIDENCE/f'{width}-preview.png'))
     png=tmp/f'{width}-edit.png';download('下载编辑结果',png);status('已导出')
     with Image.open(png) as im:
      assert im.format=='PNG' and im.size==(80,120);rgba=im.convert('RGBA')
      pixels=[rgba.getpixel(pt) for pt in [(20,30),(60,30),(20,90),(60,90)]]
      assert pixels==[(230,0,0,255),(0,0,240,255),(0,220,0,255),(0,0,0,0)],pixels
     lab('后期导出格式').select_option('image/webp');lab('WebP 质量').fill('100');webp=tmp/f'{width}-edit.webp';download('下载编辑结果',webp)
     with Image.open(webp) as im:
      assert im.format=='WEBP' and im.size==(80,120);px=im.convert('RGBA');assert px.getpixel((60,90))[3]==0 and px.getpixel((20,30))[0]>200
     rights();lab('选择后期原图').set_input_files({'name':'不是图像.png','mimeType':'image/png','buffer':b'not a valid local image'})
     status('图片实际格式不受支持');canvas_size(80,120)
     lab('后期导出格式').select_option('image/png');btn('另存并插入 @素材').click();status('并插入 @素材1')
     btn('关闭图像后期').click();expect(dlg).to_have_count(0)
     expect(prompt).to_have_value('原有提示词保持不变 @素材1')
     expect(desk.get_by_label('本机参考绑定')).to_contain_text('仅本机参考，未上传')
     assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
     # Re-open the actual persisted workspace from a fresh load and edit the stored derivative.
     p.reload();expect(desk.get_by_role('button',name='本地图像后期',exact=True)).to_be_visible()
     desk.get_by_role('button',name='本地图像后期',exact=True).click();choices=lab('已有本机图像作品')
     expect(choices).to_contain_text('owned-quadrants-编辑-80x120.png');choices.select_option(label='owned-quadrants-编辑-80x120.png');rights();btn('载入选中作品').click();status('原图已载入');canvas_size(80,120)
     restored=tmp/f'{width}-persisted.png';download('下载未修改原图',restored)
     assert restored.read_bytes()==png.read_bytes(),"stored work must contain exact exported derivative, not re-scaled data"
     assert not errors and not writes and not external,(errors,writes,external)
     print(json.dumps({'width':width,'pngBytes':png.stat().st_size,'webpBytes':webp.stat().st_size,'pixels':pixels,'originalSha256':hashlib.sha256(original.read_bytes()).hexdigest(),'savedExact':True,'referenceBound':True,'externalRequests':0,'networkWrites':0},ensure_ascii=False));ctx.close()
    b.close()
  finally:srv.shutdown()
if __name__=='__main__':main()
