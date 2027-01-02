"""Built Web private image reference and release, independent synthetic accounts and actual scoped vaults."""
import os,pathlib,subprocess
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
A='11111111-2222-4333-8444-555555555555';B='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
ANAME='A-原创私有蓝像素.png';BNAME='B-原创私有绿像素.png'
def command(proc,cmd):
    proc.stdin.write(cmd+'\n');proc.stdin.flush();assert proc.stdout.readline().strip()=='OK '+cmd
def session(browser,origin,width,identity):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce',accept_downloads=True)
    def switch(user):ctx.add_cookies([{'url':origin+'/','name':'studio-fixture','value':user}])
    switch(identity)
    external,writes,errors,requests=[],[],[],[]
    def gate(req):
        url,method=req.request.url,req.request.method
        if not url.startswith(origin+'/'):
            external.append(url);return req.abort()
        if method!='GET':
            writes.append(method+' '+url);return req.abort()
        if '/studio/api/assets' in url:requests.append(url)
        return req.continue_()
    ctx.route('**/*',gate)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(origin+'/#/canvas')
    panel=page.get_by_role('region',name='画布临时私有图片引用')
    def finish():
        assert not external and not writes and not errors,(external,writes,errors);ctx.close()
    return page,panel,requests,switch,finish
def binary(reqs):return [r for r in reqs if '/studio/api/assets/' in r]
def export_graph(page):
    with page.expect_download() as r:page.get_by_role('button',name='导出画布',exact=True).click()
    return pathlib.Path(r.value.path()).read_text()
def open_preview(page,panel):
    panel.get_by_role('button',name='读取此私有图片预览',exact=True).click()
    img=page.get_by_role('img',name='当前授权私有图片临时预览')
    expect(img).to_be_visible()
    assert img.evaluate("i=>i.naturalWidth===1&&i.naturalHeight===1&&i.getAttribute('src').startsWith('blob:')")
    return img
def rebind(panel,asset):
    panel.get_by_label('画布私有图片选择').select_option(asset)
    target=panel.get_by_label('私有图片绑定的文字节点')
    target.select_option(target.locator('option').nth(1).get_attribute('value'))
    panel.get_by_role('button',name='绑定所选文字节点（仅本机）').click()
    expect(panel.get_by_text('已明确绑定临时图片引用',exact=False)).to_be_visible()
def mobile(browser,origin,proc):
    page,panel,reqs,switch,finish=session(browser,origin,390,'b1')
    expect(panel.get_by_role('button',name='读取我的私有图片')).to_be_visible();assert not reqs
    panel.get_by_role('button',name='读取我的私有图片').click()
    options=panel.get_by_label('画布私有图片选择').locator('option')
    expect(options).to_have_count(2);expect(options.last).to_contain_text(BNAME)
    assert ANAME not in panel.inner_text()
    # A known ID from another live synthetic owner remains undisclosed and inaccessible.
    result=page.evaluate("""async(id)=>{const d=await(await fetch('/studio/api/assets')).json();const r=await fetch('/studio/api/assets/'+id,{headers:{'X-Studio-Context':d.context}});return [d.assets.some(h=>h.id===id),r.status]}""",A)
    assert result==[False,404]
    baseline=len(binary(reqs))
    panel.get_by_label('画布私有图片选择').select_option(B)
    panel.get_by_role('button',name='添加私有图片文字占位').click()
    expect(page.get_by_label('节点标题')).to_have_count(1)
    expect(panel.get_by_text('已明确绑定临时图片引用',exact=False)).to_be_visible()
    assert len(binary(reqs))==baseline
    img=open_preview(page,panel);assert len(binary(reqs))==baseline+1
    # Change current authenticated subject in the same browser, then explicitly recheck.
    switch('a2');panel.get_by_role('button',name='重新核对私有图片目录').click()
    expect(panel.get_by_text('素材会话已变化',exact=False)).to_be_visible()
    expect(img).to_have_count(0);expect(panel.locator('[aria-label="当前画布临时引用"]')).to_contain_text('引用缺失')
    assert BNAME not in panel.inner_text() and len(binary(reqs))==baseline+1
    switch('b1');panel.get_by_role('button',name='重新核对私有图片目录').click()
    expect(panel.get_by_label('画布私有图片选择').locator('option').last).to_contain_text(BNAME)
    expect(panel.locator('[aria-label="当前画布临时引用"]')).to_contain_text('引用缺失')
    expect(img).to_have_count(0)
    rebind(panel,B);open_preview(page,panel)
    command(proc,'revoke-b')
    panel.get_by_role('button',name='重新核对私有图片目录').click()
    expect(panel.get_by_role('alert')).to_contain_text('没有这项素材权限')
    expect(img).to_have_count(0);expect(panel.locator('[aria-label="当前画布临时引用"]')).to_contain_text('引用缺失')
    assert BNAME not in panel.inner_text()
    # Project permission remains independently available but cannot confer asset reads.
    vault=page.get_by_role('region',name='我的账户画布工程');vault.get_by_role('button',name='读取我的账户画布').click()
    expect(vault.get_by_text('当前账户尚未保存画布工程。')).to_be_visible()
    command(proc,'grant-b');panel.get_by_role('button',name='读取我的私有图片').click()
    expect(panel.get_by_label('画布私有图片选择').locator('option').last).to_contain_text(BNAME)
    expect(panel.locator('[aria-label="当前画布临时引用"]')).to_contain_text('引用缺失')
    expect(img).to_have_count(0);assert len(binary(reqs))==baseline+2
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    finish();print('PASS 390: independent B-only directory, cross-account A ID 404, explicit actual preview, account switch/revoked grant clears old image and metadata, regrant never relinks; project grant independent')
def desktop(browser,origin,proc):
    page,panel,reqs,switch,finish=session(browser,origin,1280,'a1')
    expect(panel.get_by_role('button',name='读取我的私有图片')).to_be_visible();assert not reqs
    panel.get_by_role('button',name='读取我的私有图片').click()
    options=panel.get_by_label('画布私有图片选择').locator('option');expect(options).to_have_count(2);expect(options.last).to_contain_text(ANAME)
    assert BNAME not in panel.inner_text()
    panel.get_by_label('画布私有图片选择').select_option(A)
    panel.get_by_role('button',name='添加私有图片文字占位').click()
    expect(page.get_by_label('节点标题')).to_have_count(1)
    expect(panel.get_by_text('已明确绑定临时图片引用',exact=False)).to_be_visible();assert not binary(reqs)
    img=open_preview(page,panel);assert len(binary(reqs))==1
    raw=export_graph(page)
    for private in [A,ANAME,'blob:','data:image/']:assert private not in raw,private
    vault=page.get_by_role('region',name='我的账户画布工程');vault.get_by_role('button',name='读取我的账户画布').click()
    expect(vault.get_by_text('当前账户尚未保存画布工程。')).to_be_visible()
    vault.get_by_role('button',name='预检新账户画布').click()
    expect(vault.get_by_role('alert')).to_contain_text('临时私有图片引用')
    expect(vault.get_by_role('button',name='确认保存到当前账户画布')).to_have_count(0)
    page.get_by_role('button',name='保存本机版本').click();expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    page.reload();expect(page.get_by_label('节点标题')).to_have_count(1)
    expect(page.get_by_text('私有图片引用未绑定或已缺失',exact=False)).to_be_visible()
    expect(img).to_have_count(0);assert len(binary(reqs))==1
    panel=page.get_by_role('region',name='画布临时私有图片引用')
    panel.get_by_role('button',name='读取我的私有图片').click();rebind(panel,A);open_preview(page,panel)
    assert len(binary(reqs))==2
    command(proc,'delete-a')
    panel.get_by_role('button',name='重新核对私有图片目录').click()
    expect(panel.get_by_text('缺失引用已解除',exact=False)).to_be_visible()
    expect(panel.locator('[aria-label="当前画布临时引用"]')).to_contain_text('引用缺失')
    expect(img).to_have_count(0);expect(panel.get_by_label('画布私有图片选择').locator('option')).to_have_count(1)
    assert ANAME not in panel.inner_text() and len(binary(reqs))==2
    panel.get_by_role('button',name='重新核对私有图片目录').click()
    expect(panel.locator('[aria-label="当前画布临时引用"]')).to_contain_text('引用缺失')
    assert len(binary(reqs))==2
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    finish();print('PASS 1280: A-only private directory, link metadata only then actual image preview, local version/JSON without IDs/name/pixels; v1 upload preflight refused; reload explicit rebind; deletion stays missing with preview removed')
if __name__=='__main__':
    proc=subprocess.Popen(['node',str(ROOT/'studio/tests/web-canvas-private-browser-fixture.cjs')],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    try:
        origin=proc.stdout.readline().strip();assert origin.startswith('http://127.0.0.1:'),origin
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
            try:mobile(browser,origin,proc);desktop(browser,origin,proc);command(proc,'check-v2')
            finally:browser.close()
        print('PASS independent actual project validator/store rejects proposed canvas V2 reference, both project vaults remain empty')
    finally:proc.terminate();proc.wait(timeout=10)
