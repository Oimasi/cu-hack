from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1]
plan = Path(__file__).resolve().parents[2] / "docs/Metrazh_Start_Data/demo.json"
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for action in ("drop", "paste", "picker"):
        page = browser.new_page(viewport={"width": 375 if action == "paste" else 1280, "height": 850}, reduced_motion="reduce")
        page.goto(url)
        field = page.locator("#text")
        field.focus(timeout=6000)
        if action == "picker":
            with page.expect_file_chooser() as chooser:
                page.locator("#attach").press("Enter")
            chooser.value.set_files(plan)
        else:
            def send(content, count=1):
                field.evaluate("""(el,[action,content,count])=>{
                    const data = new DataTransfer()
                    for(let i=0;i<count;i++) data.items.add(new File([content], 'demo.JSON'))
                    const opts = {bubbles:true,cancelable:true}
                    el.dispatchEvent(action==='drop'
                        ? new DragEvent('drop',{...opts,dataTransfer:data})
                        : new ClipboardEvent('paste',{...opts,clipboardData:data}))
                }""", [action,content,count])
            send("{", 2)
            expect(page.locator("#issue")).to_contain_text("один JSON")
            send("{")
            expect(page.locator("#issue")).to_contain_text("прочитать JSON")
            send(plan.read_text(encoding="utf-8"))
        expect(page.locator("#save")).to_be_enabled(timeout=60000)
        logo = page.locator("header strong")
        dialog = page.locator("#leave")
        session = page.evaluate("sessionStorage.getItem('metrazh.session')")
        assert session
        logo.click()
        dialog.locator("h2").click()
        expect(dialog).to_be_visible()
        page.mouse.click(10, 100)
        expect(dialog).to_be_hidden(timeout=1500)
        expect(logo).to_be_focused()
        logo.press("Enter")
        dialog.locator('[value="stay"]').click()
        expect(dialog).to_be_hidden()
        assert page.evaluate("sessionStorage.getItem('metrazh.session')") == session
        expect(page.locator("#save")).to_be_enabled()
        print(action, page.locator("#progress").inner_text())
        page.close()
    browser.close()
