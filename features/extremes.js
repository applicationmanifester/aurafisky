// -- EXPLORE EXTREMES --
//
// This panel compares model estimates at a curated set of coordinates. These are
// tracked-location rankings, not official station observations or global records.

// Extremes panel imports rate-limit guard so cooldowns skip duplicate probes.
import {
  isOpenMeteoCoolingDown,
  guardedOpenMeteoFetch,
} from "../modules/openmeteo-guard.js";

export const SURF_EXTREME_STATIONS = [
  { name: "Nazaré, Portugal", lat: 39.60, lng: -9.07, note: "Big wave surfing capital · Underwater canyon swell amp" },
  { name: "Teahupo'o, French Polynesia", lat: -17.85, lng: -149.27, note: "Heaviest reef break in the world" },
  { name: "Banzai Pipeline, Hawaii", lat: 21.66, lng: -158.05, note: "Famous shallow reef tube swell" },
  { name: "Mavericks, California", lat: 37.49, lng: -122.50, note: "Cold water Pacific big-wave break" },
  { name: "Jaws (Peʻahi), Hawaii", lat: 20.93, lng: -156.30, note: "Deep ocean windward monster swells" },
];

export const EXTREME_STATIONS = [
  // Extreme Heat Poles (Global day/night and summer/winter balance across hemispheres)
  { name: "Marble Bar, Australia", lat: -21.17, lng: 119.75, note: "Pilbara heat pole · World record 160-day heatwave" },
  { name: "Oodnadatta, Australia", lat: -27.55, lng: 135.45, note: "Australia historic high record 50.7°C" },
  { name: "Dallol, Ethiopia", lat: 14.24, lng: 40.30, note: "Afar depression · World's hottest inhabited place year-round" },
  { name: "Death Valley, USA", lat: 36.5323, lng: -116.9325, note: "World surface air record 56.7°C" },
  { name: "Dasht-e Lut, Iran", lat: 30.7333, lng: 58.0, note: "Satellite surface temp record 70.7°C" },
  { name: "Jacobabad, Pakistan", lat: 28.2769, lng: 68.4514, note: "Extreme summer heat & humidity pole" },
  { name: "Kebili, Tunisia", lat: 33.7044, lng: 8.9694, note: "Sahara desert historic heat record" },
  { name: "Bilma, Niger", lat: 18.68, lng: 12.92, note: "Central Sahara oasis heat capital" },
  { name: "Upington, South Africa", lat: -28.45, lng: 21.25, note: "Kalahari desert heat pole" },
  { name: "Las Lomitas, Argentina", lat: -24.71, lng: -60.59, note: "Gran Chaco South American heat pole" },
  { name: "Lodwar, Kenya", lat: 3.12, lng: 35.60, note: "Turkana equatorial year-round heat" },
  { name: "Mecca, Saudi Arabia", lat: 21.42, lng: 39.83, note: "Arabian Peninsula tropical desert heat" },

  // Extreme Cold Poles
  { name: "Vostok Station, Antarctica", lat: -78.4645, lng: 106.8339, note: "Earth all-time record -89.2°C" },
  { name: "Dome C, Antarctica", lat: -75.10, lng: 123.35, note: "High Antarctic plateau continental ice cap" },
  { name: "Oymyakon, Russia", lat: 63.4608, lng: 142.7858, note: "Northern cold pole · Inhabited record -67.7°C" },
  { name: "Verkhoyansk, Russia", lat: 67.5447, lng: 133.3831, note: "Siberian extreme cold pole" },
  { name: "Summit Camp, Greenland", lat: 72.58, lng: -38.45, note: "Greenland ice sheet central summit" },
  { name: "Eureka, Canada", lat: 79.9908, lng: -85.9408, note: "High Arctic Ellesmere Island weather station" },
  { name: "Denali Summit, USA", lat: 63.0692, lng: -151.0069, note: "North American high altitude extreme cold" },

  // Extreme Wind Poles
  { name: "Mount Washington, USA", lat: 44.2705, lng: -71.30325, note: "Peak wind gust record 372 km/h" },
  { name: "Commonwealth Bay, Antarctica", lat: -67.0, lng: 142.6667, note: "Windiest sea-level coast on Earth" },
  { name: "Cape Denison, Antarctica", lat: -67.01, lng: 142.67, note: "Mawson's 'Home of the Blizzard' katabatic gales" },
  { name: "Wellington, New Zealand", lat: -41.2865, lng: 174.7762, note: "Windiest capital city on Earth (Cook Strait)" },
  { name: "Punta Arenas, Chile", lat: -53.16, lng: -70.91, note: "Patagonia Roaring Forties gale zone" },

  // Extreme Rainfall Poles
  { name: "Cherrapunji, India", lat: 25.3, lng: 91.7, note: "World record calendar year rainfall" },
  { name: "Mawsynram, India", lat: 25.30, lng: 91.58, note: "Wettest place on Earth (highest annual mean)" },
  { name: "Tutunendo, Colombia", lat: 5.75, lng: -76.53, note: "Chocó tropical pluvial rainforest" },
];

function _renderExtremesLoading() {
  if (!this.$.extremesList) return;
  const subtitle = document.getElementById("extremesSubtitle");
  if (subtitle) subtitle.textContent = "Refreshing model estimates across tracked locations…";
  this.$.extremesList.innerHTML =
    '<div class="text-center py-6 text-slate-400 text-xs">Checking model estimates across tracked locations…</div>';
}

function _renderExtremesError() {
  if (!this.$.extremesList) return;
  const subtitle = document.getElementById("extremesSubtitle");
  if (subtitle) subtitle.textContent = "Weather data is temporarily unavailable";
  this.$.extremesList.innerHTML =
    '<div class="text-center py-6 text-slate-400 text-xs">Couldn\'t reach the weather service. Try again in a moment.</div>';
}

export function _extremeCardHtml(kind, icon, title, station, valueLabel, subLabel = "") {
  return `
    <button class="extreme-card text-left rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/70 hover:border-teal-300 hover:shadow-md transition-all cursor-pointer group" data-kind="${kind}" data-lat="${station.lat}" data-lng="${station.lng}" data-name="${station.name.replace(/"/g, "&quot;")}" aria-label="Show ${title.toLowerCase()} at ${station.name}: ${valueLabel}">
      <div class="flex items-start gap-3">
        <span class="extreme-icon flex-shrink-0 group-hover:scale-110 transition-transform" aria-hidden="true">${icon}</span>
        <div class="min-w-0 flex-1">
          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${title}</div>
          <div class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${station.name}</div>
        </div>
      </div>
      <div class="extreme-value text-xl font-black text-slate-800 dark:text-slate-100">${valueLabel}</div>
      ${subLabel ? `<div class="extreme-note text-xs text-slate-500 dark:text-slate-400">${subLabel}</div>` : ""}
    </button>`;
}

async function openExtremesPanel() {
  if (!this.$.extremesPanel) return;
  this.$.extremesPanel.classList.remove("hidden");
  this.$.extremesPanel.style.display = "flex";
  this.$.extremesPanel.classList.remove("extremes-fullscreen");
  const expandButton = document.getElementById("extremesExpandBtn");
  expandButton?.setAttribute("aria-pressed", "false");
  expandButton?.setAttribute("aria-label", "Expand to full screen");
  expandButton?.setAttribute("title", "Expand to full screen");
  document.getElementById("extremesExpandIcon")?.classList.remove("hidden");
  document.getElementById("extremesCollapseIcon")?.classList.add("hidden");
  this._renderExtremesLoading();

  const latParam = EXTREME_STATIONS.map((s) => s.lat.toFixed(4)).join(",");
  const lngParam = EXTREME_STATIONS.map((s) => s.lng.toFixed(4)).join(",");

  try {
    if (isOpenMeteoCoolingDown()) {
      this._renderExtremesError();
      return;
    }
    const surfLat = SURF_EXTREME_STATIONS.map((s) => s.lat.toFixed(4)).join(",");
    const surfLng = SURF_EXTREME_STATIONS.map((s) => s.lng.toFixed(4)).join(",");
    const surfUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${surfLat}&longitude=${surfLng}&current=wave_height,wave_period,swell_wave_period,swell_wave_height&timezone=auto`;
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latParam}&longitude=${lngParam}&current=temperature_2m,apparent_temperature,relative_humidity_2m,uv_index,wind_speed_10m,wind_gusts_10m&hourly=precipitation&daily=temperature_2m_max,temperature_2m_min,uv_index_max&past_hours=24&forecast_hours=1&timezone=auto`;

    const [res, surfRes] = await Promise.all([
      guardedOpenMeteoFetch(weatherUrl),
      fetch(surfUrl).catch(() => null),
    ]);
    if (!res.ok) throw new Error("Extremes fetch failed");
    let results = await res.json();
    if (!Array.isArray(results)) results = [results];

    let surfResults = [];
    if (surfRes && surfRes.ok) {
      const parsed = await surfRes.json();
      surfResults = Array.isArray(parsed) ? parsed : [parsed];
    }

    const readings = EXTREME_STATIONS.map((station, i) => ({
      station,
      temp: results[i]?.current?.temperature_2m ?? null,
      apparent: results[i]?.current?.apparent_temperature ?? null,
      humidity: results[i]?.current?.relative_humidity_2m ?? null,
      uv: results[i]?.current?.uv_index ?? null,
      wind: results[i]?.current?.wind_gusts_10m ?? results[i]?.current?.wind_speed_10m ?? null,
      windIsGust: results[i]?.current?.wind_gusts_10m != null,
      precip24: (() => {
        const hours = results[i]?.hourly;
        if (!hours?.time || !hours?.precipitation) return null;
        const now = Date.now();
        const offsetMs = (Number(results[i]?.utc_offset_seconds) || 0) * 1000;
        return hours.precipitation.reduce((sum, value, hourIndex) => {
          const hourLabel = hours.time[hourIndex];
          const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(hourLabel);
          const time = Date.parse(hasTimezone ? hourLabel : `${hourLabel}Z`) - (hasTimezone ? 0 : offsetMs);
          return Number.isFinite(time) && time <= now && time > now - 24 * 60 * 60 * 1000
            ? sum + (Number(value) || 0)
            : sum;
        }, 0);
      })(),
      daily: results[i]?.daily,
    })).filter((r) => r.temp != null || r.wind != null);

    if (!readings.length) {
      this._renderExtremesError();
      return;
    }

    const byTemp = readings.filter((r) => r.temp != null);
    const byWind = readings.filter((r) => r.wind != null);
    const byRain = readings.filter((r) => r.precip24 != null);

    const hottest = byTemp.length
      ? byTemp.reduce((a, b) => (b.temp > a.temp ? b : a))
      : null;
    const coldest = byTemp.length
      ? byTemp.reduce((a, b) => (b.temp < a.temp ? b : a))
      : null;
    const windiest = byWind.length
      ? byWind.reduce((a, b) => (b.wind > a.wind ? b : a))
      : null;
    const rainiest = byRain.length
      ? byRain.reduce((a, b) => (b.precip24 > a.precip24 ? b : a))
      : null;
    const byApparent = readings.filter((r) => r.apparent != null);
    const hottestFeelsLike = byApparent.length ? byApparent.reduce((a, b) => (b.apparent > a.apparent ? b : a)) : null;
    const byUv = readings.filter((r) => r.daily?.uv_index_max?.[0] != null);
    const highestUv = byUv.length ? byUv.reduce((a, b) => (b.daily.uv_index_max[0] > a.daily.uv_index_max[0] ? b : a)) : null;
    const byDailyHigh = readings.filter((r) => r.daily?.temperature_2m_max?.[0] != null);
    const highestDailyHigh = byDailyHigh.length ? byDailyHigh.reduce((a, b) => (b.daily.temperature_2m_max[0] > a.daily.temperature_2m_max[0] ? b : a)) : null;
    const byDailyLow = readings.filter((r) => r.daily?.temperature_2m_min?.[0] != null);
    const lowestDailyLow = byDailyLow.length ? byDailyLow.reduce((a, b) => (b.daily.temperature_2m_min[0] < a.daily.temperature_2m_min[0] ? b : a)) : null;
    const byRange = readings.filter((r) => r.daily?.temperature_2m_max?.[0] != null && r.daily?.temperature_2m_min?.[0] != null);
    const largestRange = byRange.length ? byRange.reduce((a, b) => {
      const rangeA = a.daily.temperature_2m_max[0] - a.daily.temperature_2m_min[0];
      const rangeB = b.daily.temperature_2m_max[0] - b.daily.temperature_2m_min[0];
      return rangeB > rangeA ? b : a;
    }) : null;

    const cards = [];
    if (hottest) {
      cards.push(
        _extremeCardHtml(
          "hottest",
          "🔥",
          "Warmest tracked · now",
          hottest.station,
          `${Math.round(hottest.temp)}°C`,
          "Current model estimate · tracked locations only"
        ),
      );
    }
    if (coldest) {
      cards.push(
        _extremeCardHtml(
          "coldest",
          "🥶",
          "Coldest tracked · now",
          coldest.station,
          `${Math.round(coldest.temp)}°C`,
          "Current model estimate · tracked locations only"
        ),
      );
    }
    if (windiest) {
      cards.push(
        _extremeCardHtml(
          "windiest",
          "💨",
          windiest.windIsGust ? "Highest tracked gust" : "Highest tracked wind",
          windiest.station,
          `${Math.round(windiest.wind)} km/h`,
          `${windiest.windIsGust ? "Model-estimated gust" : "Model-estimated sustained wind"} · tracked locations only`
        ),
      );
    }
    if (rainiest && rainiest.precip24 >= 0.1) {
      cards.push(
        _extremeCardHtml(
          "rainiest",
          "🌧️",
          "Most modeled rain · past 24h",
          rainiest.station,
          `${rainiest.precip24.toFixed(1)} mm`,
          "Estimated accumulation · tracked locations only"
        ),
      );
    }
    if (hottestFeelsLike) cards.push(_extremeCardHtml("apparent", "🌡️", "Highest feels-like · now", hottestFeelsLike.station, `${Math.round(hottestFeelsLike.apparent)}°C`, `Air ${Math.round(hottestFeelsLike.temp)}°C${hottestFeelsLike.humidity != null ? ` · ${Math.round(hottestFeelsLike.humidity)}% humidity` : ""}`));
    if (highestDailyHigh) cards.push(_extremeCardHtml("daily-high", "🌤️", "Highest forecast high · today", highestDailyHigh.station, `${Math.round(highestDailyHigh.daily.temperature_2m_max[0])}°C`, "Daily maximum forecast · tracked locations only"));
    if (lowestDailyLow) cards.push(_extremeCardHtml("daily-low", "🌙", "Lowest forecast low · today", lowestDailyLow.station, `${Math.round(lowestDailyLow.daily.temperature_2m_min[0])}°C`, "Daily minimum forecast · tracked locations only"));
    if (largestRange) {
      const range = largestRange.daily.temperature_2m_max[0] - largestRange.daily.temperature_2m_min[0];
      cards.push(_extremeCardHtml("range", "↕️", "Largest forecast range · today", largestRange.station, `${Math.round(range)}°C range`, `High ${Math.round(largestRange.daily.temperature_2m_max[0])}° · low ${Math.round(largestRange.daily.temperature_2m_min[0])}°`));
    }
    if (highestUv) cards.push(_extremeCardHtml("uv", "☀️", "Highest UV forecast · today", highestUv.station, `UV ${Number(highestUv.daily.uv_index_max[0]).toFixed(1)}`, `Daily maximum forecast${highestUv.uv != null ? ` · now ${Number(highestUv.uv).toFixed(1)}` : ""} · use sun protection at high levels`));

    let biggestSwell = null;
    if (surfResults.length) {
      const swells = SURF_EXTREME_STATIONS.map((station, i) => {
        const cur = surfResults[i]?.current;
        const waveHeight = cur?.swell_wave_height ?? 0;
        const period = cur?.swell_wave_period ?? 0;
        return { station, waveHeight, period };
      }).filter((s) => s.waveHeight > 0);

      if (swells.length) {
        biggestSwell = swells.reduce((a, b) => (b.waveHeight > a.waveHeight ? b : a));
      }
    }

    if (biggestSwell) {
      cards.push(
        _extremeCardHtml(
          "swell",
          "🌊",
          "Largest tracked swell",
          biggestSwell.station,
          `${biggestSwell.waveHeight.toFixed(1)}m @ ${Math.round(biggestSwell.period)}s`,
          "Modeled swell height and period · not a surf safety forecast"
        ),
      );
    }

    const largestWave = surfResults.map((result, i) => ({ station: SURF_EXTREME_STATIONS[i], height: result?.current?.wave_height, period: result?.current?.wave_period })).filter((wave) => wave.height != null).reduce((best, wave) => !best || wave.height > best.height ? wave : best, null);
    if (largestWave) cards.push(_extremeCardHtml("wave", "🌊", "Largest tracked significant wave", largestWave.station, `${Number(largestWave.height).toFixed(1)} m`, `Mean wave period ${largestWave.period != null ? `${Math.round(largestWave.period)} s` : "unavailable"} · modeled`));

    const updatedAt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date());
    const subtitle = document.getElementById("extremesSubtitle");
    if (subtitle) subtitle.textContent = `Model estimates · checked ${updatedAt} · ${readings.length} tracked weather locations`;
    this.$.extremesList.innerHTML =
      `<div class="extremes-grid">${cards.join("")}</div>` +
      '<div class="extremes-footnote">Rankings compare only the tracked map points. Weather and marine values are model estimates, not direct station observations or official all-time records. Data: <a class="font-semibold text-teal-700 dark:text-teal-300 underline" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>. Select a card to view its location.</div>';

    this.$.extremesList.querySelectorAll(".extreme-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lat = parseFloat(btn.dataset.lat);
        const lng = parseFloat(btn.dataset.lng);
        const name = btn.dataset.name;
        this.closeExtremesPanel();
        this.selectLocation(lat, lng, name);
      });
    });
  } catch (e) {
    console.warn("Explore Extremes fetch failed:", e);
    this._renderExtremesError();
  }
}

function closeExtremesPanel() {
  if (!this.$.extremesPanel) return;
  this.$.extremesPanel.classList.add("hidden");
  this.$.extremesPanel.style.display = "none";
  this.$.extremesPanel.classList.remove("extremes-fullscreen");
}

export function init(app) {
  app._renderExtremesLoading = _renderExtremesLoading;
  app._renderExtremesError = _renderExtremesError;
  app.openExtremesPanel = openExtremesPanel;
  app.closeExtremesPanel = closeExtremesPanel;
  const expandButton = document.getElementById("extremesExpandBtn");
  expandButton?.addEventListener("click", () => {
    const expanded = app.$.extremesPanel.classList.toggle("extremes-fullscreen");
    expandButton.setAttribute("aria-pressed", String(expanded));
    expandButton.setAttribute("aria-label", expanded ? "Exit full screen" : "Expand to full screen");
    expandButton.setAttribute("title", expanded ? "Exit full screen" : "Expand to full screen");
    document.getElementById("extremesExpandIcon")?.classList.toggle("hidden", expanded);
    document.getElementById("extremesCollapseIcon")?.classList.toggle("hidden", !expanded);
  });
}
