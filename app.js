'use strict';

const STORAGE_KEY = 'bagback-pwa-state-v1';
const GPS_MAX_AGE_MS = 15000;
const GPS_MAX_ACCURACY_M = 35;
const DEFAULT_ARM_DISTANCE_M = 30;
const DEFAULT_ALERT_DISTANCE_M = 15;
const MIN_ARM_DISTANCE_M = 20;
const MAX_ARM_DISTANCE_M = 2000;
const MIN_ALERT_DISTANCE_M = 5;
const MAX_ALERT_DISTANCE_M = 200;

function defaultSettings() {
  return {
    armDistanceM: DEFAULT_ARM_DISTANCE_M,
    alertDistanceM: DEFAULT_ALERT_DISTANCE_M
  };
}

function emptyStateModel() {
  return { activeWalk: null, bags: [], settings: defaultSettings() };
}

let state = loadState();
let currentLocation = null;
let watchId = null;
let map = null;
let userMarker = null;
let bagMarkers = [];
let compassHeading = null;
let toastTimer = null;

const el = id => document.getElementById(id);
const walkStatus = el('walkStatus');
const walkDot = el('walkDot');
const gpsStatus = el('gpsStatus');
const gpsDetail = el('gpsDetail');
const gpsDot = el('gpsDot');
const startWalkBtn = el('startWalkBtn');
const endWalkBtn = el('endWalkBtn');
const dropBagBtn = el('dropBagBtn');
const compassBtn = el('compassBtn');
const bagList = el('bagList');
const emptyState = el('emptyState');
const bagCount = el('bagCount');
const centerMapBtn = el('centerMapBtn');
const clearDataBtn = el('clearDataBtn');
const armDistanceInput = el('armDistanceInput');
const alertDistanceInput = el('alertDistanceInput');
const saveSettingsBtn = el('saveSettingsBtn');
const settingsMessage = el('settingsMessage');
const toast = el('toast');

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validCoordinate(lat, lon) {
  return finiteNumber(lat) && finiteNumber(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function validId(value) {
  return typeof value === 'string' && value.length >= 1 && value.length <= 128;
}

function validTimestamp(value) {
  return finiteNumber(value) && value > 0 && value < 4102444800000;
}

function sanitizeSettings(candidate) {
  const settings = defaultSettings();
  if (!candidate || typeof candidate !== 'object') return settings;

  const arm = Number(candidate.armDistanceM);
  const alert = Number(candidate.alertDistanceM);

  if (Number.isFinite(arm) && arm >= MIN_ARM_DISTANCE_M && arm <= MAX_ARM_DISTANCE_M) {
    settings.armDistanceM = Math.round(arm);
  }
  if (Number.isFinite(alert) && alert >= MIN_ALERT_DISTANCE_M && alert <= MAX_ALERT_DISTANCE_M) {
    settings.alertDistanceM = Math.round(alert);
  }

  if (settings.armDistanceM <= settings.alertDistanceM) {
    return defaultSettings();
  }
  return settings;
}

function sanitizeState(candidate) {
  const clean = emptyStateModel();
  if (!candidate || typeof candidate !== 'object') return clean;

  clean.settings = sanitizeSettings(candidate.settings);

  if (candidate.activeWalk && typeof candidate.activeWalk === 'object') {
    const { id, startedAt } = candidate.activeWalk;
    if (validId(id) && validTimestamp(startedAt)) {
      clean.activeWalk = { id, startedAt };
    }
  }

  if (Array.isArray(candidate.bags)) {
    clean.bags = candidate.bags
      .filter(bag => bag && typeof bag === 'object')
      .filter(bag => validId(bag.id) && validId(bag.walkId))
      .filter(bag => validCoordinate(bag.lat, bag.lon))
      .filter(bag => validTimestamp(bag.droppedAt))
      .filter(bag => bag.pickedAt === null || validTimestamp(bag.pickedAt))
      .slice(0, 5000)
      .map(bag => ({
        id: bag.id,
        walkId: bag.walkId,
        lat: bag.lat,
        lon: bag.lon,
        droppedAt: bag.droppedAt,
        pickedAt: bag.pickedAt,
        alertArmed: bag.alertArmed === true
      }));
  }

  return clean;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStateModel();
    return sanitizeState(JSON.parse(raw));
  } catch (_) {
    return emptyStateModel();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function showToast(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function startLocationWatch() {
  if (!('geolocation' in navigator)) {
    gpsStatus.textContent = 'Not supported';
    gpsDetail.textContent = 'This browser does not provide geolocation.';
    return;
  }

  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(
    position => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      const accuracy = position.coords.accuracy;
      if (!validCoordinate(lat, lon) || !finiteNumber(accuracy) || accuracy < 0) return;

      currentLocation = {
        lat,
        lon,
        accuracy,
        timestamp: finiteNumber(position.timestamp) ? position.timestamp : Date.now()
      };
      evaluateProximityAlerts();
      render();
    },
    error => {
      gpsStatus.textContent = error.code === 1 ? 'Permission denied' : 'Location unavailable';
      gpsDetail.textContent = error.message || 'Check location permissions.';
      gpsDot.className = 'status-dot warn';
      dropBagBtn.disabled = true;
    },
    {
      enableHighAccuracy: true,
      maximumAge: 2000,
      timeout: 15000
    }
  );
}

function locationFresh() {
  if (!currentLocation) return false;
  const age = Date.now() - currentLocation.timestamp;
  return age >= 0 && age <= GPS_MAX_AGE_MS && currentLocation.accuracy <= GPS_MAX_ACCURACY_M;
}

function startWalk() {
  state.activeWalk = { id: uuid(), startedAt: Date.now() };
  saveState();
  startLocationWatch();
  render();
  showToast('Walk started');
}

function endWalk() {
  if (!state.activeWalk) return;
  const outstanding = state.bags.filter(b => !b.pickedAt && b.walkId === state.activeWalk.id).length;
  if (outstanding > 0 && !confirm(`End walk with ${outstanding} bag${outstanding === 1 ? '' : 's'} still saved? They will remain as forgotten bags.`)) return;
  state.activeWalk = null;
  saveState();
  render();
  showToast(outstanding ? 'Walk ended. Bags kept as forgotten.' : 'Walk ended');
}

function dropBag() {
  if (!state.activeWalk || !locationFresh()) return;
  state.bags.push({
    id: uuid(),
    walkId: state.activeWalk.id,
    lat: currentLocation.lat,
    lon: currentLocation.lon,
    droppedAt: Date.now(),
    pickedAt: null,
    alertArmed: false
  });
  saveState();
  render();
  showToast('Bag location saved');
}

function pickUpBag(id) {
  if (!validId(id)) return;
  const bag = state.bags.find(b => b.id === id);
  if (!bag) return;
  bag.pickedAt = Date.now();
  bag.alertArmed = false;
  saveState();
  render();
  showToast('Bag picked up');
}

function clearData() {
  if (!confirm('Delete all BagBack data and settings stored in this browser?')) return;
  state = emptyStateModel();
  localStorage.removeItem(STORAGE_KEY);
  renderSettings();
  render();
  showToast('Local data cleared');
}

function saveReminderSettings() {
  const arm = Number(armDistanceInput.value);
  const alert = Number(alertDistanceInput.value);

  if (!Number.isFinite(arm) || arm < MIN_ARM_DISTANCE_M || arm > MAX_ARM_DISTANCE_M) {
    settingsMessage.textContent = `Arm distance must be ${MIN_ARM_DISTANCE_M}-${MAX_ARM_DISTANCE_M} m.`;
    settingsMessage.className = 'settings-message error';
    return;
  }
  if (!Number.isFinite(alert) || alert < MIN_ALERT_DISTANCE_M || alert > MAX_ALERT_DISTANCE_M) {
    settingsMessage.textContent = `Alert distance must be ${MIN_ALERT_DISTANCE_M}-${MAX_ALERT_DISTANCE_M} m.`;
    settingsMessage.className = 'settings-message error';
    return;
  }
  if (arm <= alert) {
    settingsMessage.textContent = 'Arm distance must be greater than alert distance.';
    settingsMessage.className = 'settings-message error';
    return;
  }

  state.settings = {
    armDistanceM: Math.round(arm),
    alertDistanceM: Math.round(alert)
  };
  saveState();
  renderSettings();
  settingsMessage.textContent = 'Reminder settings saved on this device.';
  settingsMessage.className = 'settings-message success';
  showToast('Reminder settings saved');
  evaluateProximityAlerts();
}

function renderSettings() {
  armDistanceInput.value = String(state.settings.armDistanceM);
  alertDistanceInput.value = String(state.settings.alertDistanceM);
}

function haversineMeters(aLat, aLon, bLat, bLon) {
  const R = 6371000;
  const p1 = aLat * Math.PI / 180;
  const p2 = bLat * Math.PI / 180;
  const dp = (bLat - aLat) * Math.PI / 180;
  const dl = (bLon - aLon) * Math.PI / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function bearingDegrees(aLat, aLon, bLat, bLon) {
  const p1 = aLat * Math.PI / 180;
  const p2 = bLat * Math.PI / 180;
  const dl = (bLon - aLon) * Math.PI / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function evaluateProximityAlerts() {
  if (!state.activeWalk || !currentLocation) return;

  const { armDistanceM, alertDistanceM } = state.settings;
  let changed = false;
  const nearby = [];

  for (const bag of state.bags.filter(b => !b.pickedAt)) {
    const distance = haversineMeters(currentLocation.lat, currentLocation.lon, bag.lat, bag.lon);

    if (distance >= armDistanceM) {
      if (!bag.alertArmed) {
        bag.alertArmed = true;
        changed = true;
      }
      continue;
    }

    if (bag.alertArmed && distance <= alertDistanceM) {
      bag.alertArmed = false;
      changed = true;
      nearby.push({ bag, distance });
    }
  }

  if (changed) saveState();

  if (nearby.length > 0) {
    nearby.sort((a, b) => a.distance - b.distance);
    const nearest = nearby[0];
    const label = bagIsForgotten(nearest.bag) ? 'Forgotten bag' : 'Bag';
    showToast(`${label} nearby - about ${Math.round(nearest.distance)} m away`);
    if (typeof navigator.vibrate === 'function') navigator.vibrate([160, 80, 160]);
  }
}

function formatDistance(m) {
  if (!Number.isFinite(m)) return 'Distance unavailable';
  if (m < 1000) return `${Math.round(m)} m away`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km away`;
}

function formatTime(ms) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date(ms));
}

function bagIsForgotten(bag) {
  return !state.activeWalk || bag.walkId !== state.activeWalk.id;
}

function directionUrl(bag) {
  if (!bag || !validCoordinate(bag.lat, bag.lon)) return null;
  const destination = `${bag.lat.toFixed(7)},${bag.lon.toFixed(7)}`;
  return `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}&dirflg=w`;
}

function relativeArrowRotation(bag) {
  if (!currentLocation) return 0;
  const bearing = bearingDegrees(currentLocation.lat, currentLocation.lon, bag.lat, bag.lon);
  return compassHeading == null ? bearing : (bearing - compassHeading + 360) % 360;
}

function textElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function renderBags() {
  const unpicked = state.bags
    .filter(b => !b.pickedAt)
    .map(b => ({
      ...b,
      distance: currentLocation ? haversineMeters(currentLocation.lat, currentLocation.lon, b.lat, b.lon) : Infinity
    }))
    .sort((a, b) => a.distance - b.distance);

  bagCount.textContent = String(unpicked.length);
  emptyState.hidden = unpicked.length > 0;
  bagList.replaceChildren();

  for (const bag of unpicked) {
    const card = document.createElement('article');
    card.className = 'card bag-card';

    const bagMain = document.createElement('div');
    bagMain.className = 'bag-main';

    const bagTop = document.createElement('div');
    bagTop.className = 'bag-top';
    bagTop.appendChild(textElement('span', 'bag-label', 'Bag'));
    if (bagIsForgotten(bag)) {
      bagTop.appendChild(textElement('span', 'forgotten', 'Forgotten'));
    }

    const distance = document.createElement('div');
    distance.className = 'bag-distance';
    const arrow = textElement('span', 'arrow', 'â†‘');
    arrow.style.transform = `rotate(${relativeArrowRotation(bag)}deg)`;
    distance.appendChild(arrow);
    distance.appendChild(document.createTextNode(formatDistance(bag.distance)));

    const meta = textElement('div', 'bag-meta', `Dropped ${formatTime(bag.droppedAt)}`);
    bagMain.append(bagTop, distance, meta);

    const actions = document.createElement('div');
    actions.className = 'bag-actions';

    const pickupButton = textElement('button', 'pickup-btn', 'Pick up');
    pickupButton.type = 'button';
    pickupButton.addEventListener('click', () => pickUpBag(bag.id));

    const directionsButton = textElement('button', 'directions-btn', 'Directions');
    directionsButton.type = 'button';
    directionsButton.addEventListener('click', () => {
      const url = directionUrl(bag);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });

    actions.append(pickupButton, directionsButton);
    card.append(bagMain, actions);
    bagList.appendChild(card);
  }
}

function renderGps() {
  if (!currentLocation) {
    gpsStatus.textContent = 'Waiting for location';
    gpsDetail.textContent = 'Allow precise location when asked.';
    gpsDot.className = 'status-dot warn';
    return;
  }

  const ageSec = Math.max(0, Math.round((Date.now() - currentLocation.timestamp) / 1000));
  if (locationFresh()) {
    gpsStatus.textContent = 'Ready';
    gpsDetail.textContent = `Accuracy about ${Math.round(currentLocation.accuracy)} m`;
    gpsDot.className = 'status-dot good';
  } else {
    gpsStatus.textContent = 'Waiting for fresh GPS';
    gpsDetail.textContent = `Accuracy ${Math.round(currentLocation.accuracy)} m, age ${ageSec} s`;
    gpsDot.className = 'status-dot warn';
  }
}

function renderWalk() {
  const active = !!state.activeWalk;
  walkStatus.textContent = active ? 'Active' : 'Not started';
  walkDot.className = active ? 'status-dot good' : 'status-dot';
  startWalkBtn.disabled = active;
  endWalkBtn.disabled = !active;
  dropBagBtn.disabled = !active || !locationFresh();
}

function initMap() {
  if (!window.maplibregl) {
    el('mapFallback').style.display = 'grid';
    return;
  }

  try {
    maplibregl.setWorkerUrl('vendor/maplibre-gl-csp-worker.js');
    map = new maplibregl.Map({
      container: 'map',
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [14.42, 50.08],
      zoom: 11,
      attributionControl: true
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', updateMap);
    map.on('error', () => {
      // Map errors should not break the bag-tracking UI.
    });
  } catch (_) {
    el('mapFallback').style.display = 'grid';
  }
}

function makeMarkerClass(className) {
  const node = document.createElement('div');
  node.className = `marker ${className}`;
  return node;
}

function updateMap() {
  if (!map) return;

  if (userMarker) {
    userMarker.remove();
    userMarker = null;
  }
  bagMarkers.forEach(marker => marker.remove());
  bagMarkers = [];

  if (currentLocation) {
    userMarker = new maplibregl.Marker({ element: makeMarkerClass('user') })
      .setLngLat([currentLocation.lon, currentLocation.lat])
      .addTo(map);
  }

  for (const bag of state.bags.filter(b => !b.pickedAt)) {
    const marker = new maplibregl.Marker({
      element: makeMarkerClass(bagIsForgotten(bag) ? 'forgotten' : 'bag')
    })
      .setLngLat([bag.lon, bag.lat])
      .addTo(map);
    bagMarkers.push(marker);
  }
}

function centerMap() {
  if (!map || !currentLocation) return;
  map.easeTo({ center: [currentLocation.lon, currentLocation.lat], zoom: 16, duration: 450 });
}

async function enableCompass() {
  if (!('DeviceOrientationEvent' in window)) {
    showToast('Compass is not available on this device');
    return;
  }

  try {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const result = await DeviceOrientationEvent.requestPermission();
      if (result !== 'granted') throw new Error('not granted');
    }

    window.addEventListener('deviceorientation', event => {
      let heading = null;
      if (typeof event.webkitCompassHeading === 'number') heading = event.webkitCompassHeading;
      else if (typeof event.alpha === 'number') heading = (360 - event.alpha) % 360;
      if (heading != null && Number.isFinite(heading)) {
        compassHeading = heading;
        renderBags();
      }
    }, true);

    compassBtn.textContent = 'Compass enabled';
    compassBtn.disabled = true;
    showToast('Compass enabled');
  } catch (_) {
    showToast('Compass permission was not granted');
  }
}

function render() {
  renderWalk();
  renderGps();
  renderBags();
  updateMap();
}

startWalkBtn.addEventListener('click', startWalk);
endWalkBtn.addEventListener('click', endWalk);
dropBagBtn.addEventListener('click', dropBag);
compassBtn.addEventListener('click', enableCompass);
centerMapBtn.addEventListener('click', centerMap);
clearDataBtn.addEventListener('click', clearData);
saveSettingsBtn.addEventListener('click', saveReminderSettings);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') startLocationWatch();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' });
      registration.update().catch(() => {});
    } catch (_) {
      // The app still works online without a service worker.
    }
  });
}

window.addEventListener('load', () => {
  renderSettings();
  initMap();
  startLocationWatch();
  render();
  setInterval(render, 1000);
});

