/** Bridge for Capacitor native Geolocation & LocalNotifications with web fallbacks. */

const CHANNEL_ID = 'janynda-nearby';
let channelReady = false;

function getGeoPlugin() {
  return window.Capacitor?.Plugins?.Geolocation || null;
}

function getNotifPlugin() {
  return window.Capacitor?.Plugins?.LocalNotifications || null;
}

async function ensureAndroidChannel(notifPlugin) {
  if (channelReady || !notifPlugin?.createChannel) return channelReady;
  try {
    await notifPlugin.createChannel({
      id: CHANNEL_ID,
      name: 'Просьбы и чаты соседей',
      description: 'Мгновенные уведомления от соседей рядом',
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    channelReady = true;
  } catch {
    channelReady = false;
  }
  return channelReady;
}

/** Request location permission and return { lat, lng }. */
export async function requestCurrentLocation() {
  const geoPlugin = getGeoPlugin();
  if (geoPlugin) {
    const perms = await geoPlugin.requestPermissions({ permissions: ['location'] });
    const granted = perms?.location === 'granted' || perms?.coarseLocation === 'granted';
    if (!granted) {
      throw new Error('Разрешение на геолокацию не выдано. Включите доступ к геопозиции в настройках.');
    }
    const pos = await geoPlugin.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 12000,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
    };
  }

  if (!('geolocation' in navigator)) {
    throw new Error('Геолокация не поддерживается на этом устройстве');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        if (err.code === 1) {
          reject(new Error('Доступ к геолокации запрещён. Разрешите доступ к карте или выберите точку вручную.'));
        } else {
          reject(new Error('Не удалось определить координаты. Выберите точку на карте вручную.'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

/** Request OS notification permission (Android 13+ / Web Notification API) and setup channel. */
export async function requestNotificationPermission() {
  const notifPlugin = getNotifPlugin();
  if (notifPlugin) {
    try {
      await ensureAndroidChannel(notifPlugin);
      const res = await notifPlugin.requestPermissions();
      return res?.display === 'granted';
    } catch {
      return false;
    }
  }
  if ('Notification' in window && Notification.permission === 'default') {
    try {
      const res = await Notification.requestPermission();
      return res === 'granted';
    } catch {
      return false;
    }
  }
  return 'Notification' in window && Notification.permission === 'granted';
}

/** Show an immediate OS notification without AlarmManager scheduling delay. */
export async function showSystemNotification({ id, title, body }) {
  const notifPlugin = getNotifPlugin();
  if (notifPlugin) {
    try {
      let perms = await notifPlugin.checkPermissions();
      if (perms?.display !== 'granted') {
        perms = await notifPlugin.requestPermissions();
      }
      if (perms?.display !== 'granted') return;

      const hasChannel = await ensureAndroidChannel(notifPlugin);
      const numericId = (Math.abs(
        String(id || Date.now())
          .split('')
          .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
      ) % 2_000_000_000) || 1;

      await notifPlugin.schedule({
        notifications: [
          {
            id: numericId,
            title,
            body,
            ...(hasChannel ? { channelId: CHANNEL_ID } : {}),
          },
        ],
      });
      return;
    } catch {
      // Fall through silently if plugin schedule fails.
    }
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/icon.svg' });
    } catch {
      // Some mobile browsers require ServiceWorkerRegistration for Notification.
    }
  }
}
