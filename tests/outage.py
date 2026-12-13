"""Run from the project root with Python Playwright and Chromium installed."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
class QuietStatic(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass
server=ThreadingHTTPServer(("127.0.0.1",0), partial(QuietStatic,directory=ROOT.parent))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),args=["--no-sandbox"])
        for base in [(ROOT/"index.html").as_uri(),origin+"/sparefixer/"]:
            context=browser.new_context(permissions=["geolocation"],geolocation={"latitude":9.158,"longitude":77.887,"accuracy":241},viewport={"width":1180,"height":800})
            page=context.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            # No network tile, business, or geocoding provider can respond.
            def intercept(r):
                u=r.request.url
                if u.startswith(("file:",origin,"data:","blob:")):
                    return r.continue_()
                return r.abort()
            page.route("**/*",intercept)
            page.goto(base+"#/workshops",wait_until="domcontentloaded")
            expect(page.locator("#gps-signal")).to_contain_text("241 m")
            expect(page.locator("#gps-source")).to_contain_text("Saved Tamil Nadu listings",timeout=20000)
            # No click, form submission, or locate action since opening Workshops.
            expect(page.locator("#gps-count")).to_have_text("9")
            expect(page.locator("#gps-results")).to_contain_text("RICH Auto Lining Works")
            expect(page.locator("#gps-results")).to_contain_text("Amar Auto Stores")
            assert page.locator(".locator-pin, .locator-cluster").count()>0
            expect(page.locator("#gps-area")).to_be_hidden()
            page.locator("#gps-filters [data-kind=mechanic]").click()
            expect(page.locator("#gps-count")).to_have_text("2")
            expect(page.locator("#gps-results")).to_contain_text("RICH Auto Lining Works")
            page.locator("#gps-filters [data-kind=all]").click()
            expect(page.locator("#gps-street-status")).to_contain_text("Showing saved main roads",timeout=20000)
            assert page.locator(".leaflet-regionalRoads-pane canvas").count() or page.locator(".leaflet-regional-roads-pane canvas").count()
            # Public browser providers recovered: even an authoritative empty result
            # must replace the saved listings. Then repeat the outage for detail tests.
            from time import sleep
            target="https://overpass.private.coffee/**"
            page.route(target, lambda r:r.fulfill(json={"elements":[]},headers={"Access-Control-Allow-Origin":"*"}))
            sleep(3.1)
            page.locator("#gps-retry").click()
            expect(page.locator("#gps-source")).not_to_contain_text("Live directory unavailable")
            expect(page.locator("#gps-source")).to_contain_text("Overture Maps")
            expect(page.locator("#gps-count")).to_have_text("9")
            page.unroute(target)
            page.locator("#gps-radius").select_option("1000")
            expect(page.locator("#gps-source")).to_be_visible()
            page.locator("#gps-radius").select_option("10000")
            expect(page.locator("#gps-source")).to_be_visible()
            page.locator("#gps-filters [data-kind=parts]").click()
            assert int(page.locator("#gps-count").inner_text())>0
            page.locator("#gps-results .locator-row").first.click()
            expect(page.locator("#gps-detail a.primary")).to_be_visible()
            # An intentional pan initiates a new area lookup without a search button.
            page.locator("#mechanic-map").scroll_into_view_if_needed()
            b=page.locator("#mechanic-map").bounding_box()
            x,y=b["x"]+b["width"]*.5,b["y"]+b["height"]*.72
            previous=page.locator("#gps-external").get_attribute("href")
            page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+230,y+30,steps=14);page.mouse.up()
            page.wait_for_function("previous=>document.querySelector('#gps-external').getAttribute('href')!==previous",arg=previous,timeout=6000)
            expect(page.locator("#gps-area")).to_be_hidden()
            page.fill("#gps-query","Madurai")
            page.locator("#gps-search button").click()
            expect(page.locator("#gps-places")).to_contain_text("Saved Tamil Nadu areas")
            page.locator("#gps-places button").first.click()
            expect(page.locator("#gps-source")).to_contain_text("Saved Tamil Nadu listings")
            page.evaluate("location.hash='/shop'")
            expect(page.locator('[data-page="shop"]')).to_be_visible()
            assert not errors,errors
            print("PASS",base.split(":")[0],"GPS, saved roads, 9 real Kovilpatti listings on entry, automatic pan, filtering, directions, saved area search, teardown",flush=True)
            context.close()
        browser.close()
finally:
    server.shutdown()
