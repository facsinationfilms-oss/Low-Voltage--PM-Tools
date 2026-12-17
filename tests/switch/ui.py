import subprocess,time,sys
from playwright.sync_api import sync_playwright
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',__import__('os').environ.get('APP_DIR','.')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    for name,vp,scheme,mob in [('desk',{'width':1200,'height':850},'light',False),('phone',{'width':375,'height':740},'dark',True)]:
        c=b.new_context(viewport=vp,color_scheme=scheme,has_touch=mob,is_mobile=mob,accept_downloads=True)
        pg=c.new_page(); errs=[]; reqs=[]
        pg.on('console',lambda m: errs.append(m.text) if m.type in('error','warning') else None); pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.on('request',lambda r: reqs.append(r.url))
        pg.goto('http://localhost:8765/switch.html'); pg.screenshot(path=f'{name}0.png')
        pg.click('#sample'); pg.wait_for_selector('#tables article')
        assert pg.locator('#tables article').count()==5
        w=lambda: pg.evaluate('document.documentElement.scrollWidth-innerWidth')
        assert w()<=0,('overflow',w())
        pg.screenshot(path=f'{name}1.png',full_page=True)
        # change a match, confirm, and see it persist
        card=pg.locator('#tables article',has_text='sample customers')
        card.locator('[data-part=cols] summary').click()
        card.locator('select[aria-label="Where Gate Code goes"]').select_option('notes')
        assert card.locator('[data-part=cols]').get_attribute('open') is not None
        assert card.locator('select[aria-label="Where Notes goes"]').input_value()==''
        card.locator('select[data-kind]').select_option('contacts'); card.locator('select[data-kind]').select_option('customers')
        for s in pg.locator('#tables article').all():
            s.locator('[data-part=preview] summary').click()
        assert w()<=0,('overflow after',w())
        for s in pg.locator('[data-confirm]').all(): pass
        while pg.locator('[data-confirm]').count(): pg.locator('[data-confirm]').first.click()
        assert 'No matches need checking' in pg.inner_text('#summary')
        for s in pg.locator('#summary summary').all(): s.click()
        pg.screenshot(path=f'{name}2.png',full_page=True)
        with pg.expect_download() as d: pg.click('#report')
        rep=open(d.value.path(),encoding='utf-8-sig').read(); assert 'Cedar Plaza' in rep and 'TBD' in rep
        pg.click('#sample'); pg.wait_for_timeout(400)
        assert pg.locator('#tables article').count()==5 and 'counted once' in pg.inner_text('#aside')
        pg.set_input_files('#pick',['all.zip']); pg.wait_for_timeout(600); n=pg.locator('#tables article').count(); print(n, pg.inner_text('#aside')) if n!=9 else None; assert n==9,n
        pg.locator('[data-remove]').first.click(); assert pg.locator('#tables article').count()==8
        pg.set_input_files('#pick',files=[{'name':'<img src=x onerror=alert(1)>.csv','mimeType':'text/csv','buffer':b'Name,<b>h</b>\n<script>x</script>,y\n'}]); pg.wait_for_timeout(400)
        assert pg.locator('main img, main script').count()==0 and w()<=0
        small=pg.eval_on_selector_all('button,select,summary','els=>els.filter(e=>e.offsetParent&&e.getBoundingClientRect().height<43).map(e=>e.outerHTML.slice(0,60))')
        assert not small,small
        pg.on('dialog',lambda d:d.accept()); pg.click('#reset'); assert pg.locator('#tables article').count()==0 and pg.locator('#summary').is_hidden()
        ext=[u for u in reqs if not u.startswith(('http://localhost:8765','data:','blob:','https://fonts.'))]
        print(name,'ok; errors:',errs,'; other hosts:',ext)
        c.close()
    b.close()
finally: srv.kill()
