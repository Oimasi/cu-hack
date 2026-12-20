from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys

data = Path(__file__).resolve().parents[2] / "docs/Metrazh_Start_Data"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_context(reduced_motion="reduce").new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(sys.argv[1])
    rows = page.locator("#apartments nav button")

    def upload(button, name):
        with page.expect_file_chooser() as picker:
            page.locator(button).press("Enter")
        picker.value.set_files(dict(name=name, mimeType="application/json",
                                    buffer=(data / "demo.json").read_bytes()))
        expect(page.locator("#progress button")).to_have_text(name)

    def home():
        page.locator("header strong").press("Enter")
        page.click('#leave [value="leave"]')

    page.click("#demo")
    expect(rows).to_have_count(6)
    upload("#progress button", "first.json")
    expect(rows).to_have_count(7)
    page.reload()
    expect(rows).to_have_count(7)
    expect(page.locator("#progress button")).to_have_text("first.json")
    context = page.context
    page.close()
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(sys.argv[1])
    rows = page.locator("#apartments nav button")
    upload("#upload", "second.json")
    expect(rows).to_have_count(2)
    expect(rows.first).to_contain_text("first.json")
    expect(rows.last).to_contain_text("second.json")
    upload("#progress button", "second.json")
    expect(rows).to_have_count(2)
    page.set_viewport_size({"width": 390, "height": 844})
    page.click("#apartments summary")
    rows.first.press("Enter")
    page.reload()
    expect(rows).to_have_count(2)
    expect(page.locator("#progress button")).to_have_text("first.json")
    page.set_viewport_size({"width": 1280, "height": 900})
    home()
    page.click("#demo")
    expect(rows).to_have_count(7)
    expect(rows.last).to_contain_text("first.json")
    home()
    page.click("#personal")
    expect(rows).to_have_count(2)
    expect(page.locator("#save")).to_be_enabled(timeout=60000)
    page.set_viewport_size({"width": 390, "height": 844})
    with page.expect_file_chooser() as picker:
        page.click("#open")
    picker.value.set_files(data / "batch.json")
    expect(rows).to_have_count(8)
    expect(rows.last).to_contain_text("A06")
    page.reload()
    expect(rows).to_have_count(8)
    expect(rows.nth(2)).to_have_attribute("aria-current", "true")
    count = page.locator("#progress .file-count")
    expect(count).to_have_text("· Квартир в файле: 6")
    page.click("#apartments summary")
    rows.first.press("Enter")
    expect(count).to_have_text("· Квартир в файле: 1")
    for width in (320, 390, 641, 720, 1024, 1200, 1280, 1460):
        page.set_viewport_size({"width": width, "height": 844})
        stages = page.locator("header .stages").bounding_box()
        selector = page.locator("#apartments summary").bounding_box()
        share = page.locator("#share").bounding_box()
        assert abs(stages["y"] - selector["y"]) < 10, width
        assert stages["x"] + stages["width"] <= share["x"] < selector["x"], width
        assert selector["x"] + selector["width"] <= width, width
        page.click("header .stages [value=next]", timeout=4000)
        page.click("#cart .stages [value=close]", timeout=4000)
    assert not errors, errors
    print("OK")
    browser.close()
