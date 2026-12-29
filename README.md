# exda

Built Excursion Dalmatia website for GitHub Pages (base path /exda/) with Stripe Checkout through a Cloudflare Worker.

## Publish
Settings > Pages > Deploy from a branch > `gh-pages-v2-claude` > `/ (root)`.

## Turn on payments
1. dash.cloudflare.com > Workers & Pages > Create a Worker > name it `exda-checkout` > Deploy.
2. Edit code > replace everything with `worker.js` > Deploy.
3. Worker Settings > Variables and Secrets > add Secret `STRIPE_SECRET` (start with a test key, `sk_test_...`).
4. In this branch, edit `config.js`: put the Worker address (https://exda-checkout.<you>.workers.dev) between the quotes, commit.
5. Wait for Pages to redeploy, then book with card 4242 4242 4242 4242. Then swap in the live key.

Never put a Stripe secret key in this repository.

Bookings appear in Stripe under Payments (see the description and metadata of each). There is no booking database.
Prices are set in both `worker.js` and the website source; keep them equal.

Source: excursion-dalmatia-master plus source-changes.patch.
Build: PUBLIC_URL=/exda CI=false npm run build, then copy index.html to 404.html.
