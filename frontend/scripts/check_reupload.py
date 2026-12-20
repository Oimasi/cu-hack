from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(reduced_motion="reduce")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])
    data = Path(__file__).resolve().parents[2] / "docs/Metrazh_Start_Data"
    # Hold the first real request while measuring the loading state.
    pending = []
    page.route("**/api/solve/stream", lambda route: pending.append(route), times=1)
    page.evaluate("""() => {
      window.stages = []
      new MutationObserver(() => {
        const label = document.querySelector('main [role=status]')?.textContent
        if (label && label !== window.stages.at(-1)) window.stages.push(label)
      }).observe(document.querySelector('main'), {subtree:true, childList:true})
    }""")
    with page.expect_file_chooser() as picker:
        page.click("#upload")
    picker.value.set_files(data / "batch.json")
    upload = page.locator("#open")
    upload.wait_for()
    assert upload.bounding_box()["x"] > page.locator("#save").bounding_box()["x"]
    source = page.locator("#progress button")
    assert source.inner_text() == "batch.json"
    def check_label(loading):
        assert source.evaluate("b => b.scrollWidth <= b.clientWidth")
        assert source.evaluate("b => getComputedStyle(b).textDecorationLine") == "none"
        assert page.locator("#progress").evaluate(
            "el => getComputedStyle(el, '::before').content !== 'none'"
        ) == loading
        return source.bounding_box()

    bounds = check_label(True)
    pending[0].continue_()
    page.locator("#save:enabled").wait_for(state="attached", timeout=60000)
    assert check_label(False) == bounds
    stages = page.evaluate("window.stages")
    print("Stages:", len(stages))
    assert len(stages) >= 2
    for attempt in range(3):
        with page.expect_file_chooser() as picker:
            if attempt == 2:
                upload.press('Enter')
            elif attempt:
                source.press("Enter")
            else:
                source.click()
        with page.expect_request("**/api/solve/stream"):
            picker.value.set_files(data / "demo.json")
        assert source.inner_text() == "demo.json"
    plans = page.locator("nav button").count()
    page.set_viewport_size({"width":390,"height":844})
    def transfer(event, name, content):
        page.evaluate("""([event,name,content])=>{
          const dt=new DataTransfer()
          dt.items.add(new File([content],name,{type:'application/json'}))
          const el=document.querySelector('main')
          const opts={bubbles:true,cancelable:true,dataTransfer:dt,clipboardData:dt}
          if(event==='drop')el.dispatchEvent(new DragEvent('dragover',opts))
          el.dispatchEvent(event==='drop'?new DragEvent(event,opts):new ClipboardEvent(event,opts))
        }""",[event,name,content])
        assert not page.locator("body.importing-plan").count()
    transfer("drop","bad.json","{")
    page.locator("#notice").filter(has_text="JSON").wait_for(state="attached")
    assert page.locator("nav button").count() == plans
    for event in ("drop","paste"):
        with page.expect_request("**/api/solve/stream"):
            transfer(event,event+".json",(data/"demo.json").read_text("utf-8-sig"))
        plans += 1
        expect(page.locator("nav button")).to_have_count(plans)
    page.locator("#save:enabled").wait_for(state="attached",timeout=60000)
    assert not errors, errors
    page.set_viewport_size({"width":1460,"height":920})
    page.click("#save")
    page.locator("#export-menu[open]").wait_for()
    print("OK")
    browser.close()
