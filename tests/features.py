"""Browser checks for the map upgrade. Run from project root: python3 tests/features.py
Fixtures exist only inside this test; the app itself never ships sample shops."""
import base64
import json
import math
import os
import re
import socket
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
origin = f"http://127.0.0.1:{port}"
process = subprocess.Popen(["node", "server/start.mjs"], cwd=ROOT,
                           env={**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "NODE_ENV": "test"})
TILE = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/oQAAAAASUVORK5CYII=")


def shop(n, name, kinds, offset, lng=0, base=(10.0, 77.0), phone="", hours="", vehicles=(), vehicle="",
         whatsapp="", website="", services=()):
    return {"id": f"node/{n}", "name": name, "kinds": list(kinds),
            "point": {"lat": base[0] + offset, "lng": base[1] + lng}, "phone": phone, "hours": hours,
            "address": "", "vehicle": vehicle, "vehicles": list(vehicles), "whatsapp": whatsapp,
            "website": website, "services": list(services)}


def fixtures():
    rows = [
        shop(1, "Closed Tow Co", ["emergency"], 0.001, hours="Mo-Su off", phone="+91 90000 11111"),
        shop(2, "Ravi Bike Works", ["mechanic"], 0.002, hours="24/7", phone="+91 98765 43210",
             vehicles=["bike"], vehicle="Motorcycle repair", services=["Motorcycle tyres"]),
        shop(3, "City Car Care", ["mechanic"], 0.004, phone="0452 2345678", vehicles=["car"], vehicle="Car repair"),
        shop(4, "Quick Tyres", ["tyres"], 0.006, hours="24/7"),
        shop(5, "Battery House", ["battery"], 0.007, website="https://example.com"),
        shop(6, "Spare World", ["parts"], 0.008),
        shop(7, "Highway Towing Service", ["emergency", "mechanic"], 0.02, hours="24/7", phone="+91 91234 56789"),
    ]
    rows += [shop(10 + i, f"Filler Garage {i}", ["mechanic"], 0.03 + 0.005 * i) for i in range(8)]
    return rows


def meters(a, b):
    r = 6371000
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"])
    dp, dl = p2 - p1, math.radians(b["lng"] - a["lng"])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


try:
    for _ in range(100):
        try:
            urllib.request.urlopen(origin, timeout=1).close()
            break
        except OSError:
            time.sleep(0.05)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=["--no-sandbox"])

        def setup(granted=True, geo=(10.0, 77.0), shops=None, width=1280, height=850, ctx=None):
            if ctx is None:
                ctx = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce",
                                          geolocation={"latitude": geo[0], "longitude": geo[1], "accuracy": 25})
                if granted:
                    ctx.grant_permissions(["geolocation"], origin=origin)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
            page.route("**/testtiles/**", lambda r: r.fulfill(body=TILE, content_type="image/png"))
            state = {"fail": False, "nearby": [], "geocode": [], "shops": shops if shops is not None else fixtures()}

            def lookup(route):
                k = route.request.url.split("/")[-1]
                b = route.request.post_data_json if k != "config" else {}
                if k == "config":
                    return route.fulfill(json={"tiles": origin + "/testtiles/{z}/{x}/{y}.png", "credit": "Test"})
                if k == "nearby":
                    state["nearby"].append(b)
                    if state["fail"]:
                        return route.fulfill(status=503, json={"error": "Provider unavailable"})
                    rows = [s for s in state["shops"] if meters(b["center"], s["point"]) <= b["radius"] + 850]
                    return route.fulfill(body=json.dumps(rows), content_type="application/json")  # [] must stay valid JSON
                if k == "route":
                    pts = [[b[x]["lng"], b[x]["lat"]] for x in ("from", "to")]
                    return route.fulfill(json={"distance": 870, "duration": 130,
                                               "geometry": {"type": "LineString", "coordinates": pts}})
                if k == "geocode":
                    state["geocode"].append(b)
                    return route.fulfill(json=[{"name": "Test Area, District", "lat": geo[0], "lng": geo[1]}])
                return route.fulfill(status=404, json={"error": "unused"})
            page.route("**/api/locator/*", lookup)
            return ctx, page, state, errors

        def open_map(page):
            page.goto(origin)
            page.evaluate("location.hash='/workshops'")

        names = lambda page: page.locator("#gps-results .locator-row strong").all_inner_texts()

        # 1. Opening the map needs no typing, no clicks: GPS, 10 km default, shops listed, blue dot drawn.
        ctx, page, state, errors = setup()
        open_map(page)
        expect(page.locator("#gps-count")).to_have_text("15")
        assert page.input_value("#gps-query") == ""
        assert state["nearby"][0]["radius"] == 10000 and page.input_value("#gps-radius") == "10000"
        expect(page.locator("#gps-signal")).to_contain_text("accuracy")
        assert page.locator("path[fill='#1779eb']").count() == 1  # blue location dot
        assert page.locator("path[stroke='#2576dc']").count() == 1  # accuracy circle
        assert page.locator(".locator-cluster, .locator-pin").count() > 0
        print("PASS opens, asks for GPS and lists every discoverable shop with no typing (10 km default)")

        # 2. Smart filters.
        def toggle(name):
            page.locator(f"#gps-filters button[data-toggle={name}]").click()
        toggle("bike")
        got = names(page)
        assert "Ravi Bike Works" in got and "City Car Care" not in got, got
        toggle("car")  # switches vehicle type
        got = names(page)
        assert "City Car Care" in got and "Ravi Bike Works" not in got, got
        toggle("car")
        toggle("open")
        assert sorted(names(page)) == ["Highway Towing Service", "Quick Tyres", "Ravi Bike Works"], names(page)
        expect(page.locator("#gps-status")).to_contain_text("list no hours")
        toggle("open")
        toggle("nearest")
        expect(page.locator("#gps-count")).to_have_text("10")
        toggle("nearest")
        page.locator("#gps-filters button[data-kind=emergency]").click()
        assert sorted(names(page)) == ["Closed Tow Co", "Highway Towing Service"], names(page)
        page.locator("#gps-filters button[data-kind=parts]").click()
        assert names(page) == ["Spare World"]
        page.locator("#gps-filters button[data-kind=all]").click()
        expect(page.locator("#gps-count")).to_have_text("15")
        print("PASS Open now, Nearest, Car, Bike, Spare parts and Emergency filters")

        # 3. Help, name and area search from the one box.
        def search(text):
            page.fill("#gps-query", text)
            page.keyboard.press("Enter")
        search("My bike won't start")
        got = names(page)
        assert "Ravi Bike Works" in got and "Battery House" in got and "City Car Care" not in got, got
        expect(page.locator("#gps-status")).to_contain_text("for bikes")
        assert state["geocode"] == []  # a problem is not an area
        page.locator("#gps-clear").click()
        expect(page.locator("#gps-count")).to_have_text("15")
        search("Flat tyre")
        assert names(page)[0] == "Quick Tyres", names(page)  # most relevant kind first
        assert set(names(page)) == {"Quick Tyres", "Closed Tow Co", "Highway Towing Service"}, names(page)
        search("Car breakdown")
        expect(page.locator("#gps-sos-info")).to_contain_text("Tap SOS")
        assert "City Car Care" in names(page) and "Ravi Bike Works" not in names(page)
        search("Need a mechanic")
        assert "Ravi Bike Works" in names(page) and "Battery House" not in names(page)
        search("Battery replacement")
        assert names(page)[0] == "Battery House", names(page)  # battery shop outranks nearer mechanics
        search("spare parts")
        assert names(page) == ["Spare World"]
        search("Ravi")  # a shop name among loaded shops
        assert names(page) == ["Ravi Bike Works"]
        expect(page.get_by_role("button", name=re.compile("Search the area"))).to_be_visible()
        assert state["geocode"] == []
        search("Madurai")  # not a shop or a problem: area lookup
        expect(page.locator("#gps-places button").first).to_contain_text("Test Area")
        assert len(state["geocode"]) == 1
        page.locator("#gps-clear").click() if page.locator("#gps-clear").is_visible() else None
        print("PASS searches by problem, vehicle, service, shop name and area; no search needed to see shops")

        # 4. Shop details and quick actions.
        search("flat tyre")
        page.locator("#gps-clear").click()
        page.get_by_role("button", name=re.compile("Ravi Bike Works")).click()
        detail = page.locator("#gps-detail")
        expect(detail).to_contain_text("Open now")
        expect(detail).to_contain_text("Motorcycle tyres")
        expect(detail.locator("a[href^='tel:']")).to_have_attribute("href", "tel:+919876543210")
        expect(detail.get_by_role("link", name="Get directions")).to_have_attribute("href", re.compile("google.com/maps/dir"))
        wa = detail.get_by_role("link", name="WhatsApp").get_attribute("href")
        assert wa.startswith("https://wa.me/919876543210?text=")
        help_href = detail.get_by_role("link", name="Request help").get_attribute("href")
        text = urllib.parse.unquote(help_href.split("text=")[1])
        assert "I need vehicle help" in text and "https://maps.google.com/?q=10.00000,77.00000" in text, text
        expect(page.locator("#gps-route-info")).to_contain_text("870 m")
        page.get_by_role("button", name=re.compile("Battery House")).click()
        expect(detail.get_by_role("link", name="Website")).to_have_attribute("href", "https://example.com")
        expect(detail).to_contain_text("Opening hours not listed")
        assert detail.get_by_role("link", name="WhatsApp").count() == 0
        page.get_by_role("button", name=re.compile("City Car Care")).click()
        assert detail.get_by_role("link", name="WhatsApp").count() == 0  # landline: never guessed
        expect(detail.get_by_role("button", name="Request help")).to_be_visible()
        print("PASS details: hours status, services, website, Call, Directions, route time, WhatsApp, Request help")

        # 5. Emergency SOS picks the nearest relevant shop that is not known to be closed.
        page.locator("#gps-sos").click()
        expect(page.locator("#gps-detail h3")).to_have_text("Ravi Bike Works")  # nearest open mechanic; Closed Tow Co skipped
        expect(page.locator("#gps-sos-info a[href='tel:112']")).to_be_visible()
        search("car breakdown")
        page.locator("#gps-sos").click()
        expect(page.locator("#gps-detail h3")).to_have_text("City Car Care")
        page.locator("#gps-clear").click()
        print("PASS SOS: nearest mechanic or towing service, skipping closed, respecting vehicle type")

        # 6. Zoom out and drag load more automatically.
        # Back to the fitted view (SOS zoomed in on one shop; zooming out inside loaded data needs no reload).
        page.locator("#gps-recenter").click()
        expect(page.locator("#gps-count")).to_have_text("15")
        page.wait_for_timeout(700)

        def wait_new(before, seconds=6):
            deadline = time.time() + seconds
            while time.time() < deadline and len(state["nearby"]) == before:
                page.wait_for_timeout(100)
            return len(state["nearby"]) > before
        before = len(state["nearby"])
        page.locator(".leaflet-control-zoom-out").click()
        assert wait_new(before), "zooming out did not load more"
        assert state["nearby"][-1]["radius"] > 10000, state["nearby"][-2:]
        assert int(page.input_value("#gps-radius")) == state["nearby"][-1]["radius"]
        page.locator(".leaflet-control-zoom-out").click()
        page.wait_for_timeout(1800)
        assert int(page.input_value("#gps-radius")) >= 25000
        box = page.locator("#mechanic-map").bounding_box()
        before = len(state["nearby"])
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] / 2 - 260, box["y"] + box["height"] / 2 - 120, steps=8)
        page.mouse.up()
        deadline = time.time() + 6
        while time.time() < deadline and len(state["nearby"]) == before:
            page.wait_for_timeout(100)
        assert len(state["nearby"]) > before
        print("PASS businesses reload automatically when the map is zoomed out or dragged")

        # 7. Saved results keep the map useful when the live directory is down.
        state2 = state  # same context, new page: storage persists
        page2 = ctx.new_page()
        page2.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
        page2.route("**/testtiles/**", lambda r: r.fulfill(body=TILE, content_type="image/png"))

        def down(route):
            k = route.request.url.split("/")[-1]
            if k == "config":
                return route.fulfill(json={"tiles": origin + "/testtiles/{z}/{x}/{y}.png", "credit": "Test"})
            if k == "nearby":
                return route.fulfill(status=503, json={"error": "Provider unavailable"})
            return route.fulfill(status=503, json={"error": "down"})
        page2.route("**/api/locator/*", down)
        page2.goto(origin)
        page2.evaluate("location.hash='/workshops'")
        expect(page2.locator("#gps-results .locator-row").first).to_be_visible()
        expect(page2.locator("#gps-source")).to_contain_text("saved")
        page2.close()
        assert not errors, errors
        ctx.close()
        print("PASS saved results shown while the live directory is unavailable")

        # 8. GPS denied: never a blank map; manual location by tapping the map.
        ctx, page, state, errors = setup(granted=False)
        open_map(page)
        expect(page.locator("#gps-fallback")).to_be_visible()
        expect(page.locator("#gps-signal")).to_contain_text("denied")
        assert page.locator(".leaflet-tile-pane").count() == 1
        expect(page.locator("#gps-fallback-retry")).to_be_visible()
        page.locator("#gps-fallback-search").click()
        assert page.evaluate("document.activeElement.id") == "gps-query"
        box = page.locator("#mechanic-map").bounding_box()
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        expect(page.locator("#gps-fallback")).to_be_hidden()
        page.wait_for_function("document.querySelectorAll('#gps-results .locator-row').length>=0")
        assert len(state["nearby"]) >= 1
        expect(page.locator("#gps-status")).not_to_be_empty()
        assert not errors, errors
        ctx.close()
        print("PASS GPS denied: explanation, recovery actions and tap-to-set location")

        # 9. Empty area widens by itself; with nothing anywhere SOS explains and offers 112 / 1033.
        delhi = (28.6139, 77.2090)
        far = [shop(1, "Distant Garage", ["mechanic"], 0.135, base=delhi, hours="24/7")]
        ctx, page, state, errors = setup(geo=delhi, shops=far)
        open_map(page)
        expect(page.locator("#gps-results .locator-row strong")).to_have_text("Distant Garage")
        expect(page.locator("#gps-status")).to_contain_text("widened to 25 km")
        assert page.input_value("#gps-radius") == "25000"
        ctx.close()
        ctx, page, state, errors = setup(geo=delhi, shops=[])
        open_map(page)
        expect(page.locator("#gps-status")).to_contain_text("No mapped shops")
        page.locator("#gps-sos").click()
        expect(page.locator("#gps-status")).to_contain_text("No mapped mechanic or towing service within 50 km")
        expect(page.locator("#gps-sos-info a[href='tel:1033']")).to_be_visible()
        assert page.input_value("#gps-radius") == "50000"
        assert page.locator("#gps-external").is_visible()  # Google Maps recovery link
        assert not errors, errors
        ctx.close()
        print("PASS empty areas widen to 25 km, and SOS with no help nearby gives a clear recovery path")

        # 10. Mobile layout stays usable.
        ctx, page, state, errors = setup(width=390, height=780)
        open_map(page)
        expect(page.locator("#gps-count")).to_have_text("15")
        expect(page.locator("#gps-sos")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1")
        assert not errors, errors
        ctx.close()
        print("PASS mobile viewport: SOS visible, no horizontal overflow")
        browser.close()
finally:
    process.terminate()
