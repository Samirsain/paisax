import assert from "node:assert/strict"
import test from "node:test"
import { facebookChromeLink } from "./facebook-chrome.ts"

const android = "Mozilla/5.0 (Linux; Android 14; wv) Chrome/124.0 [FB_IAB/FB4A;FBAV/460.0;]"
const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0;]"
const invite = "https://example.com/login?tab=register&invite=ABC123&click_id=a%2Bb&fbclid=123#start"

test("Android targets Chrome and falls back to the unchanged invitation URL", () => {
  assert.equal(facebookChromeLink(android, invite),
    "intent://example.com/login?tab=register&invite=ABC123&click_id=a%2Bb&fbclid=123#start" +
    "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" +
    encodeURIComponent(invite) + ";end")
})

test("iOS uses the matching Chrome scheme without changing the invite", () => {
  assert.equal(facebookChromeLink(ios, invite), invite.replace("https:", "googlechromes:"))
  assert.equal(facebookChromeLink(ios, "http://localhost:3000/"), "googlechrome://localhost:3000/")
})

test("normal browsers and other apps are unaffected even with fbclid", () => {
  for (const ua of ["Android Chrome/124.0", "iPhone Safari/17", "facebookexternalhit/1.1",
    "Android [FBAN/Orca-Android;FBAV/460;]", "iPhone Instagram [FBAV/460;]"]) {
    assert.equal(facebookChromeLink(ua, invite), null)
  }
})

test("skip admin, payment returns and non-web links", () => {
  for (const path of ["/admin", "/payment/success", "/payment/failed", "/api/payment/webhook"]) {
    assert.equal(facebookChromeLink(android, "https://example.com" + path), null)
  }
  assert.equal(facebookChromeLink(ios, "file:///local"), null)
  assert.equal(facebookChromeLink(android, invite + "#Intent;scheme=other;end"), null)
})
