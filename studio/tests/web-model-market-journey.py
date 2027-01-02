"""Real built Studio Web route, read-only synthetic model catalog. No user login or providers."""
import functools, http.server, json, os, pathlib, threading, datetime, urllib.parse, time, shutil
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(".artifacts/web").resolve()
EVIDENCE=pathlib.Path(".artifacts/web-model-market-journey").resolve()
BROWSER=os.environ.get("STUDIO_BROWSER") or shutil.which("chromium") or shutil.which("google-chrome")
SAME="fixture-same-video"
CLOSED={"mediaInvoke":False,"submissionAuthorized":False}
class State:
 def __init__(self):self.reads=[];self.writes=[];self.active=True;self.delay=0
def stamp():return datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00","Z")
def main():
 assert (ROOT/"index.html").is_file(),"build actual Studio Web first"
 EVIDENCE.mkdir(parents=True,exist_ok=True);state=State()
 class Server(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*args):pass
  def respond(self,code,body):
   data=json.dumps(body).encode()
   try:self.send_response(code);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
   except (BrokenPipeError,ConnectionResetError):pass
  def do_POST(self):state.writes.append(self.path);self.respond(405,{})
  def do_PUT(self):self.do_POST()
  def do_PATCH(self):self.do_POST()
  def do_DELETE(self):self.do_POST()
  def do_GET(self):
   u=urllib.parse.urlsplit(self.path)
   if not u.path.startswith("/studio/api/"):return super().do_GET()
   if not u.path.startswith("/studio/api/session/catalog/"):return self.respond(501,{"version":1,"state":"unavailable"})
   kind=u.path.rsplit("/",1)[-1];params=urllib.parse.parse_qs(u.query);g=int(params.get("groupId",["0"])[0]);m=params.get("modelId",[""])[0];seconds=int(params.get("seconds",["0"])[0]);state.reads.append((kind,g,m,seconds))
   if kind=="status":return self.respond(200,{"version":1,"state":"granted" if state.active else "signed-out","environment":"b-test",**({"expiresAt":int(time.time()*1000)+900_000} if state.active else {})})
   if not state.active:return self.respond(401,{"version":1,"state":"signed-out","environment":"b-test"})
   if kind=="groups":
    data={**CLOSED,"mediaRead":True,"mediaQuote":True,"groups":[{"groupId":i,"name":"同名合成分组" if i in (7,8) else "未选合成分组","isDefault":i==7,"protocol":"openai_responses","billingMode":"wallet"} for i in (7,8,9)]}
   elif kind=="models" and g in (7,8):
    data={**CLOSED,"groupId":g,"models":[SAME,"fixture-unverified"]+([f"fixture-extra-{i:02}" for i in range(25)] if g==7 else [])}
   elif kind=="spec" and g in (7,8) and m==SAME:
    data={**CLOSED,"groupId":g,"modelId":m,"mediaType":"video","minSeconds":2 if g==7 else 5,"maxSeconds":14 if g==7 else 15,"stepSeconds":2 if g==7 else 5,"resolution":"720p" if g==7 else "1080p","explicitResolutionRequired":True,"pricingUnit":"per_clip","quoteAvailable":False}
   elif kind=="spec":return self.respond(409,{"version":1,"state":"not-determined","environment":"b-test"})
   elif kind=="quote" and g in (7,8) and m==SAME:
    if state.delay:time.sleep(state.delay)
    data={**CLOSED,"groupId":g,"modelId":m,"seconds":seconds,"resolution":params["resolution"][0],"pricingUnit":"per_clip","amount":"0.12345678" if g==7 else "9.87654321","currency":"USD","quotedAt":stamp(),"snapshotOnly":True,"requiresConfirmation":True}
   else:return self.respond(400,{"version":1,"state":"invalid-request","environment":"b-test"})
   return self.respond(200,{"version":1,"state":"ok","environment":"b-test","kind":kind,"observedAt":stamp(),"data":data})
 srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Server,directory=str(ROOT)));threading.Thread(target=srv.serve_forever,daemon=True).start();origin="http://127.0.0.1:"+str(srv.server_port)
 try:
  with sync_playwright() as pw:
   b=pw.chromium.launch(executable_path=BROWSER,headless=True)
   for width in (1280,390):
    state.active=True;state.delay=0;start=len(state.reads)
    ctx=b.new_context(viewport={"width":width,"height":774},reduced_motion="reduce");external=[]
    ctx.route("http*/**",lambda rt:rt.continue_() if rt.request.url.startswith(origin+"/") else (external.append(rt.request.url),rt.abort())[1])
    p=ctx.new_page();errors=[];p.on("pageerror",lambda e:errors.append(str(e)));p.goto(origin+"/#/models")
    desk=p.get_by_role("region",name="Web 创作工作台")
    def btn(n):return desk.get_by_role("button",name=n,exact=True)
    def lab(n):return desk.get_by_label(n,exact=True)
    def card(g,m=SAME):return desk.locator(f'article[data-model-row-id="g{g}:{m}"]')
    comp=desk.get_by_role("region",name="模型对比")
    out=lab("本站售价快照")
    expect(btn("读取我的授权分组")).to_be_visible();assert len(state.reads)==start
    btn("读取我的授权分组").click();lab("已授权分组").select_option("7")
    expect(desk.locator(".kc-wc-model-card")).to_have_count(24)
    btn("下一页模型").click();expect(desk.locator(".kc-wc-model-card")).to_have_count(3);btn("上一页模型").click()
    lab("搜索模型").fill(SAME);expect(card(7)).to_be_visible()
    expect(card(7)).to_contain_text("模型 ID");expect(card(7)).to_contain_text(SAME);expect(card(7)).to_contain_text("待核实");expect(card(7)).to_contain_text("暂无有效样本")
    card(7).get_by_role("button",name="读取规格",exact=True).click()
    expect(card(7)).to_contain_text("2–14 秒 / 步长 2 秒");expect(card(7)).to_contain_text("720p");expect(card(7)).to_contain_text("首帧 / 尾帧");expect(card(7)).to_contain_text("未提供 / 未提供")
    assert out.count()==0
    lab("获准片长").fill("6");btn("查询此规格售价").click();expect(out).to_contain_text("0.12345678 USD / 条");expect(card(7)).to_contain_text("6 秒 · 720p")
    card(7).get_by_role("button",name="加入对比",exact=True).click();card(7).get_by_role("button",name="收藏 "+SAME+" · 同名合成分组",exact=True).click()
    lab("已授权分组").select_option("8")
    expect(card(8)).to_be_visible();expect(card(7)).to_contain_text("0.12345678 USD / 条");assert out.count()==0
    card(8).get_by_role("button",name="读取规格",exact=True).click();expect(card(8)).to_contain_text("5–15 秒 / 步长 5 秒")
    lab("获准片长").fill("10");btn("查询此规格售价").click();expect(out).to_contain_text("9.87654321 USD / 条")
    card(8).get_by_role("button",name="加入对比",exact=True).click()
    expect(comp).to_contain_text("2/3");expect(comp).to_contain_text("0.12345678 USD / 条");expect(comp).to_contain_text("9.87654321 USD / 条");expect(comp).to_contain_text("#7");expect(comp).to_contain_text("#8")
    lab("筛选厂商").select_option("8");expect(card(7)).to_have_count(0);expect(card(8)).to_be_visible();expect(comp).to_contain_text("2/3");lab("筛选厂商").select_option("")
    btn("列表模式").click();expect(desk.locator(".kc-wc-model-grid")).to_have_class("kc-wc-model-grid is-list");btn("卡片模式").click()
    lab("只看收藏").check();expect(card(7)).to_be_visible();expect(card(8)).to_have_count(0);lab("只看收藏").uncheck()
    lab("仅已核对规格").check();expect(card(7)).to_be_visible();expect(card(8)).to_be_visible();lab("筛选参考能力").select_option("start");expect(desk.get_by_text("没有匹配的模型",exact=True)).to_be_visible();lab("筛选参考能力").select_option("all")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+2"),(width,p.evaluate("document.documentElement.scrollWidth"))
    comp.scroll_into_view_if_needed();p.screenshot(path=str(EVIDENCE/(str(width)+"-comparison.png")))
    comp.locator("article").first.get_by_role("button",name="带入创作",exact=True).click()
    expect(lab("待核对模型")).to_have_value(SAME);expect(lab("已授权分组")).to_have_value("7");expect(lab("获准片长")).to_have_value("2");assert out.count()==0
    lab("创作提示词").fill("本机合成草稿，保持来源与规格");expect(btn("进入生成确认")).to_be_disabled()
    assert "9.87654321" not in desk.inner_text()
    lab("获准片长").fill("4");state.delay=.35;btn("查询此规格售价").click();lab("获准片长").fill("8");time.sleep(.5);assert out.count()==0;state.delay=0
    btn("模型广场").first.click();expect(comp).to_contain_text("2/3");expect(comp).to_contain_text("0.12345678 USD / 条")
    card(8).get_by_role("button",name="查看规格及报价",exact=True).click();expect(lab("已授权分组")).to_have_value("8");assert out.count()==0
    # Network-denied explicit read must discard every cached private model and quote.
    state.active=False;btn("查询此规格售价").click();expect(desk.get_by_text("此浏览器未登录本站。",exact=True)).to_be_visible()
    expect(desk.locator(".kc-wc-model-card")).to_have_count(0);expect(comp).to_have_count(0)
    assert "0.12345678" not in desk.inner_text() and "9.87654321" not in desk.inner_text() and SAME not in desk.inner_text()
    persisted=p.evaluate("JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})")
    assert SAME not in persisted and "0.12345678" not in persisted and "同名合成分组" not in persisted
    reads=state.reads[start:];assert len([r for r in reads if r[0]=="models"])==2 and not any(r[1]==9 for r in reads),reads
    assert not errors and not external and not state.writes,(errors,external,state.writes)
    print(json.dumps({"width":width,"reads":reads,"crossGroupComparison":True,"modelCount":29,"prices":["0.12345678 USD","9.87654321 USD"],"externalRequests":len(external),"writes":len(state.writes)},ensure_ascii=False));ctx.close()
   b.close()
 finally:srv.shutdown()
if __name__=="__main__":main()
