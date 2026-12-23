# Ensemble Weather

An iPhone web app that puts forecasts from many weather models side by side, so you can see both the forecast and how far the models agree.

## What it shows

- **Current conditions**: temperature, feels-like, and today's high and low, plus the range the sources give for right now.
- **Plain-language summary**, for example: "Rain likely around 3 PM — 6 of 8 sources agree."
- **National Weather Service alerts** for US locations.
- **Next 3 hours**: precipitation in 15-minute steps.
- **Next 48 hours**: the median of all sources for each hour, with a ± spread.
- **Model comparison chart**: one line per source plus the median line, with a shaded band from the lowest to the highest source. Drag along the chart to read every source's value at any hour. You can show temp, feels-like, rain chance, precipitation, wind, gusts, cloud cover or humidity, over 24 hours, 48 hours, 3 days, 7 days or 10 days. Tap a source to highlight it.
- **Source-by-source grid**: a colour-coded table of every source for every hour. It can also show each source's difference from the median.
- **10-day forecast**: the median low–high bar, the full range across sources, and a confidence badge (±°) for each day. Tap a day to see a table of every source's high, low, rain chance and precipitation, an hourly chart for that day, and the NWS forecaster's written text.
- **Detail tiles**: wind compass, humidity and dew point, pressure trend, UV index, visibility, air quality, moon phase, and a sunrise/sunset arc with the change in daylight.
- **Snow outlook** (appears when snow is forecast): each source's snowfall total for the next 24 hours, 48 hours, 5 days and 10 days, plus the median and range. It also shows the models' freezing level, the NWS snow level and the location's elevation.
- **Freezing-level and snowfall charts**: compare each model's freezing level and hourly snowfall in the comparison chart and the source-by-source grid.
- **NWS forecaster discussion** from the local office (Spokane for North Idaho and eastern Washington). The meteorologists on shift explain which models they trust and why.
- **Map**: a small radar map on the main screen. Tap it for a full-screen map you can drag and zoom (pinch, double-tap or the + and − buttons).
  - **Radar** plays the last 50 minutes of National Weather Service NEXRAD radar, US only, using tiles from the Iowa Environmental Mesonet at Iowa State University.
  - **Model forecast** shows where each model puts rain (blue) and snow (purple) over the next 48 hours. Switch between GFS/HRRR, ECMWF, ICON, GEM, NBM and UK Met to compare them, and drag the slider or press play. If you move the map far away, tap "Load forecast for this area".
  - The base map is the US Geological Survey topo map, shown dark by default with a toggle to normal colors. Your pinned places are marked on the map.
- **At a glance**: pin up to 8 places you check often. Each shows the weather for the current hour as the median of 6 models, how many models show precipitation, a flag for snow, freezing rain, possible icy roads, fog or gusty winds, and a badge for any National Weather Service alert there. Tap a place for its next 12 hours and the alert text, or **Full forecast** to open it. The list is saved only on your phone.
- **Road conditions**: links to Idaho 511, the WSDOT road map or Montana 511 appear when a pinned place is flagged for snow or ice or has a winter alert, and in the snow outlook.
- **Measured nearby** (US): the latest reading from a nearby National Weather Service station, and how far off each source was at that moment. Stations at a very different elevation are passed over when a better match exists, and aren't used to judge the models.
- **What changed**: the biggest shifts in highs, lows, snow and rain between today's model runs and the runs from about a day earlier.
- **Model scorecard** (US): how far off each model's temperature was over the past 7 days, 1 and 3 days ahead, against hourly station readings. With **Trust accurate models more** on, temperature medians lean toward the most accurate models. NWS, MET Norway and the API-key services can't be scored, so they count as average. Pinned places always use the plain median.
- **Inland Northwest quick picks**: Spokane, Spokane Valley, Plummer, St. Maries, Coeur d'Alene, Post Falls, Sandpoint, Bonners Ferry, Kellogg, Moscow, Pullman, Lewiston, Colville, Ritzville, Lookout Pass, Schweitzer and Mount Spokane.
- **Saved places**: search by "City, State, Country", ZIP code or coordinates. The app never asks for your location.
- **Units**: °F/mph/in or °C/km/h/mm.

## Sources

| Free, no key needed | Optional, free API key needed |
|---|---|
| ECMWF IFS (Europe) · NOAA GFS/HRRR (USA) · **NOAA National Blend of Models (US only)** · DWD ICON (Germany) · UK Met Office · Canada GEM/HRDPS · Météo-France · JMA (Japan) · ECMWF AIFS (AI model) · CMA (China), all through Open-Meteo | Visual Crossing · Tomorrow.io · WeatherAPI.com · OpenWeatherMap |
| National Weather Service (US only) · MET Norway / Yr | |

You can turn sources on or off and add keys in **Settings**. Keys are stored only on your phone.

## Put it on GitHub Pages (works from your iPhone)

1. Unzip `ensemble-weather.zip`. In the Files app, tap the zip and it expands into a folder.
2. In Safari, go to **github.com** and create a **new public repository**, for example `weather`. GitHub Pages on a free account needs a public repo.
3. In the repo, tap **Add file → Upload files**. Select all the files from the folder: `index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, the three `icon-*.png` files and this README. Then tap **Commit changes**.
4. Go to **Settings → Pages**. Under "Build and deployment", set Source to **Deploy from a branch**, set Branch to **main** and the folder to **/ (root)**, then tap **Save**.
5. Wait about a minute. Then open `https://YOUR-USERNAME.github.io/weather/` in Safari.
6. Tap **Share → Add to Home Screen**. The app now opens full-screen with its own icon.

To update the app later, upload changed files to the repo again. The app picks up the new version the next time it opens.

## Connections the app makes

- **Weather data, every time it opens or refreshes:** api.open-meteo.com, air-quality-api.open-meteo.com, api.weather.gov and api.met.no.
- **Past forecasts, about twice a day per place:** single-runs-api.open-meteo.com (What changed) and previous-runs-api.open-meteo.com (Model scorecard).
- **Map, only when the map is on screen:** basemap.nationalmap.gov for the USGS base map, and mesonet.agron.iastate.edu for radar tiles. The model forecast layer uses api.open-meteo.com.
- **City search, only when you type:** geocoding-api.open-meteo.com.
- **Optional API-key services, only if you add a key:** Visual Crossing, Tomorrow.io, WeatherAPI.com and OpenWeatherMap.
- There is no analytics, no tracking, no ads, and nothing is loaded from code libraries on other sites.

## Notes

- There is no build step, no framework and no server. Each forecast is fetched directly from its provider by your phone.
- **Avoiding "too many requests" errors:** the app sends at most 2 requests at a time to Open-Meteo (3 to other services), reuses answers for a few minutes, and keeps its own count so it stays under Open-Meteo's 600-calls-a-minute limit. If a server still says it is busy, the app waits and retries on its own, then tries any failed sources again about 25 seconds later. Tapping refresh twice within 2 minutes doesn't ask every source again.
- The free Open-Meteo API allows 10,000 calls a day for non-commercial use. One refresh uses about 10 calls. Each model you view on the forecast map uses about 140 calls (one per map point), and the app reuses it for an hour.
- Each model has a different forecast length, so later days include fewer sources. For example, Météo-France covers 4 days and UKMO covers 7. The small number next to each day's ± badge shows how many sources reach that day.
- Weather data comes from Open-Meteo.com (CC BY 4.0), MET Norway and the US National Weather Service.
