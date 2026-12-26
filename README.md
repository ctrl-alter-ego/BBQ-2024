# Should I Have a BBQ?

A simple (and hopefully fun) weather app built in React, which uses OpenWeather for place lookup and forecasts.

[shouldihaveabbq.com](https://shouldihaveabbq.com)

## Running locally

Use Node 22.13 or later. Run `netlify dev` rather than `npm run dev`, because the forecast comes from a Netlify Function (`netlify/functions/forecast.mjs`, served at `/api/forecast`).

The function needs an OpenWeather key with One Call API 3.0 access, in `OW_API_KEY`. It falls back to the older `VITE_OW_API_KEY`.
