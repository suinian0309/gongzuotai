"""Browser acceptance for the portable offline preview, outside source checkout.
Run with an already verified bundle path and installed STUDIO_BROWSER; no provider traffic.
"""
import json,os,pathlib,subprocess,sys,tempfile
from playwright.sync_api import sync_playwright,expect
path=pathlib.Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix='studio-relocated-preview-') as elsewhere:
    wrapper='--wrapper' in sys.argv[2:]
    if wrapper:
        cmd=['pwsh','-NoProfile','-NonInteractive','-File',str(path/'start-preview.ps1'),'-Port','0'] if os.name=='nt' else ['sh',str(path/'start-preview.sh'),'0']
    else:cmd=['node',str(path/'launch.cjs'),'serve','0']
    proc=subprocess.Popen(cmd,cwd=elsewhere,stdout=subprocess.PIPE,text=True)
    try:
        line=json.loads(proc.stdout.readline());origin=line['url'];assert origin.startswith('http://127.0.0.1:') and not line['productionReady']
        with sync_playwright() as api:
            b=api.chromium.launch(executable_path=os.environ['STUDIO_BROWSER'],headless=True)
            for width in (1280,390):
                c=b.new_context(viewport={'width':width,'height':844},reduced_motion='reduce');external=[];writes=[];errors=[]
                def guard(r):
                    if not r.request.url.startswith(origin+'/'):external.append(r.request.url);return r.abort()
                    if r.request.method!='GET':writes.append(r.request.url);return r.abort()
                    r.continue_()
                c.route('**/*',guard);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
                p.goto(origin+'/#/home');expect(p.get_by_text('离线预览包 · 未连接',exact=False)).to_be_visible()
                expect(p.get_by_text('每一个镜头',exact=False).first).to_be_visible()
                p.goto(origin+'/#/create');expect(p.get_by_label('创作提示词')).to_be_visible()
                p.get_by_role('button',name='读取我的授权分组').click()
                expect(p.get_by_text('本站尚未注册 Web 目录服务',exact=False)).to_be_visible()
                p.goto(origin+'/#/profile');expect(p.get_by_text('本入口尚未注册 Web 登录',exact=False).first).to_be_visible()
                p.goto(origin+'/#/projects');p.get_by_role('button',name='读取我的账户工程').click();expect(p.get_by_text('未登记',exact=False).last).to_be_visible()
                p.goto(origin+'/#/assets');p.get_by_role('button',name='读取我的私有素材').click();expect(p.get_by_text('本站尚未登记私有素材服务',exact=False)).to_be_visible()
                assert not external and not writes and not errors,(external,writes,errors)
                print(json.dumps({'width':width,'portable':True,'wrapper':wrapper,'offlineDisclosure':True,'provider':False,'actualAccountRoutes':'closed','externalRequests':0,'httpWrites':0},ensure_ascii=False),flush=True)
                c.close()
            b.close()
    finally:
        if proc.poll() is None:
            # On Windows the wrapper owns a child Node process; stop only this
            # specifically spawned process tree, never a pre-existing service.
            if wrapper and os.name=='nt':subprocess.run(['taskkill','/PID',str(proc.pid),'/T','/F'],check=False,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=10)
            else:proc.terminate()
            proc.wait(timeout=10)
