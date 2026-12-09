# End-to-end tests (Playwright)

Tests click through the shop in a real browser, on a desktop screen and a phone
screen (Pixel 7), and save screenshots to `e2e-results/screens/`.

| Command | What it tests |
| --- | --- |
| `npm run test:e2e` | Starts `npm run dev` with a throwaway in-memory database and tests http://localhost:8080. Safe: no real keys, no real money. |
| `E2E_BASE_URL=https://… npm run test:e2e` | A deployed site (e.g. a Vercel preview). Read-only: tests marked `localOnly()` (sign-up, pay step) are skipped. |
| `npm run test:e2e:live` | Same, against the live shop. Read-only. |

First time on a new machine: `npx playwright install chromium`. In a Claude cloud
session the browser is already there: run with
`PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`.

What is covered (`e2e/shop.spec.ts`): home page + game list, open a game, UID
game flow up to the pay step (signed out → sign-in prompt), cart (+ button,
count, /cart page), login page, 404 page, phone bottom menu; local only: wrong
password message, sign up → pay step shows the PromptPay QR (made-up PromptPay
number `0800000000`, nothing is paid or ordered). The pay tests skip themselves
during closed hours (23:00–02:00 Bangkok).

GitHub Actions (`.github/workflows/e2e.yml`) runs the local tests on every pull
request and the read-only tests on every Vercel preview deploy. Screenshots and
the HTML report are in the run's artifacts. Rules: never pay, never send a slip,
never create an order on a real site.
