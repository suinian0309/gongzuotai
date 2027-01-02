"""Built Studio Web shell: actual local server, isolated browser profiles and no provider traffic.
Run after building with an explicit synthetic Studio endpoint. Requires Python Playwright
and STUDIO_BROWSER pointing to an installed Chromium/Edge.
"""
import json,os,pathlib,socket,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright,expect

ROOT=pathlib.Path(__file__).resolve().parents[2]
EVIDENCE=ROOT/'.artifacts'/'web-shell-journey'
EVIDENCE.mkdir(parents=True,exist_ok=True)
WIDTHS=(320,360,390,780,781,899,900,1024,1280)
ROUTES={
 'create':lambda p:p.get_by_label('创作提示词'),
 'dialogue':lambda p:p.get_by_text('AI 对话与技能',exact=False).first,
 'drama':lambda p:p.get_by_label('导演剧本'),
 'canvas':lambda p:p.locator('.react-flow'),
 'projects':lambda p:p.get_by_text('我的账户工程',exact=True),
 'assets':lambda p:p.get_by_text('我的私有素材',exact=True),
 'profile':lambda p:p.get_by_text('个人中心',exact=True).last,
 'tasks':lambda p:p.get_by_role('region',name='本站已有任务')
}
def shell(page):
    return page.evaluate("""()=>{const h=document.querySelector('header.kw-header'),n=h.querySelector('nav'),m=h.querySelector('.kw-mobile-toggle'),r=n.getBoundingClientRect();return {window:innerWidth,document:document.documentElement.scrollWidth,header:h.scrollWidth,headerClient:h.clientWidth,navClient:n.clientWidth,navScroll:n.scrollWidth,mainCount:document.querySelectorAll('main,[role=main]').length,mobile:!!m.getClientRects().length,clipped:[...n.querySelectorAll('a')].filter(a=>a.getBoundingClientRect().width&&a.getBoundingClientRect().right>r.right+1).map(a=>a.innerText)}}""")
def guard(browser,origin,width,hold_dialogue=False):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce')
    remote,writes,errors,held=[],[],[],[]
    def policy(rt):
        url=rt.request.url
        if not url.startswith(origin+'/'):remote.append(url);return rt.abort()
        if rt.request.method!='GET':writes.append(url);return rt.abort()
        if hold_dialogue and '/assets/WebCreativeDialogue-' in url and url.endswith('.js'):held.append(rt);return
        rt.continue_()
    ctx.route('**/*',policy)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    def finish():
        assert not remote and not writes and not errors,(remote,writes,errors)
        ctx.close()
    return page,held,finish
def home(p,origin):
    p.goto(origin+'/#/home');expect(p.get_by_text('每一个镜头',exact=False).first).to_be_visible()
def screenshot(p,name):p.screenshot(path=str(EVIDENCE/(name+'.png')))
def navigation(browser,origin,width):
    p,_,finish=guard(browser,origin,width)
    home(p,origin);m=shell(p)
    assert m['document']==width and m['header']==m['headerClient'] and m['mainCount']==1 and not m['clipped'],m
    assert m['mobile']==(width<=899),m
    if width in (320,390,781,1280):screenshot(p,f'{width}-home')
    skip=p.get_by_role('button',name='跳至内容');skip.focus();skip.press('Enter');expect(p.locator('#kw-main')).to_be_focused()
    if m['mobile']:
        toggle=p.get_by_role('button',name='展开或收起导航');links=p.locator('header nav a')
        assert toggle.get_attribute('aria-controls')=='kw-primary-nav'
        for _ in range(2):
            toggle.focus();toggle.press('Enter');expect(links.first).to_be_focused()
            expect(toggle).to_have_attribute('aria-expanded','true')
            assert links.count()>=9
            p.keyboard.press('Tab');expect(links.nth(1)).to_be_focused()
            if width in (320,781):screenshot(p,f'{width}-keyboard-menu')
            p.keyboard.press('Escape');expect(toggle).to_have_attribute('aria-expanded','false');expect(toggle).to_be_focused()
        toggle.press('Enter');expect(links.first).to_be_focused()
        for _ in range(16):
            if toggle.get_attribute('aria-expanded')=='false':break
            p.keyboard.press('Tab')
        expect(toggle).to_have_attribute('aria-expanded','false')
        toggle.focus();toggle.press('Enter');expect(links.first).to_be_focused()
        p.keyboard.press('Tab');expect(links.nth(1)).to_be_focused()
        p.keyboard.press('Enter');expect(p.get_by_label('创作提示词')).to_be_visible()
        expect(p.locator('#kw-main')).to_be_focused();expect(toggle).to_have_attribute('aria-expanded','false')
        p.go_back();expect(p.get_by_text('每一个镜头',exact=False).first).to_be_visible();expect(toggle).to_have_attribute('aria-expanded','false')
    tested=[]
    for name,marker in ROUTES.items():
        if width not in (320,390,781,1280) and name!='create':continue
        p.goto(origin+'/#/'+name);expect(marker(p)).to_be_visible(timeout=12000)
        p.wait_for_timeout(120);r=shell(p);assert r['document']==width and r['header']==r['headerClient'],(name,r)
        tested.append(name)
        if width in (390,1280) and name in ('create','dialogue','canvas'):screenshot(p,f'{width}-{name}')
        if width==390 and name=='assets':
            p.get_by_role('button',name='读取我的私有素材').click()
            expect(p.get_by_text('本站尚未登记私有素材服务',exact=False)).to_be_visible()
            screenshot(p,'390-assets-unavailable')
        if width==390 and name=='projects':
            p.get_by_role('button',name='读取我的账户工程').click()
            expect(p.get_by_text('未登记',exact=False).last).to_be_visible()
        if width==390 and name=='profile':
            expect(p.get_by_text('本入口尚未注册 Web 登录',exact=False).first).to_be_visible()
    finish();return dict(width=width,nav='disclosure' if m['mobile'] else 'horizontal',horizontalOverflow=0,homeLandmark=1,keyboard=m['mobile'],routes=tested,httpWrites=0,externalRequests=0)
def waiting(browser,origin):
    p,held,finish=guard(browser,origin,390,True)
    p.goto(origin+'/#/dialogue',wait_until='domcontentloaded')
    f=p.get_by_text('正在打开对话创作…',exact=True);expect(f).to_be_visible()
    assert f.get_attribute('role')=='status' and held
    screenshot(p,'390-wait-dialogue')
    for rt in held:rt.continue_()
    expect(p.get_by_text('AI 对话与技能',exact=False).first).to_be_visible()
    finish()
def main():
    if 'STUDIO_BROWSER' not in os.environ:raise RuntimeError('Set STUDIO_BROWSER')
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    origin=f'http://127.0.0.1:{port}'
    with open(EVIDENCE/'server.log','w',encoding='utf8') as log:
        proc=subprocess.Popen(['node','studio/web-local.cjs'],cwd=ROOT,env=dict(os.environ,STUDIO_PORT=str(port)),stdout=log,stderr=log)
        try:
            for _ in range(75):
                if proc.poll() is not None:raise RuntimeError('local preview exited')
                try:
                    if urllib.request.urlopen(origin,timeout=1).status==200:break
                except Exception:time.sleep(.12)
            else:raise RuntimeError('no local preview')
            with sync_playwright() as p:
                b=p.chromium.launch(executable_path=os.environ['STUDIO_BROWSER'],headless=True)
                try:
                    results=[]
                    for width in WIDTHS:
                        result=navigation(b,origin,width);results.append(result);print(json.dumps(result,ensure_ascii=False),flush=True)
                    waiting(b,origin)
                    (EVIDENCE/'metrics.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf8')
                    print('PASS shell: all widths fit, mobile disclosure keyboard/focus, direct core routes, unavailable accounts and announced lazy state; no provider traffic.',flush=True)
                finally:b.close()
        finally:
            if proc.poll() is None:proc.terminate();proc.wait()
if __name__=='__main__':main()
