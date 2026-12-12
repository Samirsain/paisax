# Ads2Pub affiliate tracking (PaisaX)

Ads2Pub (https://www.ads2pub.com) sends part of its publishers' traffic to PaisaX. Every
registration that came through an Ads2Pub link is reported back to Ads2Pub so the publisher who
shared that link gets paid. This mirrors the PaisaWin integration.

## 1. How a visitor arrives

Ads2Pub redirects the visitor to the landing URL set in Ads2Pub Admin > Settings
(`https://www.paisax.in/register`) with two query parameters:

```
https://www.paisax.in/register?ref=<ads2pub link code>&click_id=<ads2pub click id>
```

- `ref`: the publisher's link code, 7 to 64 characters, `[A-Za-z0-9_-]`, case-sensitive.
- `click_id`: the exact click, up to 64 characters.

PaisaX's own invite codes are 6 characters, so a `ref` of 7+ characters is always Ads2Pub and
never an invite code. Never pin an exact length for Ads2Pub codes.

## 2. Capture (`components/ads2pub-capture.tsx`, mounted in `app/layout.tsx`)

On any page, if the URL has a valid `ref`, the code and `click_id` are saved as first-party
cookies `ads20_ref` and `ads20_click` for 30 days (`Path=/`, `SameSite=Lax`, `Secure` on https).
First touch wins: an existing `ads20_ref` is never overwritten.

`app/register/page.tsx` and `app/signup/page.tsx` no longer prefill the invite-code field with an
Ads2Pub code. `?invite=` and 6-character `?ref=` invite links work as before.

## 3. Postback on signup (`app/api/auth/signup/route.ts`, `lib/ads2pub.ts`)

After a user is created, if the `ads20_ref` cookie holds a valid code, PaisaX sends this in
Next's `after()` (after the response, so it never slows or breaks signup):

```
POST https://www.ads2pub.com/api/postback
Content-Type: application/json

{ "code": "<ads20_ref>", "click_id": "<ads20_click>", "uid": "px_<users.id>", "type": "publisher", "secret": "<ADS20_POSTBACK_SECRET>" }
```

- `uid` is `px_` + the PaisaX user id. The prefix keeps PaisaX users apart from PaisaWin users;
  Ads2Pub counts each `uid` once, so retries and repeats never pay twice.
- Retries: up to 4 attempts (1s, 2s, 4s back-off), 10s timeout each, only on network errors and
  HTTP 5xx. Any other answer is final.
- Every attempt is logged to stdout as `[ads2pub] uid=… code=… attempt=… status=… body=…`.

Ads2Pub answers HTTP 200 with JSON: `{"success":true,"credited":0.05}` = paid,
`reason:"duplicate"` = already counted, `reason:"link not found"` = bad code,
`error:"Invalid secret"` = secret mismatch.

No database change was needed: nothing new is stored in PaisaX tables.

## 4. Configuration (server env on the VPS, never `NEXT_PUBLIC_`, never in git)

```
ADS20_POSTBACK_SECRET=<same value as Ads2Pub Admin > Settings > Postback API Secret Token>
ADS20_POSTBACK_URL=https://www.ads2pub.com   # optional, this is the default
```

Without `ADS20_POSTBACK_SECRET` the postback is skipped and logged as an error.

## 5. Deploy and test

1. On the VPS: `git pull`, set `ADS20_POSTBACK_SECRET` in the app's env, `npm ci`,
   `npm run build`, restart the process.
2. In Ads2Pub Admin > Settings set "Second landing page URL" to
   `https://www.paisax.in/register` and "Traffic share to second landing" to `50`.
3. Open an Ads2Pub link in a private window until it lands on PaisaX (the choice is kept per
   visitor for 7 days, so use a fresh private window each try), register a test account, then
   check the VPS log for `[ads2pub] ... status=200 body={"success":true...` and Ads2Pub
   Admin > Conversions for the `px_` uid.
