"""Reproducible browser checks. Run from project root. Fixtures exist only inside this test."""
import json
import os
import re
import socket
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
origin = f"http://127.0.0.1:{port}"
process = subprocess.Popen(["node", "server/start.mjs"], cwd=ROOT,
                           env={**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "NODE_ENV":"test"})
def shop(n, name, kind, offset):
    return {"id": f"node/{n}", "name": name, "kinds": [kind],
            "point": {"lat": 10 + offset, "lng": 77}, "phone": "+91 90000 00000" if n==1 else "",
            "hours": "Mo-Fr 09:00-17:00" if n==1 else "", "address":"", "vehicle":""}
samples=[shop(1,"Test Garage","mechanic",0.001),shop(2,"Test Parts","parts",0.00102),
         shop(3,"Test Tyres","tyres",0.005),shop(4,"Outside radius","parts",0.50)]
try:
    for _ in range(100):
        try:
            with urllib.request.urlopen(origin,timeout=1) as r:
                assert r.headers["Permissions-Policy"] == "geolocation=(self)"
                break
        except OSError:
            time.sleep(0.05)
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                                  args=["--no-sandbox"])
        def setup(width, height, granted):
            ctx=browser.new_context(viewport={"width":width,"height":height}, reduced_motion="reduce",
                                    geolocation={"latitude":10,"longitude":77,"accuracy":20})
            if granted: ctx.grant_permissions(["geolocation"],origin=origin)
            page=ctx.new_page()
            page.add_init_script("""window.watchCalls=0;window.clearCalls=0;
              const geo=navigator.geolocation;
              const native=geo.watchPosition.bind(geo), stop=geo.clearWatch.bind(geo);
              geo.watchPosition=(...args)=>{window.watchCalls++;return native(...args)};
              geo.clearWatch=id=>{window.clearCalls++;stop(id)};""")
            errors=[]
            page.on("pageerror",lambda error:errors.append(str(error)))
            def network(route):
                u=route.request.url
                if not u.startswith(origin):
                    return route.abort()
                return route.continue_()
            page.route("**/*",network)
            state={"fail":False,"route_fail":False,"nearby":[],"routes":[],"geocode":[]}
            def lookup(route):
                k=route.request.url.split("/")[-1]
                b=route.request.post_data_json if k!="config" else {}
                if k=="config": return route.fulfill(json={"tiles":origin+"/testtiles/{z}/{x}/{y}.png","credit":"Test map","placesEnabled":True})
                if k=="nearby":
                    state["nearby"].append(b)
                    if state["fail"]: return route.fulfill(status=503,json={"error":"Provider unavailable"})
                    return route.fulfill(json=samples)
                if k=="route":
                    state["routes"].append(b)
                    if state["route_fail"]: return route.fulfill(status=502,json={"error":"Routing offline"})
                    points=[[b[key]["lng"],b[key]["lat"]] for key in ["from","to"]]
                    return route.fulfill(json={"distance":870,"duration":130,"geometry":{"type":"LineString","coordinates":points}})
                if k=="places":
                    return route.fulfill(json=[{"id":"abc","name":"Test verified place","kind":"Auto parts store",
                        "point":{"lat":10,"lng":77},"address":"","phone":"","rating":4.2,"count":8,
                        "url":"https://maps.google.com/","hours":[],"credits":[]}])
                if k=="geocode":
                    state["geocode"].append(b)
                    return route.fulfill(json=[{"name":"Test Area, District","lat":10,"lng":77}])
            page.route("**/api/locator/*",lookup)
            # Transparent tile to exercise Leaflet without using a public tile service in automated tests.
            import base64
            tile=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/oQAAAAASUVORK5CYII=")
            page.route("**/testtiles/**",lambda route:route.fulfill(body=tile,content_type="image/png"))
            return ctx,page,state,errors

        ctx,page,state,errors=setup(1280,850,True)
        page.goto(origin)
        assert page.evaluate("window.watchCalls")==0
        page.evaluate("location.hash='/workshops'")
        expect(page.locator("#gps-count")).to_have_text("3")
        expect(page.locator("#gps-results .locator-row").first).to_contain_text("Test Garage")
        assert state["nearby"][0]["radius"]==10000 and page.evaluate("window.watchCalls")==1
        assert page.locator(".locator-cluster").count()>0
        page.locator("#gps-filters button[data-kind=parts]").click()
        expect(page.locator("#gps-count")).to_have_text("1")
        page.locator(".locator-pin").first.click()
        expect(page.locator("#gps-detail h3")).to_have_text("Test Parts")
        expect(page.locator("#gps-route-info")).to_contain_text("870 m")
        assert page.locator("#gps-detail a[href^='tel:']").count()==0
        page.locator("#gps-filters button[data-kind=all]").click()
        page.get_by_role("button",name="Test Garage",exact=False).last.click()
        expect(page.locator("#gps-detail a[href^='tel:']")).to_have_attribute("href","tel:+919000000000")
        expect(page.locator("#gps-detail")).to_contain_text("Mo-Fr")
        expect(page.locator("#gps-detail a.primary")).to_have_attribute("href", re.compile(r"https://www.google.com/maps/dir/"))
        state["route_fail"]=True
        page.locator("#gps-results .locator-row").nth(1).click()
        expect(page.locator("#gps-route-info")).to_contain_text("Routing offline")
        expect(page.locator("#gps-detail a.primary")).to_be_visible()
        state["route_fail"]=False
        page.get_by_role("button",name="Retry route").click()
        expect(page.locator("#gps-route-info")).to_contain_text("870 m")
        page.locator("#gps-places-open").click()
        expect(page.locator("#gps-google-list")).to_contain_text("4.2 / 5")
        page.locator("#gps-google-close").click()
        expect(page.locator("#gps-google-list")).to_be_empty()
        ctx.set_geolocation({"latitude":10.009,"longitude":77.01,"accuracy":18})
        expect(page.locator("#gps-signal")).to_contain_text("18 m")
        page.wait_for_function("document.querySelector('#gps-detail .detail-distance').textContent.includes('km') || document.querySelector('#gps-detail').hidden")
        # Move-triggered refresh is throttled to protect providers.
        page.wait_for_timeout(18500)
        assert len(state["nearby"])>=2
        state["fail"]=True
        page.select_option("#gps-radius","5000")
        expect(page.locator("#gps-retry")).to_be_visible()
        expect(page.locator("#gps-status")).to_contain_text("Provider unavailable")
        state["fail"]=False
        page.locator("#gps-retry").click()
        expect(page.locator("#gps-count")).to_have_text("3")
        page.locator("#gps-full").click()
        expect(page.locator("#gps-finder")).to_have_class(re.compile("expanded"))
        page.keyboard.press("Escape")
        before=page.locator("#gps-theme").get_attribute("aria-pressed")
        page.locator("#gps-theme").click()
        expect(page.locator("#gps-theme")).to_have_attribute("aria-pressed","false" if before=="true" else "true")
        page.locator("#gps-stop").click()
        assert page.evaluate("window.clearCalls")>=1
        expect(page.locator("#gps-results li")).to_have_count(0)
        page.locator("#gps-recenter").click()
        expect(page.locator("#gps-count")).to_have_text("3")
        page.evaluate("location.hash='/shop'")
        expect(page.locator('[data-page="shop"]')).to_be_visible()
        assert page.evaluate("window.clearCalls")>=2
        assert not errors,errors
        ctx.close()
        print("PASS desktop GPS, clustering, filters, marker selection, navigation, movement, retry, stop and cleanup",flush=True)

        ctx,page,state,errors=setup(375,780,False)
        ctx.new_cdp_session(page).send("Browser.setPermission",{"origin":origin,"permission":{"name":"geolocation"},"setting":"denied"})
        page.goto(origin+"/#/workshops")
        expect(page.locator("#gps-signal")).to_contain_text("Location denied")
        assert not state["nearby"]
        page.fill("#gps-query","628501")
        assert not state["geocode"]
        page.locator("#gps-search button").click()
        page.locator("#gps-places button").click()
        expect(page.locator("#gps-count")).to_have_text("3")
        expect(page.locator("#gps-status")).to_contain_text("Test Area")
        page.locator("#gps-results .locator-row").first.click()
        expect(page.locator("#gps-route-info")).to_contain_text("Allow GPS")
        assert not state["routes"]
        page.locator("#gps-sheet").click()
        expect(page.locator("#gps-body")).to_be_hidden()
        page.locator("#gps-sheet").click()
        page.locator("#mechanic-map .leaflet-control-zoom-out").click()
        page.locator("#gps-area").click()
        expect(page.locator("#gps-status")).to_contain_text("map centre")
        assert page.locator("#gps-finder").evaluate("(e)=>e.getBoundingClientRect().right<=innerWidth")
        page.locator("#gps-full").click()
        assert page.locator("#gps-finder").evaluate("(e)=>Math.abs(e.getBoundingClientRect().height-innerHeight)<3")
        assert not errors,errors
        ctx.close()
        print("PASS mobile permission denial, PIN lookup, distance origin, external directions, area search, bottom sheet and full screen",flush=True)
        for code,expected in [(2,"unavailable"),(3,"timed out")]:
            ctx,page,state,errors=setup(390,800,False)
            page.add_init_script("navigator.geolocation.watchPosition=(ok,err)=>{setTimeout(()=>err({code:"+str(code)+"}),20);return 8};")
            page.goto(origin+"/#/workshops")
            expect(page.locator("#gps-signal")).to_contain_text(expected)
            assert not state["nearby"]
            ctx.close()
        print("PASS unavailable and timed-out device fixes")
        ctx,page,state,errors=setup(1024,800,True)
        page.route(origin+"/embed-test",lambda r:r.fulfill(content_type="text/html",body='<iframe src="/#/workshops" allow="geolocation \'none\'"></iframe>'))
        page.goto(origin+"/embed-test")
        frame=page.frame_locator("iframe")
        expect(frame.locator("#gps-signal")).to_contain_text("restricted by the host")
        expect(frame.locator("#gps-full-page")).to_be_visible()
        assert not state["nearby"]
        ctx.close()
        print("PASS embedded permission policy and top-level fallback")
        browser.close()
finally:
    process.terminate()
    process.wait(timeout=5)
