import { useCallback, useEffect, useRef, useState } from 'react';
import bbqIcon from '/src/assets/bbq-icon.png';
import Switch from './Switch.jsx';
import { assessDay, explainDay, formatRain, formatTemp, toMph } from './bbq.js';

const LAST_PLACE = 'bbq:last-place';
const UNITS = 'bbq:units';

const MESSAGES = {
  empty: 'Enter a town, city or postcode.',
  place_not_found: "We couldn't find that place. Check the spelling, or add a country, like “Leeds, UK”.",
  weather_unavailable: "We couldn't get the forecast just now. Please try again in a minute.",
  too_many_requests: 'That’s a lot of searches. Wait a minute, then try again.',
  offline: "We couldn't connect. Check your internet connection and try again.",
  geo_denied: 'Your browser is blocking location access. Allow it in your browser’s site settings, or search for a place instead.',
  geo_failed: "We couldn't work out where you are. Search for a place instead.",
};

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked. The app works without it.
  }
};

async function fetchForecast(params, signal) {
  let response;
  try {
    response = await fetch(`/api/forecast?${new URLSearchParams(params)}`, { signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('offline');
  }
  if (response.status === 429) throw new Error('too_many_requests');
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.days) throw new Error(data?.error ?? 'weather_unavailable');
  return data;
}

const App = () => {
  const [units, setUnits] = useState(() => (read(UNITS) === 'imperial' ? 'imperial' : 'metric'));
  const [query, setQuery] = useState('');
  const [forecast, setForecast] = useState(null);
  const [dayIndex, setDayIndex] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | locating | loading
  const [error, setError] = useState(null);
  const request = useRef(null);
  const input = useRef(null);

  // Starting a lookup cancels the previous one, so a slow reply can't replace a newer one.
  const begin = useCallback((nextStatus) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus(nextStatus);
    setError(null);
    return controller;
  }, []);

  const lookUp = useCallback(async (params, { label, alternatives } = {}) => {
    const controller = begin('loading');
    try {
      const data = await fetchForecast(params, controller.signal);
      if (controller.signal.aborted) return;
      const place = label ? { ...data.place, label } : data.place;
      setForecast({ ...data, place, alternatives: alternatives ?? data.alternatives });
      setDayIndex(0);
      setQuery('');
      save(LAST_PLACE, place);
    } catch (lookupError) {
      if (controller.signal.aborted) return;
      setForecast(null);
      setError(lookupError.message);
    }
    setStatus('idle');
  }, [begin]);

  useEffect(() => {
    const last = read(LAST_PLACE);
    if (last?.label && Number.isFinite(last.lat) && Number.isFinite(last.lon)) {
      lookUp({ lat: last.lat, lon: last.lon }, { label: last.label });
    }
    return () => request.current?.abort();
  }, [lookUp]);

  const handleSearch = (event) => {
    event.preventDefault();
    if (!query.trim()) {
      setError('empty');
      input.current.focus();
      return;
    }
    lookUp({ q: query.trim() });
  };

  const handleFindMe = () => {
    if (!navigator.geolocation) {
      setError('geo_failed');
      return;
    }
    const controller = begin('locating');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (controller.signal.aborted) return;
        // Two decimal places is about 1 km: enough for weather, without sending an exact position.
        lookUp({ lat: coords.latitude.toFixed(2), lon: coords.longitude.toFixed(2) });
      },
      (geoError) => {
        if (controller.signal.aborted) return;
        setStatus('idle');
        setError(geoError.code === geoError.PERMISSION_DENIED ? 'geo_denied' : 'geo_failed');
      },
      { timeout: 10000, maximumAge: 600000 },
    );
  };

  const pickAlternative = (choice) => {
    const others = [forecast.place, ...forecast.alternatives].filter((place) => place.label !== choice.label);
    lookUp({ lat: choice.lat, lon: choice.lon }, { label: choice.label, alternatives: others });
  };

  const toggleUnits = () => {
    const next = units === 'metric' ? 'imperial' : 'metric';
    setUnits(next);
    save(UNITS, next);
  };

  const busy = status !== 'idle';
  const day = !busy && forecast ? forecast.days[dayIndex] : null;
  const verdict = day && assessDay(day);
  const mood = verdict ? (verdict.good ? 'yes' : 'no') : 'idle';

  const dayName = (index, style = 'long') => {
    if (index === 0) return 'today';
    if (index === 1 && style === 'long') return 'tomorrow';
    return new Date(forecast.days[index].dt * 1000)
      .toLocaleDateString('en-GB', { weekday: style, timeZone: forecast.timezone });
  };

  const question = day && dayIndex > 0
    ? `Should I have a BBQ ${dayIndex === 1 ? '' : 'on '}${dayName(dayIndex)}?`
    : 'Should I have a BBQ today?';

  const nextGoodDay = day ? forecast.days.findIndex((candidate) => assessDay(candidate).good) : -1;
  const alert = day && forecast.alerts.find(({ start, end }) => start < day.dt + 43200 && end > day.dt - 43200);

  return (
    <div className="page" data-mood={mood}>
      <main>
        <header>
          <h1>{question}</h1>
          <img className={`grill ${busy ? 'busy' : ''}`} src={bbqIcon} alt="" width="1024" height="1024" />
        </header>

        <form className="search" onSubmit={handleSearch} noValidate>
          <label htmlFor="location">Town, city or postcode</label>
          <div className="controls">
            <input
              ref={input}
              id="location"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={100}
              autoComplete="off"
              enterKeyHint="search"
              aria-invalid={error === 'empty' || error === 'place_not_found'}
              aria-describedby={error ? 'search-error' : undefined}
            />
            <button type="submit" className="primary">Search</button>
            <button type="button" className="secondary" onClick={handleFindMe}>Use my location</button>
          </div>
          <p id="search-error" className="error" role="alert">
            {error && (MESSAGES[error] ?? MESSAGES.weather_unavailable)}
          </p>
        </form>

        {!busy && !day && !error && (
          <p className="intro">Tell us where you are, and we’ll check the temperature, wind and rain for the week ahead.</p>
        )}

        <div aria-live="polite">
          {busy && (
            <p className="checking">{status === 'locating' ? 'Finding you…' : 'Checking the forecast…'}</p>
          )}

          {day && (
            <section className="answer">
              <div className="verdict">
                <h2>{verdict.good ? 'Yes!' : 'No…'}</h2>
                <div className="reasons">
                  <p className="place">{forecast.place.label}</p>
                  {explainDay(day, units).map((reason) => <p key={reason}>{reason}</p>)}
                  {!verdict.good && (nextGoodDay === -1 ? (
                    <p>There are no good days for a BBQ in the next week.</p>
                  ) : (
                    <button type="button" className="link" onClick={() => setDayIndex(nextGoodDay)}>
                      Best bet: {dayName(nextGoodDay)}
                    </button>
                  ))}
                </div>
              </div>

              {alert && (
                <p className="alert">
                  <strong>Weather warning: {alert.event}.</strong>{' '}
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={forecast.timezone === 'Europe/London'
                      ? 'https://www.metoffice.gov.uk/weather/warnings-and-advice/uk-warnings'
                      : `https://www.google.com/search?q=${encodeURIComponent(`${alert.sender} ${alert.event}`)}`}
                  >
                    More info (opens in a new tab)
                  </a>
                </p>
              )}
            </section>
          )}
        </div>

        {day && (
          <>
            <section className="week" aria-label="Pick a day">
              {forecast.days.map((option, index) => {
                const { good } = assessDay(option);
                return (
                  <button
                    key={option.dt}
                    type="button"
                    aria-pressed={index === dayIndex}
                    onClick={() => setDayIndex(index)}
                  >
                    <span className="day">{dayName(index, 'short')}</span>
                    <img
                      src={`https://openweathermap.org/img/wn/${option.icon}@2x.png`}
                      alt={option.description}
                      width="50"
                      height="50"
                    />
                    <span>{formatTemp(option.feelsEvening, units)}</span>
                    <strong>{good ? 'Yes' : 'No'}</strong>
                  </button>
                );
              })}
              <p>Temperatures show how it’ll feel in the evening.</p>
            </section>

            <section className="details" aria-label="Forecast details">
              <dl>
                <div><dt>Daytime</dt><dd>{formatTemp(day.temp, units)}</dd></div>
                <div><dt>Feels like, daytime</dt><dd>{formatTemp(day.feelsDay, units)}</dd></div>
                <div className={verdict.tooCold ? 'bad' : ''}>
                  <dt>Feels like, evening</dt><dd>{formatTemp(day.feelsEvening, units)}</dd>
                </div>
                <div className={verdict.tooWindy ? 'bad' : ''}><dt>Wind</dt><dd>{toMph(day.wind)} mph</dd></div>
                <div className={verdict.tooWet ? 'bad' : ''}><dt>Rain</dt><dd>{formatRain(day.rain)}</dd></div>
              </dl>
              <Switch isOn={units === 'metric'} handleToggle={toggleUnits} labelLeft="°F" labelRight="°C" />
            </section>

            {forecast.alternatives.length > 0 && (
              <section className="alternatives">
                <h3>Not the right place?</h3>
                <ul>
                  {forecast.alternatives.map((choice) => (
                    <li key={choice.label}>
                      <button type="button" className="link" onClick={() => pickAlternative(choice)}>{choice.label}</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default App;
