// Excursion Dalmatia: Stripe Checkout backend for Cloudflare Workers.
// Required secret: STRIPE_SECRET. Optional variables: SITE_URL.
const DEFAULT_SITE = 'https://crobotsystems.github.io/exda';

// PRICES IN EUR: [price per person, form type]. Change them here AND on the website.
const TOURS = {
  'BLUE CAVE & 5 ISLANDS TOUR': [110, 3],
  'HVAR AND BOL TOUR WITH PAKLENI ISLANDS': [120, 1],
  '3 ISLANDS HALF DAY TOUR: TROGIR, BLUE LAGOON, ČIOVO': [65, 1],
  '3 ISLANDS TOUR: SHIPWRECK, BLUE LAGOON, MASLINICA': [60, 2],
  'BUDGET FIVE ISLANDS TOUR': [110, 1],
  'STANDARD FIVE ISLANDS TOUR': [120, 1],
  'DELUXE FIVE ISLANDS TOUR': [130, 1],
};
// Departure times. Keep in sync with the website (src/helpers/departure-times.js).
const FIXED_TIMES = {
  'HVAR AND BOL TOUR WITH PAKLENI ISLANDS': ['08:30'],
  '3 ISLANDS HALF DAY TOUR: TROGIR, BLUE LAGOON, ČIOVO': ['09:30', '14:30'],
  '3 ISLANDS TOUR: SHIPWRECK, BLUE LAGOON, MASLINICA': ['09:30'],
};
// Every other tour is a five islands tour: 07:30 from 16.06. to 31.08., 08:00 in the rest of April to October.
const departureTimes = (tour, date) => {
  if (FIXED_TIMES[tour]) return FIXED_TIMES[tour];
  const day = date.slice(5);
  if (day >= '06-16' && day <= '08-31') return ['07:30'];
  if (day >= '04-01' && day <= '10-31') return ['08:00'];
  return [];
};
const BOATS = { 'Budget option': 0, 'Standard option': 10, 'Deluxe option': 20 };

class BadRequest extends Error {}
const need = (ok, message) => {
  if (!ok) throw new BadRequest(message);
};
const count = (value) => {
  const n = Number(value || 0);
  need(Number.isInteger(n) && n >= 0 && n <= 30, 'Invalid number of passengers.');
  return n;
};
const text = (value, max, label) => {
  need(typeof value === 'string' && value.trim() && value.trim().length <= max, `Please check: ${label}.`);
  return value.trim();
};

async function stripe(env, path, params) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: params ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET}`,
      ...(params && { 'Content-Type': 'application/x-www-form-urlencoded' }),
    },
    body: params && new URLSearchParams(params).toString(),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Stripe error');
  return data;
}

async function checkout(d, env, site) {
  need(d && Object.hasOwn(TOURS, d.tourName), 'Unknown tour.');
  let [price, type] = TOURS[d.tourName];

  const name = text(d.name, 100, 'name');
  const email = text(d.email, 200, 'email');
  need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Please check: email.');
  const phone = `${text(d.countryCode, 8, 'country code')} ${text(d.mobile, 20, 'phone number')}`;

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zagreb' }).format(new Date());
  const date = d.departureDate;
  need(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today, 'Choose a valid departure date.');
  const times = departureTimes(d.tourName, date);
  need(times.length, 'This tour runs from 1 April to 31 October.');
  const time = times.length === 1 ? times[0] : d.departureTime;
  need(times.includes(time), 'Choose a departure time.');

  let pax;
  let total;
  let boat = '';
  if (type === 2) {
    const adults = count(d.adults);
    const half = count(d.children4to12);
    need(adults >= 1, 'At least one adult is required.');
    pax = adults + half + count(d.children0to3);
    total = adults * price + (half * price) / 2;
  } else {
    pax = count(d.passengers);
    need(pax >= 1, 'Passengers are required.');
    if (type === 3) {
      need(Object.hasOwn(BOATS, d.boatOption), 'Choose a boat option.');
      boat = d.boatOption;
      price += BOATS[boat];
    }
    total = pax * price;
  }

  const info = [d.tourName, `${date} ${time}`.trim(), `${pax} pax`, boat, name, phone].filter(Boolean).join(', ');
  const session = await stripe(env, 'checkout/sessions', {
    mode: 'payment',
    customer_email: email,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(Math.round(total * 100)),
    'line_items[0][price_data][product_data][name]': d.tourName,
    'line_items[0][price_data][product_data][description]': `${date} ${time}, ${pax} passenger(s) ${boat}`.trim(),
    'payment_intent_data[description]': info,
    'payment_intent_data[metadata][booking]': info.slice(0, 500),
    success_url: `${site}/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/`,
  });
  return { url: session.url };
}

export default {
  async fetch(request, env) {
    const site = (env.SITE_URL || DEFAULT_SITE).replace(/\/+$/, '');
    const headers = {
      'Access-Control-Allow-Origin': new URL(site).origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    };
    const reply = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const { pathname } = new URL(request.url);
    try {
      if (request.method === 'POST' && pathname === '/api/checkout') {
        const body = await request.json().catch(() => null);
        return reply(await checkout(body, env, site));
      }
      const match = pathname.match(/^\/api\/checkout\/(cs_[A-Za-z0-9_]+)$/);
      if (request.method === 'GET' && match) {
        const session = await stripe(env, `checkout/sessions/${match[1]}`);
        return reply({ paid: session.payment_status === 'paid' });
      }
      return reply({ message: 'Not found' }, 404);
    } catch (error) {
      if (error instanceof BadRequest) return reply({ message: error.message }, 422);
      console.error(error.message);
      return reply({ message: 'Payment could not be started. Please try again.' }, 502);
    }
  },
};
