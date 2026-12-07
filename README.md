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
- **Drive card: Plummer → Spokane Valley**, following Plummer → Worley → Rockford → Mica (Dishman-Mica Rd) → Sprague → Fancher & Trent. You can edit the stops. Each stop is checked against 6 models at about the time you'd reach it. Stops are flagged for snow, freezing rain, possible black ice, fog or gusty winds. You can leave now, in 1, 2 or 4 hours, or at 7 AM, and tap **Return** for the drive back. **Edit** lets you add stops such as St. Maries or Spokane, reorder them or remove them.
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

## Notes

- There is no build step, no framework and no server. Each forecast is fetched directly from its provider by your phone.
- The free Open-Meteo API allows 10,000 calls a day for non-commercial use. One refresh uses about 10 calls.
- Each model has a different forecast length, so later days include fewer sources. For example, Météo-France covers 4 days and UKMO covers 7. The small number next to each day's ± badge shows how many sources reach that day.
- Weather data comes from Open-Meteo.com (CC BY 4.0), MET Norway and the US National Weather Service.
