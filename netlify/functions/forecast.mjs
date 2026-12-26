// GET /api/forecast?q=Leeds           look up a town, city or postcode
// GET /api/forecast?lat=53.8&lon=-1.5 look up coordinates
//
// Runs on the server so the OpenWeather key never reaches the browser.

const OPENWEATHER = 'https://api.openweathermap.org';
const UK_POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})?$/i;

const COUNTRY_ALIASES = {
  uk: 'GB', 'great britain': 'GB', britain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB',
  usa: 'US', america: 'US', 'united states of america': 'US',
};

const US_STATES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT',
  delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI',
  minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC',
  'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
};
const US_STATE_CODES = new Set(Object.values(US_STATES));

const countryNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

class LookupError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function openWeather(path, params) {
  const key = process.env.OW_API_KEY || process.env.VITE_OW_API_KEY;
  if (!key) {
    console.error('No OpenWeather API key is configured');
    throw new LookupError(502, 'weather_unavailable');
  }

  let response;
  try {
    response = await fetch(`${OPENWEATHER}${path}?${new URLSearchParams({ ...params, appid: key })}`, {
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    console.error(`OpenWeather ${path} failed: ${error.name}`);
    throw new LookupError(502, 'weather_unavailable');
  }

  if (response.status === 404) return null;
  if (!response.ok) {
    console.error(`OpenWeather ${path} returned ${response.status}`);
    throw new LookupError(502, 'weather_unavailable');
  }
  return response.json();
}

function countryCode(text) {
  const name = text.toLowerCase();
  if (COUNTRY_ALIASES[name]) return COUNTRY_ALIASES[name];
  if (/^[a-z]{2}$/.test(name)) return countryNames.of(name.toUpperCase()) ? name.toUpperCase() : null;

  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (countryNames.of(code)?.toLowerCase() === name) return code;
    }
  }
  return null;
}

function stateCode(text) {
  const code = text.toUpperCase();
  return US_STATES[text.toLowerCase()] ?? (US_STATE_CODES.has(code) ? code : null);
}

function toPlace({ name, state, country, lat, lon }) {
  const isUkNation = country === 'GB' && state;
  const parts = [name, state, isUkNation ? null : countryNames.of(country) ?? country];
  return { label: [...new Set(parts.filter(Boolean))].join(', '), lat, lon };
}

async function findByPostcode(postcode, country) {
  const found = await openWeather('/geo/1.0/zip', { zip: `${postcode},${country}` });
  if (!found) return [];
  const name = found.name === found.zip ? found.zip : `${found.zip}, ${found.name}`;
  return [toPlace({ ...found, name })];
}

async function findPlaces(query) {
  // "Leeds UK" should behave like "Leeds, UK".
  const parts = query
    .replace(/^([^,]+)\s+(uk|usa)$/i, '$1, $2')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return [];

  const name = parts[0];
  const region = parts.length > 1 ? parts.at(-1) : null;
  const country = region && countryCode(region);

  const uk = name.match(UK_POSTCODE);
  if (uk && (!country || country === 'GB')) {
    return findByPostcode([uk[1], uk[2]].filter(Boolean).join(' ').toUpperCase(), 'GB');
  }
  if (/\d/.test(name) && (country || /^\d{5}$/.test(name))) {
    return findByPostcode(name, country || 'US');
  }

  // OpenWeather only understands "city,country" and "city,state,US", so try the
  // most specific reading first. "Springfield, IL" could be Israel or Illinois.
  const attempts = [];
  if (country === 'US' && parts.length > 2 && stateCode(parts.at(-2))) {
    attempts.push(`${name},${stateCode(parts.at(-2))},US`);
  }
  if (country) attempts.push(`${name},${country}`);
  if (region && stateCode(region)) attempts.push(`${name},${stateCode(region)},US`);
  attempts.push(name);

  for (const q of attempts) {
    const found = await openWeather('/geo/1.0/direct', { q, limit: 5 });
    if (!found?.length) continue;

    const wanted = parts.slice(1).map((part) => part.toLowerCase());
    const inRegion = (place) => wanted.includes(place.state?.toLowerCase());
    const ranked = [...found.filter(inRegion), ...found.filter((place) => !inRegion(place))];

    // The geocoder often lists the same town several times.
    const byLabel = new Map();
    for (const place of ranked.map(toPlace)) {
      if (!byLabel.has(place.label)) byLabel.set(place.label, place);
    }
    return [...byLabel.values()];
  }
  return [];
}

async function nameCoordinates(lat, lon) {
  try {
    const [found] = (await openWeather('/geo/1.0/reverse', { lat, lon, limit: 1 })) ?? [];
    if (found) return { ...toPlace(found), lat, lon };
  } catch {
    // The forecast is still useful without a place name.
  }
  return { label: 'your location', lat, lon };
}

async function getForecast({ lat, lon }) {
  const data = await openWeather('/data/3.0/onecall', {
    lat, lon, units: 'metric', exclude: 'current,minutely,hourly',
  });
  if (!data?.daily?.length) throw new LookupError(502, 'weather_unavailable');

  return {
    timezone: data.timezone,
    // Wind is in metres per second and temperatures are in Celsius.
    days: data.daily.map((day) => ({
      dt: day.dt,
      wind: day.wind_speed,
      temp: day.temp.day,
      feelsDay: day.feels_like.day,
      feelsEvening: day.feels_like.eve,
      rain: day.rain ?? 0,
      description: day.weather[0].description,
      icon: day.weather[0].icon,
    })),
    alerts: (data.alerts ?? []).map(({ event, sender_name, start, end }) => ({
      event, sender: sender_name, start, end,
    })),
  };
}

function readCoordinate(params, name, limit) {
  const raw = params.get(name);
  const value = Number(raw);
  if (!raw?.trim() || !Number.isFinite(value) || Math.abs(value) > limit) {
    throw new LookupError(400, 'invalid_request');
  }
  return value;
}

export default async (req) => {
  const params = new URL(req.url).searchParams;

  try {
    let place;
    let alternatives = [];
    let forecast;

    if (params.has('q')) {
      const query = params.get('q').trim();
      if (!query || query.length > 100) throw new LookupError(400, 'invalid_request');
      [place, ...alternatives] = await findPlaces(query);
      if (!place) throw new LookupError(404, 'place_not_found');
      forecast = await getForecast(place);
    } else {
      const lat = readCoordinate(params, 'lat', 90);
      const lon = readCoordinate(params, 'lon', 180);
      [place, forecast] = await Promise.all([nameCoordinates(lat, lon), getForecast({ lat, lon })]);
    }

    return Response.json({ place, alternatives, ...forecast }, {
      headers: {
        // Shared for 15 minutes, to stay well inside OpenWeather's daily allowance.
        'Netlify-CDN-Cache-Control': 'public, durable, max-age=900',
        'Netlify-Vary': 'query=q|lat|lon',
        'Cache-Control': 'public, max-age=0, must-revalidate',
      },
    });
  } catch (error) {
    if (!(error instanceof LookupError)) console.error('Unexpected forecast error', error);
    return Response.json(
      { error: error.code ?? 'weather_unavailable' },
      {
        status: error.status ?? 502,
        headers: { 'Cache-Control': 'no-store', 'Netlify-Vary': 'query=q|lat|lon' },
      },
    );
  }
};

export const config = {
  path: '/api/forecast',
  method: 'GET',
  rateLimit: { windowLimit: 40, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
