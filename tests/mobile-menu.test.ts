import test from "node:test";
import assert from "node:assert/strict";
import { createElement, act } from "react";
import { Window } from "happy-dom";

test("mobile navigation closes on mouse/touch outside, Escape and links while retaining native toggle and outside actions", async () => {
  const win = new Window({ url: "https://mobile-menu-component.test/" });
  for (const name of ["document", "navigator", "Node", "Element", "HTMLElement", "Event", "MouseEvent", "PointerEvent", "KeyboardEvent"]) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (win as unknown as Record<string, unknown>)[name] });
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: win });
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
  const { createRoot } = await import("react-dom/client");
  const { MobileMenu } = await import("../src/components/mobile-menu");
  const container = document.createElement("div"); document.body.append(container);
  const outside = document.createElement("button"); outside.textContent = "頁面按鈕"; document.body.append(outside);
  let outsideClicks = 0; outside.addEventListener("click", () => outsideClicks++);
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(MobileMenu, null, createElement("summary", null, "導覽選單"), createElement("nav", null, createElement("a", { href: "#test" }, "測試連結"), createElement("span", null, "選單空白處")))));
    const menu = container.querySelector("details")!, summary = container.querySelector("summary")!, link = container.querySelector("a")!, inside = container.querySelector("span")!;
    assert.equal(menu.open, false);
    summary.click(); assert.equal(menu.open, true);
    inside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" })); assert.equal(menu.open, true);
    summary.click(); assert.equal(menu.open, false);
    for (const pointerType of ["mouse", "touch"]) {
      summary.click(); assert.equal(menu.open, true);
      outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType }));
      assert.equal(menu.open, false); outside.click();
    }
    assert.equal(outsideClicks, 2);
    summary.click(); link.focus();
    link.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    assert.equal(menu.open, false); assert.equal(document.activeElement, summary);
    summary.click(); link.click(); assert.equal(menu.open, false);
    await act(async () => root.unmount());
    menu.open = true;
    outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    assert.equal(menu.open, true); // Removed components leave no document listeners.
  } finally { await act(async () => root.unmount()); await win.happyDOM.close(); }
});
