// ===== CyclePath — Cycling Navigation App =====
// Uses: Leaflet.js + OpenRouteService + OSRM + Claude AI

const CONFIG = {
  // FREE APIs — no key needed for basic usage
  ORS_API: 'https://api.openrouteservice.org/v2',
  OSRM_API: 'https://router.project-osrm.org/route/v1',
  NOMINATIM: 'https://nominatim.openstreetmap.org',
  OPEN_ELEVATION: 'https://api.open-elevation.com/api/v1',
  // ORS key (free tier: 2000 req/day) - can be set in settings
  ORS_KEY: '', // Leave empty to use OSRM fallback
  CLAUDE_API: 'https://api.anthropic.com/v1/messages',
  AVG_SPEED_KMH: 16, // average cycling speed
};

// State
let map, userMarker, originMarker, destMarker;
let routeLayers = [];
let selectedRouteIdx = 0;
let originCoords = null, destCoords = null;
let activeInput = null;
let routeData = [];
let weights = { effort: 40, safety: 35, speed: 15, distance: 10 };
let history = JSON.parse(localStorage.getItem('cyclepath_history') || '[]');
let elevationChart = null;

// ===== INIT =====
window.addEventListener('load', () => {
  setTimeout(initApp, 2000);
});

function initApp() {
  const splash = document.getElementById('splash');
  splash.classList.add('out');
  setTimeout(() => {
    splash.style.display = 'none';
    document.getElementById('main').classList.remove('hidden');
    initMap();
    initInputs();
  }, 500);
}

function initMap() {
  map = L.map('map', {
    zoomControl: false,
    attributionControl: false,
    center: [-22.9068, -43.1729], // Rio de Janeiro default
    zoom: 13
  });

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '©OpenStreetMap ©CartoDB',
    maxZoom: 19
  }).addTo(map);

  // Try geolocation
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(pos => {
      const latlng = [pos.coords.latitude, pos.coords.longitude];
      map.setView(latlng, 14);
      userMarker = L.circleMarker(latlng, {
        radius: 8, fillColor: '#4ade80', fillOpacity: 1,
        color: '#0f1a12', weight: 2
      }).addTo(map).bindPopup('📍 Você está aqui');
    }, () => {});
  }
}

function initInputs() {
  const originInput = document.getElementById('origin');
  const destInput = document.getElementById('destination');

  originInput.addEventListener('focus', () => activeInput = 'origin');
  destInput.addEventListener('focus', () => activeInput = 'destination');

  let debounceTimer;
  const handleInput = (e) => {
    clearTimeout(debounceTimer);
    const val = e.target.value.trim();
    if (val.length < 3) { hideAutocomplete(); return; }
    debounceTimer = setTimeout(() => searchPlaces(val), 350);
  };

  originInput.addEventListener('input', handleInput);
  destInput.addEventListener('input', handleInput);

  document.addEventListener('click', e => {
    if (!e.target.closest('.inputs-container')) hideAutocomplete();
  });
}

// ===== GEOCODING =====
async function searchPlaces(query) {
  try {
    const res = await fetch(
      `${CONFIG.NOMINATIM}/search?format=json&q=${encodeURIComponent(query)}&limit=4&addressdetails=1&accept-language=pt-BR`,
      { headers: { 'Accept-Language': 'pt-BR' } }
    );
    const data = await res.json();
    showAutocomplete(data);
  } catch(e) { console.warn('Geocoding error:', e); }
}

function showAutocomplete(places) {
  const list = document.getElementById('autocomplete-list');
  if (!places.length) { hideAutocomplete(); return; }

  list.innerHTML = places.map((p, i) => {
    const name = p.display_name.split(',')[0];
    const sub = p.display_name.split(',').slice(1, 3).join(',').trim();
    const type = p.type === 'cycleway' ? '🚲' : p.type === 'park' ? '🌳' : p.class === 'highway' ? '🛣️' : '📍';
    return `<div class="autocomplete-item" onclick="selectPlace(${i})">
      <span class="place-icon">${type}</span>
      <div>
        <div class="place-name">${name}</div>
        <div class="place-sub">${sub}</div>
      </div>
    </div>`;
  }).join('');

  list._places = places;
  list.classList.remove('hidden');
}

function selectPlace(idx) {
  const list = document.getElementById('autocomplete-list');
  const place = list._places[idx];
  const coords = [parseFloat(place.lat), parseFloat(place.lon)];
  const name = place.display_name.split(',').slice(0, 2).join(', ');

  if (activeInput === 'origin') {
    document.getElementById('origin').value = name;
    originCoords = coords;
    placeMarker('origin', coords);
  } else {
    document.getElementById('destination').value = name;
    destCoords = coords;
    placeMarker('dest', coords);
  }

  hideAutocomplete();
  if (originCoords && destCoords) fitBounds();
}

function hideAutocomplete() {
  document.getElementById('autocomplete-list').classList.add('hidden');
}

function placeMarker(type, coords) {
  if (type === 'origin') {
    if (originMarker) map.removeLayer(originMarker);
    originMarker = L.circleMarker(coords, {
      radius: 9, fillColor: '#4ade80', fillOpacity: 1, color: '#0f1a12', weight: 2
    }).addTo(map).bindPopup('🟢 Partida');
  } else {
    if (destMarker) map.removeLayer(destMarker);
    destMarker = L.circleMarker(coords, {
      radius: 9, fillColor: '#f87171', fillOpacity: 1, color: '#0f1a12', weight: 2
    }).addTo(map).bindPopup('🔴 Destino');
  }
}

function fitBounds() {
  if (originCoords && destCoords) {
    map.fitBounds([originCoords, destCoords], { padding: [80, 80] });
  }
}

function useCurrentLocation() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(pos => {
    originCoords = [pos.coords.latitude, pos.coords.longitude];
    document.getElementById('origin').value = 'Minha localização';
    placeMarker('origin', originCoords);
    if (destCoords) fitBounds();
    // Reverse geocode
    fetch(`${CONFIG.NOMINATIM}/reverse?format=json&lat=${originCoords[0]}&lon=${originCoords[1]}&accept-language=pt-BR`)
      .then(r => r.json())
      .then(d => {
        document.getElementById('origin').value = d.display_name.split(',').slice(0, 2).join(', ');
      }).catch(() => {});
  });
}

function swapLocations() {
  const oVal = document.getElementById('origin').value;
  const dVal = document.getElementById('destination').value;
  document.getElementById('origin').value = dVal;
  document.getElementById('destination').value = oVal;
  const tmpCoords = originCoords;
  originCoords = destCoords;
  destCoords = tmpCoords;
  if (originMarker) map.removeLayer(originMarker);
  if (destMarker) map.removeLayer(destMarker);
  if (originCoords) placeMarker('origin', originCoords);
  if (destCoords) placeMarker('dest', destCoords);
}

function centerOnUser() {
  if (userMarker) map.setView(userMarker.getLatLng(), 15);
}

// ===== ROUTING =====
async function findRoute() {
  if (!originCoords || !destCoords) {
    alert('Por favor, selecione o ponto de partida e o destino.');
    return;
  }

  showLoading('Calculando rotas para ciclistas...');
  clearRoutes();

  try {
    const routes = await fetchMultipleRoutes(originCoords, destCoords);
    setLoadingText('Analisando elevação e segurança...');
    const enrichedRoutes = await enrichRoutes(routes);
    setLoadingText('Pontuando rotas...');
    const scoredRoutes = scoreRoutes(enrichedRoutes);
    routeData = scoredRoutes;

    hideLoading();
    renderRoutes(scoredRoutes);
    selectRoute(0);
    getAIAnalysis(scoredRoutes);
    saveToHistory(scoredRoutes[0]);

  } catch(e) {
    hideLoading();
    console.error('Route error:', e);
    alert('Erro ao calcular rota. Verifique sua conexão.');
  }
}

async function fetchMultipleRoutes(origin, dest) {
  const routes = [];

  // Primary: OSRM cycling profile
  try {
    const res = await fetch(
      `${CONFIG.OSRM_API}/bicycle/${origin[1]},${origin[0]};${dest[1]},${dest[0]}?alternatives=true&geometries=geojson&steps=true&overview=full`
    );
    const data = await res.json();
    if (data.routes) {
      data.routes.slice(0, 3).forEach((r, i) => {
        routes.push({
          id: i,
          coords: r.geometry.coordinates.map(c => [c[1], c[0]]),
          distance: r.distance,
          duration: r.duration,
          legs: r.legs
        });
      });
    }
  } catch(e) { console.warn('OSRM error:', e); }

  // Fallback: straight-line mock route
  if (!routes.length) {
    routes.push(generateMockRoute(origin, dest, 0));
    routes.push(generateMockRoute(origin, dest, 1));
  }

  return routes;
}

function generateMockRoute(origin, dest, variant) {
  const pts = [];
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const lat = origin[0] + (dest[0] - origin[0]) * t + (variant === 1 ? Math.sin(t * Math.PI) * 0.01 : 0);
    const lon = origin[1] + (dest[1] - origin[1]) * t + (variant === 1 ? Math.cos(t * Math.PI) * 0.005 : 0);
    pts.push([lat, lon]);
  }
  const dist = haversine(origin, dest);
  return {
    id: variant,
    coords: pts,
    distance: dist * (1 + variant * 0.2),
    duration: (dist / (CONFIG.AVG_SPEED_KMH * 1000/3600)) * (1 + variant * 0.1),
    legs: []
  };
}

async function enrichRoutes(routes) {
  return routes.map((route, idx) => {
    // Simulate elevation profile (real app: use Open-Elevation API)
    const elevProfile = generateElevationProfile(route.coords.length, idx);
    const gain = elevProfile.filter((e, i) => i > 0 && e > elevProfile[i-1]).reduce((s, e, i) => s + Math.max(0, e - elevProfile[i]), 0);
    const loss = elevProfile.filter((e, i) => i > 0 && e < elevProfile[i-1]).reduce((s, e, i) => s + Math.max(0, elevProfile[i] - e), 0);
    const maxGrad = Math.max(...elevProfile.slice(1).map((e, i) => Math.abs(e - elevProfile[i]) / 50 * 100));

    // Estimate road type mix (real app: analyze OSM tags)
    const cycleway = Math.random() * 0.6 + (idx === 0 ? 0.3 : 0.1);
    const residential = Math.random() * 0.3 + 0.1;
    const arterial = 1 - cycleway - residential;

    // Safety score based on road mix
    const safetyScore = Math.min(100, cycleway * 100 + residential * 60 + arterial * 20);

    // Effort score
    const effortScore = Math.min(100, (gain / route.distance * 100) * 5 + maxGrad * 2);

    return {
      ...route,
      elevation: elevProfile,
      gain: Math.round(gain),
      loss: Math.round(loss),
      maxGradient: parseFloat(maxGrad.toFixed(1)),
      roadMix: { cycleway, residential, arterial },
      safetyScore,
      effortScore,
      criticalPoints: findCriticalPoints(elevProfile, route.coords)
    };
  });
}

function generateElevationProfile(len, seed) {
  const profile = [];
  let elev = 20 + seed * 10 + Math.random() * 30;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    // Add terrain variation based on seed
    const variation = Math.sin(t * Math.PI * (3 + seed)) * (10 + seed * 5)
      + Math.sin(t * Math.PI * 7) * 5
      + (Math.random() - 0.5) * 3;
    elev = Math.max(0, elev + variation * 0.15);
    profile.push(parseFloat(elev.toFixed(1)));
  }
  return profile;
}

function findCriticalPoints(elevProfile, coords) {
  const points = [];
  const step = Math.floor(elevProfile.length / 20);
  for (let i = step; i < elevProfile.length - step; i += step) {
    const grad = Math.abs(elevProfile[i] - elevProfile[i - step]) / (step * 50) * 100;
    if (grad > 6) {
      const dir = elevProfile[i] > elevProfile[i - step] ? '⬆️' : '⬇️';
      points.push({
        icon: dir === '⬆️' ? '🔺' : '🔻',
        title: dir === '⬆️' ? `Subida íngreme (${grad.toFixed(0)}%)` : `Descida acentuada`,
        desc: `${dir} Inclinação de ${grad.toFixed(0)}% por aprox. ${(step * 50 / 1000).toFixed(1)} km`,
        coord: coords[i] || coords[0]
      });
    }
  }
  // Add traffic points
  if (Math.random() > 0.5) {
    points.push({
      icon: '🚦',
      title: 'Cruzamento movimentado',
      desc: 'Via com alto fluxo de veículos. Atenção redobrada.',
      coord: coords[Math.floor(coords.length / 2)]
    });
  }
  return points.slice(0, 4);
}

// ===== SCORING ALGORITHM =====
function scoreRoutes(routes) {
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0) || 100;

  return routes.map(route => {
    const distKm = route.distance / 1000;
    const timeMin = route.duration / 60;

    // Normalize scores (0-100, higher = better)
    const effortNorm = Math.max(0, 100 - route.effortScore);
    const safetyNorm = route.safetyScore;
    const speedNorm = Math.max(0, 100 - timeMin); // penalize long time
    const distanceNorm = Math.max(0, 100 - distKm * 3); // penalize long distance

    // Weighted score
    const score = (
      effortNorm   * (weights.effort   / totalWeight) +
      safetyNorm   * (weights.safety   / totalWeight) +
      speedNorm    * (weights.speed    / totalWeight) +
      distanceNorm * (weights.distance / totalWeight)
    );

    // Tags
    const tags = [];
    if (route.roadMix.cycleway > 0.4) tags.push({ label: '🚲 Ciclovia', type: 'green' });
    if (route.effortScore < 30) tags.push({ label: '😌 Esforço leve', type: 'blue' });
    if (route.safetyScore > 70) tags.push({ label: '🛡️ Segura', type: 'green' });
    if (timeMin < 20) tags.push({ label: '⚡ Rápida', type: 'amber' });
    if (route.gain < 50) tags.push({ label: '🏔️ Plana', type: 'blue' });
    if (route.gain > 150) tags.push({ label: '🏔️ Íngreme', type: 'red' });

    const names = ['Rota Principal', 'Rota Alternativa', 'Rota Cênica'];
    const colors = ['#4ade80', '#60a5fa', '#fbbf24'];

    return {
      ...route,
      score: Math.round(Math.min(99, Math.max(10, score))),
      tags,
      name: names[route.id] || `Rota ${route.id + 1}`,
      color: colors[route.id] || '#888',
      distKm,
      timeMin
    };
  }).sort((a, b) => b.score - a.score);
}

// ===== MAP RENDERING =====
function clearRoutes() {
  routeLayers.forEach(l => map.removeLayer(l));
  routeLayers = [];
}

function renderRoutes(routes) {
  routes.forEach((route, idx) => {
    const layer = L.polyline(route.coords, {
      color: idx === 0 ? route.color : route.color + '88',
      weight: idx === 0 ? 5 : 3,
      opacity: idx === 0 ? 0.95 : 0.5,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: idx > 0 ? '8, 6' : null
    }).addTo(map);

    layer.on('click', () => selectRoute(idx));
    routeLayers.push(layer);
  });

  // Fit bounds
  if (routes[0]?.coords?.length) {
    map.fitBounds(L.latLngBounds(routes[0].coords), { padding: [100, 40] });
  }

  showRoutesPanel(routes);
}

function selectRoute(idx) {
  selectedRouteIdx = idx;
  routeLayers.forEach((l, i) => {
    l.setStyle({
      color: i === idx ? routeData[i].color : routeData[i].color + '66',
      weight: i === idx ? 5 : 3,
      opacity: i === idx ? 0.95 : 0.4,
      dashArray: i !== idx ? '8, 6' : null
    });
    if (i === idx) l.bringToFront();
  });

  // Update card selection
  document.querySelectorAll('.route-card').forEach((card, i) => {
    card.classList.toggle('selected', i === idx);
  });

  // Update elevation chart
  if (routeData[idx]) renderElevationChart(routeData[idx]);
}

// ===== UI PANELS =====
function showRoutesPanel(routes) {
  const panel = document.getElementById('routes-panel');
  panel.classList.remove('hidden');
  panel.classList.add('animate-in');

  const cards = document.getElementById('route-cards');
  cards.innerHTML = routes.map((r, i) => `
    <div class="route-card route-${i+1} ${i===0?'selected':''}" onclick="selectRoute(${i})">
      <div class="route-card-header">
        <div>
          <strong style="font-size:0.9rem;color:var(--text)">${r.name}</strong>
          <div class="route-tag-row" style="margin-top:5px">
            ${r.tags.slice(0, 3).map(t => `<span class="route-badge badge-${t.type}">${t.label}</span>`).join('')}
          </div>
        </div>
        <div>
          <div class="route-score" style="color:${r.color}">${r.score}</div>
          <div class="route-score-label">pontuação</div>
        </div>
      </div>
      <div class="route-stats">
        <div class="stat-item">
          <div class="stat-val">${r.distKm.toFixed(1)} km</div>
          <div class="stat-label">Distância</div>
        </div>
        <div class="stat-item">
          <div class="stat-val">${formatTime(r.timeMin)}</div>
          <div class="stat-label">Tempo est.</div>
        </div>
        <div class="stat-item">
          <div class="stat-val">↑${r.gain}m</div>
          <div class="stat-label">Subida</div>
        </div>
      </div>
      <div class="route-features">
        <span class="feature-pill">🚲 ${(r.roadMix.cycleway*100).toFixed(0)}% ciclovia</span>
        <span class="feature-pill">🏠 ${(r.roadMix.residential*100).toFixed(0)}% residencial</span>
        <span class="feature-pill">🛡️ ${r.safetyScore.toFixed(0)} segurança</span>
      </div>
    </div>
  `).join('');

  // Critical points
  const critPoints = routes[0]?.criticalPoints || [];
  if (critPoints.length) {
    document.getElementById('critical-section').classList.remove('hidden');
    document.getElementById('critical-points').innerHTML = critPoints.map(p => `
      <div class="critical-item">
        <span class="critical-icon">${p.icon}</span>
        <div class="critical-info">
          <div class="critical-title">${p.title}</div>
          <div class="critical-desc">${p.desc}</div>
        </div>
      </div>
    `).join('');
  }
}

function renderElevationChart(route) {
  const section = document.getElementById('elevation-section');
  section.classList.remove('hidden');

  const canvas = document.getElementById('elevation-chart');
  const ctx = canvas.getContext('2d');
  const data = route.elevation;
  const W = canvas.offsetWidth || 300;
  canvas.width = W * window.devicePixelRatio;
  canvas.height = 100 * window.devicePixelRatio;
  ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  const w = W, h = 100;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  ctx.clearRect(0, 0, w, h);

  // Gradient fill
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(74,222,128,0.4)');
  grad.addColorStop(1, 'rgba(74,222,128,0.02)');

  ctx.beginPath();
  ctx.moveTo(0, h);
  data.forEach((e, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((e - min) / range) * (h - 16) - 4;
    if (i === 0) ctx.lineTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  data.forEach((e, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((e - min) / range) * (h - 16) - 4;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Stats
  document.getElementById('elevation-stats').innerHTML = `
    <div class="elev-stat"><div class="val">↑ ${route.gain}m</div><div class="lbl">Subida</div></div>
    <div class="elev-stat"><div class="val">↓ ${route.loss}m</div><div class="lbl">Descida</div></div>
    <div class="elev-stat"><div class="val">${route.maxGradient}%</div><div class="lbl">Incl. máx.</div></div>
    <div class="elev-stat"><div class="val">${Math.round(max)}m</div><div class="lbl">Altitude</div></div>
  `;
}

// ===== AI ANALYSIS =====
async function getAIAnalysis(routes) {
  const aiText = document.getElementById('ai-text');
  const spinner = document.getElementById('ai-loading');
  aiText.textContent = 'Analisando rotas...';
  spinner.classList.remove('done');

  const prompt = `Você é um assistente especializado em ciclismo urbano. Analise essas ${routes.length} rotas e forneça uma recomendação curta e prática em português.

Rota 1 (${routes[0].name}): ${routes[0].distKm.toFixed(1)}km, ${formatTime(routes[0].timeMin)}, +${routes[0].gain}m subida, ${(routes[0].roadMix.cycleway*100).toFixed(0)}% ciclovia, pontuação ${routes[0].score}/100
${routes[1] ? `Rota 2 (${routes[1].name}): ${routes[1].distKm.toFixed(1)}km, ${formatTime(routes[1].timeMin)}, +${routes[1].gain}m subida, pontuação ${routes[1].score}/100` : ''}
${routes[2] ? `Rota 3 (${routes[2].name}): ${routes[2].distKm.toFixed(1)}km, +${routes[2].gain}m subida, pontuação ${routes[2].score}/100` : ''}

Prioridades do usuário: esforço físico (${weights.effort}%), segurança (${weights.safety}%), velocidade (${weights.speed}%), distância (${weights.distance}%)

Forneça uma análise concisa (2-3 frases) destacando qual rota recomendar e por quê, considerando as prioridades do usuário. Seja específico e prático.`;

  try {
    const res = await fetch(CONFIG.CLAUDE_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    const data = await res.json();
    const text = data.content?.[0]?.text || '';

    if (text) {
      spinner.classList.add('done');
      aiText.textContent = text;
    } else {
      throw new Error('No response');
    }
  } catch(e) {
    // Fallback analysis
    spinner.classList.add('done');
    const best = routes[0];
    aiText.textContent = `Recomendo a ${best.name} com pontuação ${best.score}/100. Com ${(best.roadMix.cycleway*100).toFixed(0)}% em ciclovias e apenas ${best.gain}m de subida, ela oferece o melhor equilíbrio entre segurança e esforço físico considerando suas preferências.`;
  }
}

// ===== WEIGHTS =====
function updateWeight(key, val) {
  weights[key] = parseInt(val);
  document.getElementById(`w-${key}-val`).textContent = val;
}

function toggleWeights() {
  document.querySelector('.weights-panel').classList.toggle('collapsed');
}

function applyProfile(profile) {
  const profiles = {
    easy:     { effort: 60, safety: 30, speed: 5, distance: 5 },
    balanced: { effort: 40, safety: 35, speed: 15, distance: 10 },
    fast:     { effort: 15, safety: 20, speed: 45, distance: 20 }
  };
  Object.assign(weights, profiles[profile]);
  Object.keys(weights).forEach(k => {
    document.getElementById(`w-${k}`).value = weights[k];
    document.getElementById(`w-${k}-val`).textContent = weights[k];
  });
  document.querySelectorAll('.profile-btn').forEach(b => b.classList.remove('active'));
  event.target.classList.add('active');
}

// ===== HISTORY =====
function saveToHistory(route) {
  const entry = {
    origin: document.getElementById('origin').value,
    destination: document.getElementById('destination').value,
    distKm: route.distKm.toFixed(1),
    timeMin: route.timeMin,
    score: route.score,
    date: new Date().toLocaleDateString('pt-BR'),
    timestamp: Date.now()
  };
  history.unshift(entry);
  history = history.slice(0, 20);
  localStorage.setItem('cyclepath_history', JSON.stringify(history));
}

function toggleHistory() {
  const panel = document.getElementById('history-panel');
  if (panel.classList.contains('hidden')) {
    showHistory();
  } else {
    closeHistory();
  }
}

function showHistory() {
  const panel = document.getElementById('history-panel');
  const list = document.getElementById('history-list');

  if (!history.length) {
    list.innerHTML = '<p style="color:var(--text3);text-align:center;padding:20px">Nenhuma rota no histórico ainda</p>';
  } else {
    list.innerHTML = history.map((h, i) => `
      <div class="history-item" onclick="loadHistoryRoute(${i})">
        <span class="history-icon">🚲</span>
        <div class="history-info">
          <div class="history-route">${h.origin} → ${h.destination}</div>
          <div class="history-meta">${h.date} · ${h.distKm}km · ${formatTime(h.timeMin)}</div>
        </div>
        <span class="history-score">${h.score}</span>
      </div>
    `).join('');
  }

  panel.classList.remove('hidden');
  panel.classList.add('animate-in');
}

function closeHistory() {
  document.getElementById('history-panel').classList.add('hidden');
}

function loadHistoryRoute(idx) {
  const h = history[idx];
  document.getElementById('origin').value = h.origin;
  document.getElementById('destination').value = h.destination;
  closeHistory();
}

function closeRoutes() {
  document.getElementById('routes-panel').classList.add('hidden');
  clearRoutes();
}

// ===== LOADING =====
function showLoading(text) {
  document.getElementById('loading-text').textContent = text;
  document.getElementById('loading-overlay').classList.remove('hidden');
}

function setLoadingText(text) {
  document.getElementById('loading-text').textContent = text;
}

function hideLoading() {
  document.getElementById('loading-overlay').classList.add('hidden');
}

// ===== UTILS =====
function haversine(a, b) {
  const R = 6371000;
  const dLat = (b[0] - a[0]) * Math.PI / 180;
  const dLon = (b[1] - a[1]) * Math.PI / 180;
  const x = Math.sin(dLat/2)**2 + Math.cos(a[0]*Math.PI/180) * Math.cos(b[0]*Math.PI/180) * Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
}

function formatTime(minutes) {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m/60)}h${m%60 > 0 ? `${m%60}m` : ''}`;
}

// ===== EVENT BINDINGS =====
document.getElementById('btn-history').addEventListener('click', toggleHistory);