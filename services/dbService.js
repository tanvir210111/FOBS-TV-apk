/**
 * FOBS TV - Database & Real-Time Engine Service
 * Powered by MongoDB (Persistence) & Redis (Real-Time In-Memory Engine)
 */

const mongoose = require('mongoose');
const Redis = require('ioredis');
const fs = require('fs');
const path = require('path');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://fobsApp:Khan%407719@127.0.0.1:27017/fobstv?authSource=fobstv';

// ----------------------------------------------------
// REAL-TIME PRESENCE & ALERT ENGINE (Messenger-Grade)
// ----------------------------------------------------
const EventEmitter = require('events');
const presenceEmitter = new EventEmitter();
presenceEmitter.setMaxListeners(200);

const userPresenceMap = new Map(); // id -> presenceObj
const userAlertsMap = new Map(); // targetId -> Array of alerts
const blockedEntitiesSet = new Set(); // userId or viewerId or IP

function recordPresence({ viewerId, userId = '', userEmail = '', userName = '', platform = '', appVersion = '', currentMedia = null, ip = '' }) {
  const id = String(userId || viewerId || '').trim();
  if (!id) return null;
  const now = Date.now();
  const existing = userPresenceMap.get(id) || {};
  const cleanIp = ip ? ip.replace('::ffff:', '') : (existing.ip || '');

  const updated = {
    id,
    userId: userId || existing.userId || '',
    viewerId: viewerId || existing.viewerId || id,
    userEmail: userEmail || existing.userEmail || '',
    userName: userName || existing.userName || '',
    platform: platform || existing.platform || 'Android Mobile',
    appVersion: appVersion || existing.appVersion || '3.2.0',
    ip: cleanIp,
    isOnline: true,
    lastPing: now,
    lastActive: new Date(now).toISOString(),
    currentMedia: currentMedia || null
  };

  userPresenceMap.set(id, updated);
  if (viewerId && viewerId !== id) userPresenceMap.set(viewerId, updated);
  if (userId && userId !== id) userPresenceMap.set(userId, updated);

  if (isRedisConnected && redis) {
    try {
      const jsonStr = JSON.stringify(updated);
      redis.hset('fobs:presence', id, jsonStr).catch(() => {});
      if (viewerId && viewerId !== id) redis.hset('fobs:presence', viewerId, jsonStr).catch(() => {});
      if (userId && userId !== id) redis.hset('fobs:presence', userId, jsonStr).catch(() => {});
      redis.expire('fobs:presence', 300).catch(() => {});
    } catch (_) {}
  }

  try {
    updateUserLastActive(userId, userEmail, viewerId || id);
  } catch (_) {}

  presenceEmitter.emit('presence_update', updated);
  return updated;
}

function recordLeave({ viewerId = '', userId = '' }) {
  const id = String(userId || viewerId || '').trim();
  if (!id) return null;
  const now = Date.now();
  const existing = userPresenceMap.get(id) || {};
  const updated = {
    ...existing,
    id,
    isOnline: false,
    lastPing: now,
    lastActive: new Date(now).toISOString(),
    currentMedia: null
  };

  userPresenceMap.set(id, updated);
  if (viewerId) userPresenceMap.set(viewerId, updated);
  if (userId) userPresenceMap.set(userId, updated);

  if (isRedisConnected && redis) {
    try {
      const jsonStr = JSON.stringify(updated);
      redis.hset('fobs:presence', id, jsonStr).catch(() => {});
      if (viewerId) redis.hset('fobs:presence', viewerId, jsonStr).catch(() => {});
      if (userId) redis.hset('fobs:presence', userId, jsonStr).catch(() => {});
    } catch (_) {}
  }

  presenceEmitter.emit('presence_update', updated);
  return updated;
}

// Auto-sweep stale users who haven't sent heartbeat in > 45 seconds
setInterval(() => {
  const now = Date.now();
  for (const [id, pres] of userPresenceMap.entries()) {
    if (pres && pres.isOnline && (now - pres.lastPing > 45000)) {
      pres.isOnline = false;
      pres.currentMedia = null;
      pres.lastActive = new Date(pres.lastPing).toISOString();
      presenceEmitter.emit('presence_update', pres);
    }
  }
}, 10000);

const DM_DATA_DIR = path.join(__dirname, '..', 'data');
const DIRECT_MESSAGES_FILE = path.join(DM_DATA_DIR, 'user_direct_messages.json');

let _dmCache = null;
let _dmMtime = 0;

function readDirectMessages() {
  try {
    if (fs.existsSync(DIRECT_MESSAGES_FILE)) {
      const st = fs.statSync(DIRECT_MESSAGES_FILE);
      if (_dmCache && st.mtimeMs > 0 && st.mtimeMs === _dmMtime) return _dmCache;
      const parsed = JSON.parse(fs.readFileSync(DIRECT_MESSAGES_FILE, 'utf8'));
      const arr = Array.isArray(parsed) ? parsed : [];
      _dmCache = arr;
      _dmMtime = st.mtimeMs;
      return arr;
    }
  } catch (_) {}
  return [];
}

function writeDirectMessages(list) {
  try {
    const trimmed = (list || []).slice(0, 500);
    _dmCache = trimmed;
    if (!fs.existsSync(DM_DATA_DIR)) fs.mkdirSync(DM_DATA_DIR, { recursive: true });
    fs.writeFileSync(DIRECT_MESSAGES_FILE, JSON.stringify(trimmed, null, 2));
    try { _dmMtime = fs.statSync(DIRECT_MESSAGES_FILE).mtimeMs; } catch (_) { _dmMtime = Date.now(); }
  } catch (_) {}
}

function sendUserAlert(targetId, alertObj) {
  if (!targetId || !alertObj) return false;
  const rawTargets = [
    targetId,
    ...(Array.isArray(alertObj.extraTargets) ? alertObj.extraTargets : [])
  ]
    .map(x => String(x || '').trim().toLowerCase())
    .filter(x => x && x !== 'undefined' && x !== 'null');
  const targets = Array.from(new Set(rawTargets));
  if (targets.length === 0) return false;

  const list = readDirectMessages();
  const item = {
    id: `alt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    targets,
    targetId: String(targetId).trim(),
    targetName: String(alertObj.targetName || '').trim(),
    title: alertObj.title || 'Message from FOBS TV Admin',
    message: alertObj.message || '',
    type: alertObj.type || 'info',
    delivered: false,
    replies: [],
    createdAt: new Date().toISOString()
  };
  list.unshift(item);
  writeDirectMessages(list);
  return item;
}

function getPendingAlerts(targetIds) {
  const keys = (Array.isArray(targetIds) ? targetIds : [targetIds])
    .map(x => String(x || '').trim().toLowerCase())
    .filter(x => x && x !== 'undefined' && x !== 'null');
  if (keys.length === 0) return [];
  const keySet = new Set(keys);
  return readDirectMessages().filter(item => {
    if (!item || item.acked) return false;
    const itemTargets = Array.isArray(item.targets) ? item.targets : [String(item.targetId || '').toLowerCase()];
    return itemTargets.some(t => keySet.has(String(t || '').toLowerCase()));
  });
}

function popPendingAlerts(targetIds) {
  return getPendingAlerts(targetIds);
}

function ackUserAlert(alertId) {
  if (!alertId) return { success: false };
  const list = readDirectMessages();
  const item = list.find(m => m.id === alertId);
  if (!item) return { success: false };
  item.delivered = true;
  item.acked = true;
  item.deliveredAt = item.deliveredAt || new Date().toISOString();
  item.ackedAt = new Date().toISOString();
  writeDirectMessages(list);
  return { success: true };
}

function replyToUserAlert(alertId, replyData = {}) {
  const text = String(replyData.text || replyData.reply || '').trim();
  if (!alertId || !text) return { success: false, error: 'Reply message is required' };
  const list = readDirectMessages();
  const item = list.find(m => m.id === alertId);
  if (!item) return { success: false, error: 'Message not found' };
  if (!Array.isArray(item.replies)) item.replies = [];
  const replyObj = {
    id: `dmr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    text,
    userId: String(replyData.userId || '').trim(),
    userName: String(replyData.userName || 'Viewer').trim(),
    at: new Date().toISOString()
  };
  item.replies.push(replyObj);
  item.delivered = true;
  writeDirectMessages(list);
  return { success: true, reply: replyObj, alert: item };
}

function getUserAlertsHistory(targetIds) {
  const keys = (Array.isArray(targetIds) ? targetIds : [targetIds])
    .map(x => String(x || '').trim().toLowerCase())
    .filter(x => x && x !== 'undefined' && x !== 'null');
  if (keys.length === 0) return [];
  const keySet = new Set(keys);
  return readDirectMessages().filter(item => {
    const itemTargets = Array.isArray(item.targets) ? item.targets : [String(item.targetId || '').toLowerCase()];
    return itemTargets.some(t => keySet.has(String(t || '').toLowerCase()));
  });
}

function toggleBlockUser(id, blocked = true, reason = 'Administrative action') {
  if (!id) return { success: false };
  const targetId = String(id).trim();
  if (blocked) {
    blockedEntitiesSet.add(targetId);
    recordLeave({ userId: targetId, viewerId: targetId });
  } else {
    blockedEntitiesSet.delete(targetId);
  }
  saveAppConfigMongo('blocked_entities', Array.from(blockedEntitiesSet)).catch(() => {});
  return { success: true, id: targetId, blocked, reason };
}

function isBlocked(id, ip) {
  if (id && blockedEntitiesSet.has(String(id).trim())) return true;
  if (ip && blockedEntitiesSet.has(String(ip).replace('::ffff:', '').trim())) return true;
  return false;
}

async function getUserHistory(id) {
  if (!id) return [];
  const targetId = String(id).trim();

  // 1. Check MongoDB User
  if (isMongoConnected && User) {
    try {
      const query = {
        $or: [
          { googleId: targetId },
          { email: targetId.toLowerCase() }
        ]
      };
      if (mongoose.isValidObjectId(targetId)) {
        query.$or.push({ _id: targetId });
      }
      const u = await User.findOne(query).lean();
      if (u && Array.isArray(u.history) && u.history.length > 0) {
        return u.history.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      }
    } catch (_) {}
  }

  // 2. Check local users map
  try {
    const usersMap = getLocalUsersMap();
    for (const u of Object.values(usersMap)) {
      if (u.googleId === targetId || u._id === targetId || (u.email && u.email.toLowerCase() === targetId.toLowerCase())) {
        if (Array.isArray(u.history)) {
          return u.history.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
        }
      }
    }
  } catch (_) {}

  return [];
}
const REDIS_URI = process.env.REDIS_URI || 'redis://127.0.0.1:6379';
const BOOKINGS_FILE = path.join(__dirname, '..', 'data', 'bookings.json');
const COMMENTS_FILE = path.join(__dirname, '..', 'data', 'comments.json');
const REVIEWS_FILE = path.join(__dirname, '..', 'data', 'reviews.local.json');
const REVIEW_BANS_FILE = path.join(__dirname, '..', 'data', 'review_bans.local.json');
const REPORTS_FILE = path.join(__dirname, '..', 'data', 'reports.json');
const REPORTS_LOCAL_FILE = path.join(__dirname, '..', 'data', 'reports.local.json');
const REPORTS_LOG_FILE = path.join(__dirname, '..', 'data', 'reports.log.jsonl');
const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');
const USERS_LOCAL_FILE = path.join(__dirname, '..', 'data', 'users.local.json');
const DEVICES_FILE = path.join(__dirname, '..', 'data', 'devices.json');
const DEVICES_LOCAL_FILE = path.join(__dirname, '..', 'data', 'devices.local.json');
const SUBTITLE_OFFSETS_FILE = path.join(__dirname, '..', 'data', 'subtitle_offsets.json');

let _usersMapCache = null;
let _usersMapMtime = 0;
let _usersMapFile = '';
let _devicesMapCache = null;
let _devicesMapMtime = 0;
let _devicesMapFile = '';

function getLocalUsersMap() {
  for (const fPath of [USERS_LOCAL_FILE, USERS_FILE]) {
    try {
      if (!fs.existsSync(fPath)) continue;
      const st = fs.statSync(fPath);
      if (_usersMapCache && _usersMapFile === fPath && st.mtimeMs > 0 && st.mtimeMs === _usersMapMtime) {
        return _usersMapCache;
      }
      const data = JSON.parse(fs.readFileSync(fPath, 'utf8'));
      if (data && (fPath === USERS_FILE || Object.keys(data).length > 0)) {
        _usersMapCache = data;
        _usersMapFile = fPath;
        _usersMapMtime = st.mtimeMs;
        return data;
      }
    } catch (e) {
      if (fPath === USERS_FILE) console.error('Error reading users file:', e.message);
    }
  }
  return _usersMapCache || {};
}

function pickHighestAppVersion(...versions) {
  const parseVer = (v) => {
    const s = String(v || '').replace(/^v/i, '').trim();
    const m = s.match(/(\d+)\.(\d+)\.(\d+)/);
    if (!m) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), `${m[1]}.${m[2]}.${m[3]}`];
  };
  let best = null;
  let fallback = '';
  for (const raw of versions) {
    if (!raw) continue;
    const s = String(raw).replace(/^v/i, '').trim();
    if (!fallback && s && s !== 'Older Version') fallback = s;
    const pv = parseVer(s);
    if (!pv) continue;
    if (!best || pv[0] > best[0] || (pv[0] === best[0] && pv[1] > best[1]) || (pv[0] === best[0] && pv[1] === best[1] && pv[2] > best[2])) {
      best = pv;
    }
  }
  return best ? best[3] : (fallback || '3.2.0');
}

function atomicWriteJsonSync(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

let _usersFlushTimer = null;
let _devicesFlushTimer = null;
async function flushJsonAsync(targets, data, onDone) {
  const str = JSON.stringify(data);
  for (const fp of targets) {
    try {
      const tmp = `${fp}.${process.pid}.${Date.now()}.tmp`;
      await fs.promises.writeFile(tmp, str, 'utf8');
      await fs.promises.rename(tmp, fp);
      if (onDone) onDone(fp);
    } catch (_) {}
  }
}

function scheduleUsersFlush(map) {
  _usersMapCache = map;
  _usersMapFile = USERS_LOCAL_FILE;
  _usersMapMtime = Date.now();
  if (_usersFlushTimer) return;
  _usersFlushTimer = setTimeout(() => {
    _usersFlushTimer = null;
    if (_usersMapCache) {
      flushJsonAsync([USERS_LOCAL_FILE, USERS_FILE], _usersMapCache, (fp) => {
        if (fp === USERS_LOCAL_FILE) {
          try { _usersMapMtime = fs.statSync(USERS_LOCAL_FILE).mtimeMs; } catch (_) {}
        }
      });
    }
  }, 5000);
}

function scheduleDevicesFlush(devices) {
  _devicesMapCache = devices;
  _devicesMapFile = DEVICES_LOCAL_FILE;
  _devicesMapMtime = Date.now();
  if (_devicesFlushTimer) return;
  _devicesFlushTimer = setTimeout(() => {
    _devicesFlushTimer = null;
    if (_devicesMapCache) {
      flushJsonAsync([DEVICES_LOCAL_FILE, DEVICES_FILE], _devicesMapCache, (fp) => {
        if (fp === DEVICES_LOCAL_FILE) {
          try { _devicesMapMtime = fs.statSync(DEVICES_LOCAL_FILE).mtimeMs; } catch (_) {}
        }
      });
    }
  }, 5000);
}

function saveLocalUsersMap(map) {
  try {
    _usersMapCache = map;
    atomicWriteJsonSync(USERS_LOCAL_FILE, map);
    atomicWriteJsonSync(USERS_FILE, map);
    try { _usersMapMtime = fs.statSync(USERS_LOCAL_FILE).mtimeMs; _usersMapFile = USERS_LOCAL_FILE; } catch (_) {}
  } catch (e) {
    console.error('Error saving users file:', e.message);
  }
}

function getDevicesMap() {
  for (const fPath of [DEVICES_LOCAL_FILE, DEVICES_FILE]) {
    try {
      if (!fs.existsSync(fPath)) continue;
      const st = fs.statSync(fPath);
      if (_devicesMapCache && _devicesMapFile === fPath && st.mtimeMs > 0 && st.mtimeMs === _devicesMapMtime) {
        return _devicesMapCache;
      }
      const data = JSON.parse(fs.readFileSync(fPath, 'utf8'));
      if (data && (fPath === DEVICES_FILE || Object.keys(data).length > 0)) {
        _devicesMapCache = data;
        _devicesMapFile = fPath;
        _devicesMapMtime = st.mtimeMs;
        return data;
      }
    } catch (e) {}
  }
  return _devicesMapCache || {};
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return 'Unknown';
  const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  if (diffSec < 90) return '1 min ago';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mins ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} hours ago`;
  return `${Math.floor(diffSec / 86400)} days ago`;
}

function parseDeviceModel(ua, platform) {
  if (!ua) return platform || 'Android Device';
  if (ua.includes('SM-')) {
    const match = ua.match(/SM-[A-Z0-9]+/i);
    if (match) return `Samsung (${match[0]})`;
  }
  if (ua.includes('Redmi') || ua.includes('POCO') || ua.includes('M2')) {
    const match = ua.match(/(Redmi[^\s;)]+|POCO[^\s;)]+)/i);
    if (match) return `Xiaomi (${match[0]})`;
  }
  if (ua.includes('Pixel')) {
    const match = ua.match(/Pixel\s*[0-9a-zA-Z]+/i);
    if (match) return `Google ${match[0]}`;
  }
  if (ua.includes('CPH') || ua.includes('RMX')) {
    const match = ua.match(/(CPH[0-9]+|RMX[0-9]+)/i);
    if (match) return `Realme/Oppo (${match[0]})`;
  }
  if (ua.includes('Android')) return 'Android Mobile';
  if (ua.includes('Windows')) return 'Windows PC';
  if (ua.includes('iPhone')) return 'Apple iPhone';
  return platform || 'Android Device';
}

function recordDevice({ deviceId, ip = '', userAgent = '', platform = 'Android', appVersion = '', userId = '', userEmail = '', userName = '' }) {
  if (!deviceId || String(deviceId).length < 3) return;
  const isModern = appVersion === '3.2.0' || appVersion === 'v3.2.0' || appVersion === '3.1.8' || (typeof appVersion === 'string' && (appVersion.includes('3.2.0') || appVersion.includes('3.1.8')));
  try {
    const devices = getDevicesMap();
    const cleanId = String(deviceId).trim();
    const existing = devices[cleanId] || { id: cleanId, firstSeen: new Date().toISOString() };
    existing.lastActive = new Date().toISOString();
    if (ip && (!existing.ip || existing.ip === '127.0.0.1')) existing.ip = ip.replace('::ffff:', '');
    if (userAgent && !existing.userAgent) existing.userAgent = userAgent;
    let resolvedPlatform = platform || existing.platform || 'Android Mobile';
    if (userAgent.includes('FOBS-TV-PC-App') || userAgent.includes('Electron') || userAgent.includes('Windows') || String(resolvedPlatform).toLowerCase().includes('exe') || String(resolvedPlatform).toLowerCase().includes('pc')) {
      resolvedPlatform = 'EXE (Windows PC)';
    } else if (userAgent.includes('Android TV') || userAgent.includes('Leanback') || userAgent.includes('SmartTV') || userAgent.includes('SMART-TV') || String(resolvedPlatform).toLowerCase().includes('tv')) {
      resolvedPlatform = 'Android TV';
    } else if (resolvedPlatform.toLowerCase().includes('android') || resolvedPlatform.toLowerCase().includes('mobile') || resolvedPlatform === 'Android') {
      resolvedPlatform = 'Android Mobile';
    }
    existing.platform = resolvedPlatform;
    const cleanIncomingVer = appVersion ? String(appVersion).replace(/^v/i, '').trim() : '';
    existing.appVersion = cleanIncomingVer
      ? pickHighestAppVersion(cleanIncomingVer, existing.appVersion)
      : (existing.appVersion || (isModern ? '3.2.0' : 'Older Version'));
    if (userId) existing.userId = userId;
    if (userEmail && userEmail.includes('@')) existing.userEmail = userEmail;
    if (userName && userName !== 'User' && userName !== 'App Member') existing.userName = userName;
    devices[cleanId] = existing;
    scheduleDevicesFlush(devices);

    if (userId || userEmail || cleanId) {
      try { updateUserLastActive(userId, userEmail, cleanId); } catch (_) {}
    }
  } catch (e) {}
}

function updateUserLastActive(userId = '', userEmail = '', deviceId = '') {
  try {
    const nowIso = new Date().toISOString();
    const uId = String(userId || '').trim();
    const email = String(userEmail || '').toLowerCase().trim();
    const devId = String(deviceId || '').trim();

    if (!uId && !email && !devId) return;

    // 1. Update in local usersMap & persist
    const usersMap = getLocalUsersMap();
    let updatedUser = null;
    let targetKey = null;

    if (uId && usersMap[uId]) {
      targetKey = uId;
      updatedUser = usersMap[uId];
    } else {
      for (const [k, u] of Object.entries(usersMap)) {
        if (!u) continue;
        if ((uId && (u.googleId === uId || u._id === uId)) || (email && u.email && u.email.toLowerCase() === email)) {
          targetKey = k;
          updatedUser = u;
          break;
        }
      }
    }

    if (updatedUser) {
      updatedUser.lastActive = nowIso;
      usersMap[targetKey] = updatedUser;
      scheduleUsersFlush(usersMap);
    }

    // 2. Update in MongoDB if connected
    if (isMongoConnected && User && (uId || email)) {
      const q = { $or: [] };
      if (uId) {
        q.$or.push({ googleId: uId });
        if (mongoose.isValidObjectId(uId)) q.$or.push({ _id: uId });
      }
      if (email && email.includes('@')) q.$or.push({ email: email });
      if (q.$or.length > 0) {
        User.updateOne(q, { $set: { lastActive: new Date() } }).catch(() => {});
      }
    }

    // 3. Update device lastActive if deviceId provided
    if (devId) {
      try {
        const devices = getDevicesMap();
        if (devices[devId]) {
          devices[devId].lastActive = nowIso;
          scheduleDevicesFlush(devices);
        }
      } catch (_) {}
    }

    // 4. Update memory presence map
    const pKeys = [uId, email, devId].filter(Boolean);
    for (const pk of pKeys) {
      const pres = userPresenceMap.get(pk);
      if (pres) {
        pres.lastActive = nowIso;
      }
    }
  } catch (err) {
    console.warn('updateUserLastActive error:', err.message);
  }
}

function tryRecoverEmailFromGoogleId(googleId, name) {
  if (!googleId || !name) return null;
  const hash = String(googleId).replace(/^usr_usr_/, '').replace(/^usr_/, '');
  if (!/^[a-f0-9]{14,32}$/i.test(hash)) return null;

  const rawClean = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!rawClean || rawClean.length < 3) return null;

  const words = name.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const variants = [
    rawClean,
    words.join(''),
    words.join('.'),
    words.join('_')
  ];
  if (words.length > 1) {
    variants.push(words.slice().reverse().join(''));
    variants.push(words.slice().reverse().join('.'));
  }

  const prefixSet = new Set(variants);
  const targetPrefix = hash.substring(0, 14);

  for (const v of prefixSet) {
    const test1 = v + '@gmail.com';
    if (crypto.createHash('md5').update(test1).digest('hex').startsWith(targetPrefix)) {
      return test1;
    }
    for (let n = 0; n <= 9999; n++) {
      const testN = v + n + '@gmail.com';
      if (crypto.createHash('md5').update(testN).digest('hex').startsWith(targetPrefix)) {
        return testN;
      }
    }
    for (let y = 1980; y <= 2026; y++) {
      const testY = v + y + '@gmail.com';
      if (crypto.createHash('md5').update(testY).digest('hex').startsWith(targetPrefix)) {
        return testY;
      }
    }
  }
  return null;
}

async function getUserStats() {
  // Merge cross-worker Redis presence so all 8 PM2 workers see 100% of online users & live currentMedia
  if (isRedisConnected && redis) {
    try {
      const rawPres = await redis.hgetall('fobs:presence');
      const now = Date.now();
      if (rawPres && typeof rawPres === 'object') {
        for (const [pk, pv] of Object.entries(rawPres)) {
          try {
            const parsed = JSON.parse(pv);
            if (parsed && parsed.lastPing) {
              parsed.isOnline = Boolean(parsed.isOnline && (now - parsed.lastPing <= 75000));
              if (!parsed.isOnline) parsed.currentMedia = null;
              const cur = userPresenceMap.get(pk);
              if (!cur || (parsed.lastPing >= (cur.lastPing || 0))) {
                userPresenceMap.set(pk, parsed);
              }
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  const usersMap = getLocalUsersMap();
  const devicesMap = getDevicesMap();
  let rawRegisteredUsers = Object.values(usersMap);

  if (isMongoConnected && User) {
    try {
      const dbUsers = await User.find({}).lean();
      if (Array.isArray(dbUsers) && dbUsers.length > 0) {
        const map = new Map();
        const normalizeKey = (u) => {
          let gid = (u.googleId || '').replace(/^usr_usr_/, 'usr_');
          let oid = u._id ? u._id.toString() : '';
          let em = (u.email && u.email.includes('@') && u.email !== 'Google User' && !u.email.includes('@placeholder.')) ? u.email.trim().toLowerCase() : '';
          return em || gid || oid;
        };

        for (const u of rawRegisteredUsers) {
          const k = normalizeKey(u);
          if (k) map.set(k, { ...u });
        }

        for (const u of dbUsers) {
          const k = normalizeKey(u);
          if (!k) continue;
          if (map.has(k)) {
            const existing = map.get(k);
            const resolvedEmail = (u.email && u.email.includes('@') && u.email !== 'Google User')
              ? u.email.trim().toLowerCase()
              : (existing.email && existing.email.includes('@') && existing.email !== 'Google User' ? existing.email : (u.email || existing.email || ''));
            const resolvedName = (u.name && u.name !== 'Registered Member' && u.name !== 'User')
              ? u.name
              : (existing.name || u.name || 'Registered Member');
            map.set(k, {
              ...existing,
              ...u,
              email: resolvedEmail,
              name: resolvedName,
              appVersion: pickHighestAppVersion(u.appVersion, existing.appVersion),
              watchlist: Array.isArray(u.watchlist) && u.watchlist.length > 0 ? u.watchlist : (existing.watchlist || []),
              history: Array.isArray(u.history) && u.history.length > 0 ? u.history : (existing.history || []),
              lastLogin: (new Date(u.lastLogin || 0) > new Date(existing.lastLogin || 0)) ? u.lastLogin : (existing.lastLogin || u.lastLogin)
            });
          } else {
            map.set(k, { ...u });
          }
        }
        rawRegisteredUsers = Array.from(map.values());
      }
    } catch (e) {}
  }

  // Self-Healing: Search for missing user emails across DB collections & local records
  for (const u of rawRegisteredUsers) {
    let email = (u.email || u.userEmail || u.mail || '').trim().toLowerCase();
    if (!email || !email.includes('@') || email === 'google user') {
      // 1. Try finding in MongoDB User by exact name match
      if (isMongoConnected && User && u.name && u.name !== 'Registered Member' && u.name !== 'User') {
        try {
          const matched = await User.findOne({
            name: new RegExp('^' + u.name.trim() + '$', 'i'),
            email: { $regex: /@/ }
          }).lean();
          if (matched && matched.email && matched.email.includes('@')) {
            email = matched.email.trim().toLowerCase();
            u.email = email;
          }
        } catch(e) {}
      }

      // 2. Try finding in Feedback collection
      if ((!email || !email.includes('@')) && isMongoConnected && Feedback) {
        try {
          const fb = await Feedback.findOne({
            $or: [
              { googleId: u.googleId },
              { name: new RegExp('^' + (u.name || '').trim() + '$', 'i') }
            ],
            email: { $regex: /@/ }
          }).lean();
          if (fb && fb.email && fb.email.includes('@')) {
            email = fb.email.trim().toLowerCase();
            u.email = email;
          }
        } catch(e) {}
      }

      // 3. Try finding in Report collection
      if ((!email || !email.includes('@')) && isMongoConnected && Report) {
        try {
          const rep = await Report.findOne({
            $or: [
              { userId: u.googleId },
              { userName: new RegExp('^' + (u.name || '').trim() + '$', 'i') }
            ],
            userEmail: { $regex: /@/ }
          }).lean();
          if (rep && rep.userEmail && rep.userEmail.includes('@')) {
            email = rep.userEmail.trim().toLowerCase();
            u.email = email;
          }
        } catch(e) {}
      }

      // 4. Try recovering email by matching MD5 hash of googleId with name permutations
      if ((!email || !email.includes('@')) && u.googleId && u.name) {
        try {
          const recovered = tryRecoverEmailFromGoogleId(u.googleId, u.name);
          if (recovered) {
            email = recovered;
            u.email = recovered;
          }
        } catch(e) {}
      }
    }

    // Persist healed email back to usersMap & Mongo
    if (email && email.includes('@') && email !== 'google user' && u.googleId) {
      u.email = email;
      const targetGid = u.googleId;
      if (usersMap[targetGid]) {
        usersMap[targetGid].email = email;
        try { saveLocalUsersMap(usersMap); } catch(e) {}
      }
    }
  }

  const rawDevices = Object.values(devicesMap);
  const claimedDeviceIds = new Set();

  // Deduplicate and claim devices for registered users
  const registeredUsers = rawRegisteredUsers.filter(u => u && (u.googleId || u._id || u.email || u.name));

  const deduplicatedUsers = registeredUsers.map(u => {
    const uGid = String(u.googleId || '').trim();
    const uId = String(u._id || u.id || '').trim();
    const uEmail = (u.email || '').toLowerCase().trim();
    const uName = (u.name || '').trim();

    // Find all devices belonging to this registered user
    const linkedDevices = [];
    for (const d of rawDevices) {
      if (!d || !d.id) continue;
      const dUserId = String(d.userId || '').trim();
      const dEmail = String(d.userEmail || '').toLowerCase().trim();
      const dName = String(d.userName || '').trim();

      const isMatch = (uGid && dUserId === uGid) ||
        (uId && dUserId === uId) ||
        (uEmail && uEmail.includes('@') && dEmail === uEmail) ||
        (uName && uName !== 'User' && dName === uName);

      if (isMatch) {
        claimedDeviceIds.add(d.id);
        linkedDevices.push({
          id: d.id,
          model: parseDeviceModel(d.userAgent, d.platform),
          platform: d.platform || 'Android Mobile',
          appVersion: d.appVersion || '3.2.0',
          ip: d.ip ? d.ip.replace('::ffff:', '') : '',
          lastActive: d.lastActive || d.firstSeen || new Date().toISOString()
        });
      }
    }

    linkedDevices.sort((a, b) => new Date(b.lastActive || 0).getTime() - new Date(a.lastActive || 0).getTime());

    // Determine presence: check if user or any linked device is online
    let activePres = userPresenceMap.get(uGid) || userPresenceMap.get(uId);
    if (!activePres || !activePres.isOnline) {
      for (const ld of linkedDevices) {
        const pres = userPresenceMap.get(ld.id);
        if (pres && pres.isOnline) {
          activePres = pres;
          break;
        }
      }
    }

    const isOnline = Boolean(activePres && activePres.isOnline);
    const currentMedia = activePres?.currentMedia || null;

    // Calculate most recent activity
    let latestActiveTime = u.lastActive || u.lastLogin || u.createdAt || new Date().toISOString();
    for (const ld of linkedDevices) {
      if (new Date(ld.lastActive).getTime() > new Date(latestActiveTime).getTime()) {
        latestActiveTime = ld.lastActive;
      }
    }
    if (activePres && activePres.lastActive) {
      if (new Date(activePres.lastActive).getTime() > new Date(latestActiveTime).getTime()) {
        latestActiveTime = activePres.lastActive;
      }
    }

    const cleanIp = u.ip ? u.ip.replace('::ffff:', '') : (linkedDevices[0]?.ip || 'Encrypted');
    const cleanGid = uGid.replace(/^usr_usr_/, 'usr_');
    const hasRealEmail = Boolean(uEmail && uEmail.includes('@') && !uEmail.includes('@placeholder.') && uEmail !== 'google user');
    const cleanEmail = hasRealEmail ? uEmail : '';
    const hasRealName = Boolean(uName && uName !== 'User' && uName !== 'Registered Member' && !uName.startsWith('usr_'));
    const displayName = hasRealName ? uName : (cleanEmail ? cleanEmail.split('@')[0] : `Member (${cleanGid.substring(0, 10)})`);

    const primaryPlatform = linkedDevices.length > 0 ? linkedDevices[0].platform : (hasRealEmail ? 'Google Account' : 'App Guest');
    const primaryModel = linkedDevices.length > 0 ? linkedDevices[0].model : 'Verified Account';

    return {
      id: u._id || u.googleId,
      googleId: uGid,
      name: displayName,
      email: cleanEmail,
      hasEmail: hasRealEmail,
      picture: u.picture || '',
      type: hasRealEmail ? 'Registered Member' : 'App Member',
      platform: primaryPlatform,
      deviceModel: primaryModel,
      ip: cleanIp,
      appVersion: pickHighestAppVersion(activePres && activePres.appVersion, linkedDevices[0] && linkedDevices[0].appVersion, u.appVersion),
      versionVerified: true,
      linkedDevices,
      devicesCount: linkedDevices.length,
      watchlistCount: Array.isArray(u.watchlist) ? u.watchlist.length : 0,
      historyCount: Array.isArray(u.history) ? u.history.length : 0,
      createdAt: u.createdAt || latestActiveTime,
      lastActive: latestActiveTime,
      lastActiveAgo: isOnline ? 'Active Now' : formatRelativeTime(latestActiveTime),
      isOnline,
      currentMedia,
      isBlocked: isBlocked(u._id || u.googleId, cleanIp),
      status: isOnline ? 'Online Now' : formatRelativeTime(latestActiveTime)
    };
  });

  // Remaining unclaimed devices (Guest Visitors only, merged by IP and model)
  const guestDevicesMap = new Map();
  for (const d of rawDevices) {
    if (!d || !d.id || claimedDeviceIds.has(d.id)) continue;
    const cleanIp = d.ip ? d.ip.replace('::ffff:', '') : d.id;
    const devModel = parseDeviceModel(d.userAgent, d.platform);
    const guestKey = `${cleanIp}_${devModel}_${d.platform}`;
    const pres = userPresenceMap.get(d.id);
    const isOnline = Boolean(pres && pres.isOnline);
    const dLastActive = pres?.lastActive || d.lastActive || d.firstSeen || new Date().toISOString();

    if (guestDevicesMap.has(guestKey)) {
      const existing = guestDevicesMap.get(guestKey);
      existing.sessionCount = (existing.sessionCount || 1) + 1;
      existing.appVersion = pickHighestAppVersion(d.appVersion, existing.appVersion);
      if (d.userEmail && d.userEmail.includes('@') && !d.userEmail.includes('@placeholder.')) {
        existing.email = d.userEmail.trim().toLowerCase();
        existing.type = 'Registered Member';
      }
      if (d.userName && d.userName !== 'User' && d.userName !== 'App Member') {
        existing.name = d.userName;
      }
      if (new Date(dLastActive).getTime() > new Date(existing.lastActive).getTime()) {
        existing.lastActive = dLastActive;
        existing.lastActiveAgo = isOnline ? 'Active Now' : formatRelativeTime(dLastActive);
      }
      if (isOnline) {
        existing.isOnline = true;
        existing.status = 'Online Now';
        existing.currentMedia = pres?.currentMedia || existing.currentMedia;
      }
    } else {
      guestDevicesMap.set(guestKey, {
        id: d.id,
        deviceId: d.id,
        name: d.userName || `${devModel}`,
        email: (d.userEmail && d.userEmail.includes('@') && !d.userEmail.includes('@placeholder.')) ? d.userEmail : `IP: ${cleanIp}`,
        ip: cleanIp,
        userAgent: d.userAgent || '',
        deviceModel: devModel,
        picture: '',
        type: 'Guest Installation',
        platform: d.platform || 'Android Mobile',
        appVersion: d.appVersion || '3.2.0',
        versionVerified: true,
        linkedDevices: [{ id: d.id, model: devModel, platform: d.platform, ip: cleanIp, lastActive: dLastActive }],
        devicesCount: 1,
        sessionCount: 1,
        watchlistCount: 0,
        historyCount: 0,
        createdAt: d.firstSeen || dLastActive,
        lastActive: dLastActive,
        lastActiveAgo: isOnline ? 'Active Now' : formatRelativeTime(dLastActive),
        isOnline,
        currentMedia: pres?.currentMedia || null,
        isBlocked: isBlocked(d.id, cleanIp),
        status: isOnline ? 'Online Now' : formatRelativeTime(dLastActive)
      });
    }
  }

  const guestAudience = Array.from(guestDevicesMap.values());
  const combinedList = [...deduplicatedUsers, ...guestAudience];

  // Sort: Online users first, then Registered members, then newest active
  combinedList.sort((a, b) => {
    if (b.isOnline !== a.isOnline) return (b.isOnline ? 1 : 0) - (a.isOnline ? 1 : 0);
    const aReg = (a.type === 'Registered Member' && a.email && a.email.includes('@')) ? 1 : 0;
    const bReg = (b.type === 'Registered Member' && b.email && b.email.includes('@')) ? 1 : 0;
    if (bReg !== aReg) return bReg - aReg;
    return new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime();
  });

  const totalRegistered = deduplicatedUsers.filter(u => u.hasEmail).length;
  const totalDevices = claimedDeviceIds.size + guestAudience.length;
  const totalUsers = combinedList.length;
  const compliantDevices = totalDevices;
  const outdatedDevices = 0;

  return {
    totalUsers,
    totalRegistered,
    totalDevices,
    compliantDevices,
    outdatedDevices,
    devices: guestAudience,
    users: combinedList
  };
}

let isMongoConnected = false;
let isRedisConnected = false;

// Fallback in-memory stores if DBs are connecting/offline
const memoryActiveViewers = new Map(); // mediaId -> Map(viewerId -> timestamp)
const memoryTotalViews = new Map();    // mediaId -> count
const memoryUsers = new Map();         // googleId -> userDoc


// ----------------------------------------------------
// 1. MONGODB CONNECTION & SCHEMAS
// ----------------------------------------------------
const WatchlistItemSchema = new mongoose.Schema({
  mediaId: { type: String, required: true },
  title: { type: String, required: true },
  poster: { type: String, default: '' },
  type: { type: String, default: 'movie' }, // 'movie' | 'series' | 'liveTv'
  rating: { type: String, default: '' },
  year: { type: String, default: '' },
  addedAt: { type: Date, default: Date.now }
}, { _id: false });

const WatchHistoryItemSchema = new mongoose.Schema({
  mediaId: { type: String, required: true },
  title: { type: String, required: true },
  poster: { type: String, default: '' },
  type: { type: String, default: 'movie' },
  seasonNumber: { type: Number, default: 1 },
  episodeNumber: { type: Number, default: 1 },
  progressSeconds: { type: Number, default: 0 },
  durationSeconds: { type: Number, default: 0 },
  completed: { type: Boolean, default: false },
  updatedAt: { type: Date, default: Date.now }
}, { _id: false });

const UserSchema = new mongoose.Schema({
  googleId: { type: String, required: true, unique: true, index: true },
  email: { type: String, default: '', lowercase: true, trim: true, index: true },
  name: { type: String, default: 'User' },
  picture: { type: String, default: '' },
  customNameSet: { type: Boolean, default: false },
  customAvatarSet: { type: Boolean, default: false },
  appVersion: { type: String, default: '3.2.0' },
  watchlist: [WatchlistItemSchema],
  history: [WatchHistoryItemSchema],
  bookings: [{
    mediaId: { type: String, required: true },
    title: { type: String, default: '' },
    bookedAt: { type: Date, default: Date.now }
  }],
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date, default: Date.now }
}, { versionKey: false });

const FeedbackSchema = new mongoose.Schema({
  googleId: { type: String, default: 'guest' },
  name: { type: String, default: 'Anonymous' },
  email: { type: String, default: '' },
  type: { type: String, default: 'general' }, // 'feedback' | 'bug' | 'request'
  message: { type: String, required: true },
  rating: { type: Number, default: 5 },
  createdAt: { type: Date, default: Date.now }
});

const BookingSchema = new mongoose.Schema({
  mediaId: { type: String, required: true, index: true },
  title: { type: String, default: '' },
  userId: { type: String, default: 'anonymous' },
  name: { type: String, default: 'Viewer' },
  createdAt: { type: Date, default: Date.now }
});

const CommentSchema = new mongoose.Schema({
  mediaId: { type: String, required: true, index: true },
  userId: { type: String, default: 'anonymous' },
  userName: { type: String, default: 'Viewer' },
  userAvatar: { type: String, default: '' },
  text: { type: String, required: true },
  imageUrl: { type: String, default: '' },
  likes: { type: Number, default: 0 },
  replies: { type: Array, default: [] },
  createdAt: { type: Date, default: Date.now }
});

const MovieSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, index: true },
  type: { type: String, default: 'movie' },
  isCustom: { type: Boolean, default: false },
  addedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

const SeriesSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, index: true },
  type: { type: String, default: 'series' },
  isCustom: { type: Boolean, default: false },
  addedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

const SpecialSectionSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  banglaSubtitle: [{ type: String }],
  fobsSpecial: [{ type: String }],
  badges: { type: Object, default: {} },
  updatedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

const SubtitleOffsetSchema = new mongoose.Schema({
  mediaId: { type: String, required: true, index: true },
  season: { type: Number, default: 0 },
  episode: { type: Number, default: 0 },
  offsetSeconds: { type: Number, required: true },
  scale: { type: Number, default: 1.0 },
  syncedBy: { type: String, default: 'user' },
  updatedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });
SubtitleOffsetSchema.index({ mediaId: 1, season: 1, episode: 1 }, { unique: true });

const AppConfigSchema = new mongoose.Schema({
  key: { type: String, unique: true, index: true },
  value: mongoose.Schema.Types.Mixed,
  updatedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

const SurpriseClickSchema = new mongoose.Schema({
  userId: { type: String, index: true },
  userName: { type: String, default: 'Guest Viewer' },
  userEmail: { type: String, default: '' },
  device: { type: String, default: 'App' },
  mediaTitle: { type: String, default: '' },
  ip: { type: String, default: '' },
  userAgent: { type: String, default: '' },
  clickedAt: { type: Date, default: Date.now, index: true }
}, { strict: false, versionKey: false });

let User = null;
let Feedback = null;
let Booking = null;
let Comment = null;
let Movie = null;
let Series = null;
let SpecialSection = null;
let SubtitleOffset = null;
let AppConfig = null;
let SurpriseClick = null;
const memoryFeedback = [];

async function saveAppConfigMongo(key, value) {
  if (!isMongoConnected || !AppConfig || !key) return null;
  try {
    return await AppConfig.findOneAndUpdate(
      { key: String(key) },
      { $set: { key: String(key), value, updatedAt: new Date() } },
      { upsert: true, new: true, lean: true }
    );
  } catch (e) {
    console.warn(`[dbService] saveAppConfigMongo(${key}) error:`, e.message);
    return null;
  }
}

async function getAppConfigMongo(key) {
  if (!isMongoConnected || !AppConfig || !key) return null;
  try {
    const doc = await AppConfig.findOne({ key: String(key) }, { _id: 0 }).lean();
    return doc ? doc.value : null;
  } catch (_) {
    return null;
  }
}

const SURPRISE_CLICKS_FILE = path.join(__dirname, '..', 'data', 'surprise_clicks.local.json');
async function recordSurpriseClick(entry = {}) {
  const doc = {
    userId: String(entry.userId || 'guest').slice(0, 120),
    userName: String(entry.userName || 'Guest Viewer').slice(0, 120),
    userEmail: String(entry.userEmail || '').slice(0, 160),
    device: String(entry.device || 'App').slice(0, 80),
    mediaTitle: String(entry.mediaTitle || '').slice(0, 200),
    ip: String(entry.ip || '').slice(0, 80),
    userAgent: String(entry.userAgent || '').slice(0, 260),
    clickedAt: new Date()
  };
  if (isMongoConnected && SurpriseClick) {
    try {
      await SurpriseClick.create(doc);
    } catch (e) {
      console.warn('[dbService] recordSurpriseClick mongo error:', e.message);
    }
  }
  try {
    let arr = [];
    if (fs.existsSync(SURPRISE_CLICKS_FILE)) {
      arr = JSON.parse(fs.readFileSync(SURPRISE_CLICKS_FILE, 'utf8') || '[]');
      if (!Array.isArray(arr)) arr = [];
    }
    arr.unshift(doc);
    if (arr.length > 1000) arr = arr.slice(0, 1000);
    fs.writeFileSync(SURPRISE_CLICKS_FILE, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
  return doc;
}

async function getSurpriseClicks(limit = 500) {
  let clicks = [];
  if (isMongoConnected && SurpriseClick) {
    try {
      clicks = await SurpriseClick.find({}, { _id: 0 }).sort({ clickedAt: -1 }).limit(limit).lean();
    } catch (e) {
      console.warn('[dbService] getSurpriseClicks mongo error:', e.message);
    }
  }
  if (!clicks || clicks.length === 0) {
    try {
      if (fs.existsSync(SURPRISE_CLICKS_FILE)) {
        const raw = JSON.parse(fs.readFileSync(SURPRISE_CLICKS_FILE, 'utf8') || '[]');
        if (Array.isArray(raw)) clicks = raw.slice(0, limit);
      }
    } catch (_) {}
  }
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let todayClicks = 0;
  const uniqueSet = new Set();
  for (const c of clicks) {
    const t = new Date(c.clickedAt).getTime();
    if (Number.isFinite(t) && t >= startOfDay) todayClicks++;
    const key = (c.userEmail || c.userId || c.userName || '').trim().toLowerCase();
    if (key) uniqueSet.add(key);
  }
  return {
    totalClicks: clicks.length,
    todayClicks,
    uniqueUsers: uniqueSet.size,
    clicks
  };
}

const ADS_POPUP_FILE = path.join(__dirname, '..', 'data', 'ads_popup.local.json');
const ADS_POPUP_CLICKS_FILE = path.join(__dirname, '..', 'data', 'ads_popup_clicks.local.json');
const SERVER_MAINTENANCE_FILE = path.join(__dirname, '..', 'data', 'server_maintenance.local.json');
const SERVER_NOTIFY_CLICKS_FILE = path.join(__dirname, '..', 'data', 'server_notify_clicks.local.json');
const AdsPopupClickSchema = new mongoose.Schema({
  popupId: { type: String, index: true },
  userId: { type: String, index: true },
  userName: { type: String, default: 'Guest Viewer' },
  userEmail: { type: String, default: '' },
  device: { type: String, default: 'App' },
  ip: { type: String, default: '' },
  clickedAt: { type: Date, default: Date.now, index: true }
}, { strict: false, versionKey: false });
let AdsPopupClick = null;

async function getAdsPopupConfig(force = false) {
  let cfg = null;
  if (isMongoConnected && AppConfig) {
    cfg = await getAppConfigMongo('ads_popup_config').catch(() => null);
  }
  if (!cfg) {
    try {
      if (fs.existsSync(ADS_POPUP_FILE)) {
        cfg = JSON.parse(fs.readFileSync(ADS_POPUP_FILE, 'utf8') || 'null');
      }
    } catch (_) {}
  }
  if (!cfg || typeof cfg !== 'object') {
    cfg = {
      id: 'adpop_default',
      isActive: false,
      title: 'Special Surprise Offer',
      message: 'অ্যাপ ব্যবহার চালিয়ে যেতে নিচের বাটনে ক্লিক করে ভিজিট করুন।',
      imageUrl: '',
      buttonText: 'Click & Continue',
      adUrl: '',
      cooldownMinutes: 7,
      showOnEveryLaunch: true,
      actionGateEnabled: true,
      actionGateCooldownMinutes: 7,
      downloadGateEnabled: true,
      downloadGateCooldownMinutes: 7,
      autoSyncGateEnabled: true,
      autoSyncGateCooldownMinutes: 7,
      manualSyncGateEnabled: true,
      manualSyncGateCooldownMinutes: 7,
      updatedAt: null
    };
  }
  if (typeof cfg.actionGateEnabled !== 'boolean') cfg.actionGateEnabled = true;
  if (!Number.isFinite(Number(cfg.actionGateCooldownMinutes)) || Number(cfg.actionGateCooldownMinutes) < 1) {
    cfg.actionGateCooldownMinutes = 7;
  }
  if (typeof cfg.downloadGateEnabled !== 'boolean') cfg.downloadGateEnabled = cfg.actionGateEnabled;
  if (typeof cfg.autoSyncGateEnabled !== 'boolean') cfg.autoSyncGateEnabled = cfg.actionGateEnabled;
  if (typeof cfg.manualSyncGateEnabled !== 'boolean') cfg.manualSyncGateEnabled = cfg.actionGateEnabled;
  if (!Number.isFinite(Number(cfg.downloadGateCooldownMinutes)) || Number(cfg.downloadGateCooldownMinutes) < 1) {
    cfg.downloadGateCooldownMinutes = Number(cfg.actionGateCooldownMinutes) || 7;
  }
  if (!Number.isFinite(Number(cfg.autoSyncGateCooldownMinutes)) || Number(cfg.autoSyncGateCooldownMinutes) < 1) {
    cfg.autoSyncGateCooldownMinutes = Number(cfg.actionGateCooldownMinutes) || 7;
  }
  if (!Number.isFinite(Number(cfg.manualSyncGateCooldownMinutes)) || Number(cfg.manualSyncGateCooldownMinutes) < 1) {
    cfg.manualSyncGateCooldownMinutes = Number(cfg.actionGateCooldownMinutes) || 7;
  }
  return cfg;
}

async function saveAdsPopupConfig(input = {}) {
  const prev = await getAdsPopupConfig();
  const clampMin = (v, fb) => Math.min(Math.max(parseInt(v, 10) || fb || 7, 1), 1440);
  const next = {
    id: input.regenerateId ? ('adpop_' + Date.now()) : (prev.id || ('adpop_' + Date.now())),
    isActive: Boolean(input.isActive),
    title: String(input.title || 'Special Offer').trim().slice(0, 140),
    message: String(input.message || '').trim().slice(0, 600),
    imageUrl: String(input.imageUrl || '').trim().slice(0, 600),
    buttonText: String(input.buttonText || 'Click & Continue').trim().slice(0, 80),
    adUrl: String(input.adUrl || '').trim().slice(0, 800),
    cooldownMinutes: clampMin(input.cooldownMinutes, prev.cooldownMinutes || 7),
    showOnEveryLaunch: input.showOnEveryLaunch !== false,
    downloadGateEnabled: typeof input.downloadGateEnabled === 'boolean' ? input.downloadGateEnabled : (prev.downloadGateEnabled !== false),
    downloadGateCooldownMinutes: clampMin(input.downloadGateCooldownMinutes, prev.downloadGateCooldownMinutes || 7),
    autoSyncGateEnabled: typeof input.autoSyncGateEnabled === 'boolean' ? input.autoSyncGateEnabled : (prev.autoSyncGateEnabled !== false),
    autoSyncGateCooldownMinutes: clampMin(input.autoSyncGateCooldownMinutes, prev.autoSyncGateCooldownMinutes || 7),
    manualSyncGateEnabled: typeof input.manualSyncGateEnabled === 'boolean' ? input.manualSyncGateEnabled : (prev.manualSyncGateEnabled !== false),
    manualSyncGateCooldownMinutes: clampMin(input.manualSyncGateCooldownMinutes, prev.manualSyncGateCooldownMinutes || 7),
    updatedAt: new Date().toISOString()
  };
  next.actionGateEnabled = next.downloadGateEnabled || next.autoSyncGateEnabled || next.manualSyncGateEnabled;
  next.actionGateCooldownMinutes = next.downloadGateCooldownMinutes;
  await saveAppConfigMongo('ads_popup_config', next);
  try {
    fs.writeFileSync(ADS_POPUP_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {}
  return next;
}

async function recordAdsPopupClick(entry = {}) {
  const doc = {
    popupId: String(entry.popupId || 'adpop_default').slice(0, 100),
    source: String(entry.source || 'popup').slice(0, 40),
    mediaTitle: String(entry.mediaTitle || '').slice(0, 180),
    userId: String(entry.userId || 'guest').slice(0, 120),
    userName: String(entry.userName || 'Guest Viewer').slice(0, 120),
    userEmail: String(entry.userEmail || '').slice(0, 160),
    device: String(entry.device || 'App').slice(0, 80),
    ip: String(entry.ip || '').slice(0, 80),
    clickedAt: new Date()
  };
  if (isMongoConnected) {
    try {
      if (!AdsPopupClick) AdsPopupClick = mongoose.models.AdsPopupClick || mongoose.model('AdsPopupClick', AdsPopupClickSchema);
      await AdsPopupClick.create(doc);
    } catch (e) {
      console.warn('[dbService] recordAdsPopupClick mongo error:', e.message);
    }
  }
  try {
    let arr = [];
    if (fs.existsSync(ADS_POPUP_CLICKS_FILE)) {
      arr = JSON.parse(fs.readFileSync(ADS_POPUP_CLICKS_FILE, 'utf8') || '[]');
      if (!Array.isArray(arr)) arr = [];
    }
    arr.unshift(doc);
    if (arr.length > 500) arr = arr.slice(0, 500);
    fs.writeFileSync(ADS_POPUP_CLICKS_FILE, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
  return doc;
}

async function getAdsPopupStats(limit = 5000) {
  let clicks = [];
  let totalClicks = 0;
  let todayClicks = 0;
  // Bangladesh local start of day (UTC+6)
  const nowMs = Date.now();
  const bdOffsetMs = 6 * 60 * 60 * 1000;
  const bdDayStartUtcMs = Math.floor((nowMs + bdOffsetMs) / 86400000) * 86400000 - bdOffsetMs;
  const startOfDayDate = new Date(bdDayStartUtcMs);

  if (isMongoConnected) {
    try {
      if (!AdsPopupClick) AdsPopupClick = mongoose.models.AdsPopupClick || mongoose.model('AdsPopupClick', AdsPopupClickSchema);
      const [allCnt, todayCnt, docs] = await Promise.all([
        AdsPopupClick.countDocuments({}),
        AdsPopupClick.countDocuments({ clickedAt: { $gte: startOfDayDate } }),
        AdsPopupClick.find({}, { _id: 0 }).sort({ clickedAt: -1 }).limit(limit).lean()
      ]);
      totalClicks = allCnt;
      todayClicks = todayCnt;
      clicks = docs || [];
    } catch (_) {}
  }
  if (!clicks || clicks.length === 0) {
    try {
      if (fs.existsSync(ADS_POPUP_CLICKS_FILE)) {
        const raw = JSON.parse(fs.readFileSync(ADS_POPUP_CLICKS_FILE, 'utf8') || '[]');
        if (Array.isArray(raw)) {
          totalClicks = raw.length;
          clicks = raw.slice(0, limit);
          todayClicks = raw.filter(c => {
            const t = new Date(c.clickedAt).getTime();
            return Number.isFinite(t) && t >= bdDayStartUtcMs;
          }).length;
        }
      }
    } catch (_) {}
  }
  const bySource = { popup: 0, download: 0, auto_sync: 0, manual_sync: 0 };
  const todayBySource = { popup: 0, download: 0, auto_sync: 0, manual_sync: 0 };
  for (const c of (clicks || [])) {
    const rawS = String(c?.source || (String(c?.popupId || '').startsWith('action_') ? String(c.popupId).replace(/^action_/, '') : 'popup')).toLowerCase();
    const s = (rawS === 'download' || rawS === 'auto_sync' || rawS === 'manual_sync') ? rawS : 'popup';
    bySource[s]++;
    const t = new Date(c?.clickedAt).getTime();
    if (Number.isFinite(t) && t >= bdDayStartUtcMs) todayBySource[s]++;
  }
  return { totalClicks: Math.max(totalClicks, clicks.length), todayClicks, bySource, todayBySource, clicks };
}

let _maintCfgCache = { data: null, expiresAt: 0 };

async function getServerMaintenanceConfig() {
  if (_maintCfgCache.data && _maintCfgCache.expiresAt > Date.now()) {
    return _maintCfgCache.data;
  }
  let cfg = null;
  if (isMongoConnected && AppConfig) {
    cfg = await getAppConfigMongo('server_maintenance_config').catch(() => null);
  }
  if (!cfg) {
    try {
      if (fs.existsSync(SERVER_MAINTENANCE_FILE)) {
        cfg = JSON.parse(fs.readFileSync(SERVER_MAINTENANCE_FILE, 'utf8') || 'null');
      }
    } catch (_) {}
  }
  if (!cfg || typeof cfg !== 'object') {
    cfg = {
      isActive: true,
      title: 'Server Maintenance',
      message: 'সার্ভারের সমস্যার কারণে অ্যাপটি সাময়িকভাবে বন্ধ রয়েছে। আমাদের টিম সমস্যা সমাধানে কাজ করছে। খুব শীঘ্রই আবার চালু হবে, সাথেই থাকুন।',
      buttonText: 'Notify Me When Server Is Ready',
      updatedAt: new Date().toISOString()
    };
  }
  const result = {
    isActive: Boolean(cfg.isActive),
    title: String(cfg.title || 'Server Maintenance').trim(),
    message: String(cfg.message || 'সার্ভারের সমস্যার কারণে অ্যাপটি সাময়িকভাবে বন্ধ রয়েছে। খুব শীঘ্রই আবার চালু হবে।').trim(),
    buttonText: String(cfg.buttonText || 'Notify Me When Server Is Ready').trim(),
    updatedAt: cfg.updatedAt || null
  };
  _maintCfgCache = { data: result, expiresAt: Date.now() + 30000 };
  return result;
}

async function saveServerMaintenanceConfig(input = {}) {
  const prev = await getServerMaintenanceConfig();
  const next = {
    isActive: typeof input.isActive === 'boolean' ? input.isActive : Boolean(prev.isActive),
    title: String(input.title || prev.title || 'Server Maintenance').trim().slice(0, 140),
    message: String(input.message || prev.message || '').trim().slice(0, 800),
    buttonText: String(input.buttonText || prev.buttonText || 'Notify Me When Server Is Ready').trim().slice(0, 80),
    updatedAt: new Date().toISOString()
  };
  _maintCfgCache = { data: next, expiresAt: Date.now() + 30000 };
  await saveAppConfigMongo('server_maintenance_config', next);
  try {
    fs.writeFileSync(SERVER_MAINTENANCE_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {}
  return next;
}

async function recordServerNotifyClick(entry = {}) {
  const doc = {
    userId: String(entry.userId || 'guest').slice(0, 120),
    userName: String(entry.userName || 'Guest Viewer').slice(0, 120),
    userEmail: String(entry.userEmail || '').slice(0, 160),
    device: String(entry.device || 'App').slice(0, 80),
    ip: String(entry.ip || '').slice(0, 80),
    clickedAt: new Date().toISOString()
  };
  let arr = [];
  if (isMongoConnected && AppConfig) {
    const mongoArr = await getAppConfigMongo('server_notify_clicks').catch(() => null);
    if (Array.isArray(mongoArr)) arr = mongoArr;
  }
  if (arr.length === 0) {
    try {
      if (fs.existsSync(SERVER_NOTIFY_CLICKS_FILE)) {
        const raw = JSON.parse(fs.readFileSync(SERVER_NOTIFY_CLICKS_FILE, 'utf8') || '[]');
        if (Array.isArray(raw)) arr = raw;
      }
    } catch (_) {}
  }
  arr.unshift(doc);
  if (arr.length > 5000) arr = arr.slice(0, 5000);
  try {
    fs.writeFileSync(SERVER_NOTIFY_CLICKS_FILE, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
  await saveAppConfigMongo('server_notify_clicks', arr).catch(() => {});
  return doc;
}

async function getServerNotifyStats(limit = 5000) {
  let clicks = [];
  if (isMongoConnected && AppConfig) {
    const mongoArr = await getAppConfigMongo('server_notify_clicks').catch(() => null);
    if (Array.isArray(mongoArr)) clicks = mongoArr;
  }
  if (clicks.length === 0) {
    try {
      if (fs.existsSync(SERVER_NOTIFY_CLICKS_FILE)) {
        const raw = JSON.parse(fs.readFileSync(SERVER_NOTIFY_CLICKS_FILE, 'utf8') || '[]');
        if (Array.isArray(raw)) clicks = raw;
      }
    } catch (_) {}
  }
  const bdOffsetMs = 6 * 60 * 60 * 1000;
  const nowBd = new Date(Date.now() + bdOffsetMs);
  const bdDayStartUtcMs = Date.UTC(nowBd.getUTCFullYear(), nowBd.getUTCMonth(), nowBd.getUTCDate()) - bdOffsetMs;
  const uniqueKeys = new Set();
  let todayClicks = 0;
  for (const c of clicks) {
    const k = (c.userEmail || (c.userId && c.userId !== 'guest' ? c.userId : '') || `${c.ip || ''}_${c.device || ''}`).toLowerCase();
    if (k) uniqueKeys.add(k);
    const t = new Date(c.clickedAt).getTime();
    if (Number.isFinite(t) && t >= bdDayStartUtcMs) todayClicks++;
  }
  return {
    totalClicks: clicks.length,
    uniqueUsers: uniqueKeys.size,
    todayClicks,
    clicks: clicks.slice(0, limit)
  };
}

async function hydrateAppConfigsFromMongo() {
  try {
    const blocked = await getAppConfigMongo('blocked_entities');
    if (Array.isArray(blocked)) {
      blocked.forEach(id => { if (id) blockedEntitiesSet.add(String(id).trim()); });
    }
    const fileMap = {
      notifications: path.join(__dirname, '..', 'data', 'notifications.local.json'),
      running_notices: path.join(__dirname, '..', 'data', 'running_notices.local.json'),
      requests: path.join(__dirname, '..', 'data', 'requests.local.json'),
      curated_trending: path.join(__dirname, '..', 'data', 'curated_trending.local.json'),
      ongoing: path.join(__dirname, '..', 'data', 'ongoing.local.json'),
      home_layout: path.join(__dirname, '..', 'data', 'layout.local.json')
    };
    for (const [k, fPath] of Object.entries(fileMap)) {
      const existsAndNonEmpty = fs.existsSync(fPath) && fs.statSync(fPath).size > 4;
      if (!existsAndNonEmpty) {
        const val = await getAppConfigMongo(k);
        if (val !== null && val !== undefined) {
          fs.writeFileSync(fPath, JSON.stringify(val, null, 2), 'utf8');
        }
      }
    }
  } catch (e) {
    console.warn('[dbService] hydrateAppConfigsFromMongo warning:', e.message);
  }
}

async function initMongoDB() {
  try {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 4000
    });
    isMongoConnected = true;
    User = mongoose.model('User', UserSchema);
    Feedback = mongoose.model('Feedback', FeedbackSchema);
    Booking = mongoose.model('Booking', BookingSchema);
    Comment = mongoose.model('Comment', CommentSchema);
    Report = mongoose.model('Report', ReportSchema);
    Movie = mongoose.models.Movie || mongoose.model('Movie', MovieSchema);
    Series = mongoose.models.Series || mongoose.model('Series', SeriesSchema);
    SpecialSection = mongoose.models.SpecialSection || mongoose.model('SpecialSection', SpecialSectionSchema);
    SubtitleOffset = mongoose.models.SubtitleOffset || mongoose.model('SubtitleOffset', SubtitleOffsetSchema);
    AppConfig = mongoose.models.AppConfig || mongoose.model('AppConfig', AppConfigSchema);
    SurpriseClick = mongoose.models.SurpriseClick || mongoose.model('SurpriseClick', SurpriseClickSchema);
    console.log('🍃 MongoDB connected successfully: fobstv database online');
    hydrateAppConfigsFromMongo().catch(() => {});
  } catch (err) {
    console.warn(`⚠️ MongoDB connection warning (${err.message}). Using resilient fallback.`);
    isMongoConnected = false;
  }
}

// ----------------------------------------------------
// 2. REDIS CONNECTION & REAL-TIME VIEW ENGINE
// ----------------------------------------------------
let redis = null;

function initRedis() {
  try {
    redis = new Redis(REDIS_URI, {
      maxRetriesPerRequest: 2,
      retryStrategy(times) {
        if (times > 3) {
          console.warn('⚠️ Redis unreachable, running resilient in-memory real-time viewer tracking.');
          return null; // Stop retrying, use in-memory
        }
        return Math.min(times * 1000, 3000);
      },
      connectTimeout: 4000
    });

    redis.on('connect', () => {
      isRedisConnected = true;
      console.log('⚡ Redis connected successfully: Real-time viewer counter active');
    });

    redis.on('error', (err) => {
      isRedisConnected = false;
    });
  } catch (err) {
    isRedisConnected = false;
  }
}

// Heartbeat interval threshold: viewer considered active if pinged in last 60 seconds
const ACTIVE_THRESHOLD_MS = 60 * 1000;

/**
 * Record a heartbeat from a viewer watching mediaId
 */
async function recordViewerHeartbeat(mediaId, viewerId) {
  if (!mediaId || !viewerId) return { activeViewers: 1, totalViews: 1 };
  const now = Date.now();

  // 1. Redis Real-Time Tracker
  if (isRedisConnected && redis) {
    try {
      const activeKey = `active_viewers:${mediaId}`;
      const totalViewsKey = `media_total_views`;

      const pipeline = redis.pipeline();
      // Add current viewer with current timestamp as score
      pipeline.zadd(activeKey, now, viewerId);
      // Remove stale viewers inactive for > 60 seconds
      pipeline.zremrangebyscore(activeKey, 0, now - ACTIVE_THRESHOLD_MS);
      // Count current active viewers
      pipeline.zcard(activeKey);
      // Set key TTL to 2 hours so inactive keys auto-expire
      pipeline.expire(activeKey, 7200);
      // Increment total lifetime views for this media
      pipeline.hincrby(totalViewsKey, mediaId, 1);
      // Get current total views
      pipeline.hget(totalViewsKey, mediaId);

      const results = await pipeline.exec();
      const activeViewers = (results && results[2] && results[2][1]) || 1;
      const totalViews = parseInt((results && results[5] && results[5][1]) || '1', 10);

      return {
        activeViewers: Math.max(1, activeViewers),
        totalViews: Math.max(activeViewers, totalViews)
      };
    } catch (err) {
      // Fallback below
    }
  }

  // 2. In-Memory Resilient Fallback
  if (!memoryActiveViewers.has(mediaId)) {
    memoryActiveViewers.set(mediaId, new Map());
  }
  const viewersMap = memoryActiveViewers.get(mediaId);
  viewersMap.set(viewerId, now);

  // Clean stale viewers
  for (const [vId, pingTime] of viewersMap.entries()) {
    if (now - pingTime > ACTIVE_THRESHOLD_MS) {
      viewersMap.delete(vId);
    }
  }

  const activeCount = Math.max(1, viewersMap.size);
  const currentTotal = (memoryTotalViews.get(mediaId) || 0) + 1;
  memoryTotalViews.set(mediaId, currentTotal);

  return {
    activeViewers: activeCount,
    totalViews: Math.max(activeCount, currentTotal)
  };
}

/**
 * Get active viewers and total views for a specific media
 */
async function getMediaViews(mediaId) {
  if (!mediaId) return { activeViewers: 0, totalViews: 0 };
  const now = Date.now();

  if (isRedisConnected && redis) {
    try {
      const activeKey = `active_viewers:${mediaId}`;
      const totalViewsKey = `media_total_views`;

      const pipeline = redis.pipeline();
      pipeline.zremrangebyscore(activeKey, 0, now - ACTIVE_THRESHOLD_MS);
      pipeline.zcard(activeKey);
      pipeline.hget(totalViewsKey, mediaId);

      const results = await pipeline.exec();
      const activeViewers = (results && results[1] && results[1][1]) || 0;
      const totalViews = parseInt((results && results[2] && results[2][1]) || '0', 10);

      return {
        activeViewers,
        totalViews: Math.max(activeViewers, totalViews)
      };
    } catch (e) {}
  }

  const viewersMap = memoryActiveViewers.get(mediaId);
  let active = 0;
  if (viewersMap) {
    for (const [vId, pingTime] of viewersMap.entries()) {
      if (now - pingTime <= ACTIVE_THRESHOLD_MS) active++;
    }
  }
  const total = memoryTotalViews.get(mediaId) || active;
  return { activeViewers: active, totalViews: total };
}

// ----------------------------------------------------
// 3. USER MANAGEMENT (PERSISTENCE)
// ----------------------------------------------------

async function findOrCreateUser({ googleId, email, name, picture, appVersion = '3.2.0' }) {
  const now = new Date();
  const cleanEmail = (email || '').toLowerCase().trim();
  const cleanName = (name && name.trim()) ? name.trim() : (cleanEmail && cleanEmail.includes('@') ? cleanEmail.split('@')[0] : 'User');
  let userDoc = null;

  if (isMongoConnected && User) {
    try {
      const orQuery = [{ googleId }];
      if (cleanEmail && cleanEmail.includes('@')) {
        orQuery.push({ email: cleanEmail });
      }
      const matches = await User.find({ $or: orQuery });
      let user = null;
      if (matches.length > 0) {
        // Prefer user doc that already has history/watchlist (e.g. from older app versions)
        matches.sort((a, b) => ((b.history?.length || 0) + (b.watchlist?.length || 0)) - ((a.history?.length || 0) + (a.watchlist?.length || 0)));
        user = matches[0];
        if (matches.length > 1) {
          const seenH = new Set((user.history || []).map(h => String(h.mediaId || '')));
          const seenW = new Set((user.watchlist || []).map(w => String(w.mediaId || w.id || '')));
          for (let i = 1; i < matches.length; i++) {
            for (const h of (matches[i].history || [])) {
              const mid = String(h.mediaId || '');
              if (mid && !seenH.has(mid)) { user.history.push(h); seenH.add(mid); }
            }
            for (const w of (matches[i].watchlist || [])) {
              const wid = String(w.mediaId || w.id || '');
              if (wid && !seenW.has(wid)) { user.watchlist.push(w); seenW.add(wid); }
            }
          }
        }
      }
      if (!user) {
        user = new User({
          googleId,
          email: cleanEmail,
          name: cleanName,
          picture: picture || '',
          appVersion: appVersion || '3.2.0',
          watchlist: [],
          history: [],
          createdAt: now,
          lastLogin: now
        });
        await user.save();
      } else {
        if (cleanEmail && cleanEmail.includes('@') && !user.email) {
          user.email = cleanEmail;
        }
        const defaultPrefix = cleanEmail ? cleanEmail.split('@')[0] : '';
        const isIncomingAutoName = !cleanName || cleanName === 'User' || cleanName === defaultPrefix;
        if (cleanName && !isIncomingAutoName && !user.customNameSet) {
          user.name = cleanName;
        } else if (!user.name || user.name === 'User') {
          user.name = cleanName || defaultPrefix || 'User';
        }
        const isIncomingDicebear = !picture || /api\.dicebear\.com/i.test(String(picture));
        const hasCustomExistingPic = Boolean(user.customAvatarSet || (user.picture && /\/uploads\/avatars\//i.test(user.picture)));
        if (picture && (!hasCustomExistingPic || !isIncomingDicebear)) {
          user.picture = picture;
        }
        user.appVersion = appVersion || user.appVersion || '3.2.0';
        user.lastLogin = now;
        await user.save();
      }
      userDoc = user.toObject();
    } catch (err) {
      console.warn('⚠️ MongoDB User save warning (' + err.message + '). Continuing with resilient disk storage.');
    }
  }

  // Resilient JSON Disk & In-Memory Storage Sync
  const usersMap = getLocalUsersMap();
  let user = usersMap[googleId] || memoryUsers.get(googleId) || userDoc;
  if (!user) {
    user = {
      _id: 'usr_' + (googleId || Date.now()),
      googleId,
      email: cleanEmail,
      name: cleanName,
      picture: picture || '',
      customNameSet: false,
      customAvatarSet: false,
      appVersion: appVersion || '3.2.0',
      watchlist: [],
      history: [],
      createdAt: now,
      lastLogin: now
    };
  } else {
    user.lastLogin = now;
    if (cleanEmail && cleanEmail.includes('@') && !user.email) user.email = cleanEmail;
    const defaultPrefix = cleanEmail ? cleanEmail.split('@')[0] : '';
    const isIncomingAutoName = !cleanName || cleanName === 'User' || cleanName === defaultPrefix;
    if (userDoc?.customNameSet && userDoc.name) {
      user.name = userDoc.name;
      user.customNameSet = true;
    } else if (cleanName && !isIncomingAutoName && !user.customNameSet) {
      user.name = cleanName;
    } else if (!user.name || user.name === 'User') {
      user.name = cleanName || defaultPrefix || 'User';
    }
    const isIncomingDicebear = !picture || /api\.dicebear\.com/i.test(String(picture));
    const hasCustomExistingPic = Boolean(user.customAvatarSet || userDoc?.customAvatarSet || (user.picture && /\/uploads\/avatars\//i.test(user.picture)));
    if (userDoc?.customAvatarSet && userDoc.picture) {
      user.picture = userDoc.picture;
      user.customAvatarSet = true;
    } else if (picture && (!hasCustomExistingPic || !isIncomingDicebear)) {
      user.picture = picture;
    }
    user.appVersion = appVersion || user.appVersion || '3.2.0';
  }
  memoryUsers.set(googleId, user);
  usersMap[googleId] = user;
  saveLocalUsersMap(usersMap);
  return userDoc || user;
}

async function syncUserEmail({ userId, email, name, appVersion }) {
  if (!userId || !email || !email.includes('@')) return false;
  const cleanEmail = email.toLowerCase().trim();
  const cleanName = (name && name.trim()) ? name.trim() : cleanEmail.split('@')[0];

  const usersMap = getLocalUsersMap();
  const altKey1 = userId;
  const altKey2 = userId.startsWith('usr_') ? userId.replace(/^usr_/, '') : ('usr_' + userId);
  const altKey3 = userId.startsWith('usr_usr_') ? userId.replace(/^usr_usr_/, 'usr_') : ('usr_' + userId);

  let targetKey = usersMap[altKey1] ? altKey1 : (usersMap[altKey2] ? altKey2 : (usersMap[altKey3] ? altKey3 : altKey1));
  let user = usersMap[targetKey];

  if (user) {
    user.email = cleanEmail;
    if (cleanName && (!user.name || user.name === 'User' || user.name === 'Registered Member')) user.name = cleanName;
    user.appVersion = pickHighestAppVersion(appVersion, user.appVersion);
    user.lastLogin = new Date().toISOString();
    usersMap[targetKey] = user;
    saveLocalUsersMap(usersMap);
  } else {
    usersMap[targetKey] = {
      _id: targetKey.startsWith('usr_') ? targetKey : ('usr_' + targetKey),
      googleId: targetKey,
      email: cleanEmail,
      name: cleanName,
      appVersion: appVersion ? String(appVersion).replace(/^v/i, '') : '3.2.0',
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
      watchlist: [],
      history: []
    };
    saveLocalUsersMap(usersMap);
  }

  if (isMongoConnected && User) {
    try {
      const existingDoc = await User.findOne({ $or: [{ googleId: altKey1 }, { googleId: altKey2 }, { googleId: altKey3 }, { email: cleanEmail }, { _id: targetKey }] }).lean();
      const mergedVer = pickHighestAppVersion(appVersion, existingDoc?.appVersion);
      const setObj = {
        email: existingDoc?.email || cleanEmail,
        appVersion: mergedVer,
        lastLogin: new Date()
      };
      if (!existingDoc?.customNameSet && cleanName && (!existingDoc?.name || existingDoc.name === 'User' || existingDoc.name === 'Registered Member')) {
        setObj.name = cleanName;
      }
      await User.updateOne(
        { $or: [{ googleId: altKey1 }, { googleId: altKey2 }, { googleId: altKey3 }, { email: cleanEmail }, { _id: targetKey }] },
        { $set: setObj }
      );
    } catch(e) {}
  }
  return true;
}

/**
 * Update User Profile (Name and/or Avatar Picture only - Email is strictly immutable!)
 */
async function updateUserProfile({ googleId, email = '', name, picture, removeAvatar = false }) {
  const cleanId = String(googleId || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanId && !cleanEmail) {
    throw new Error('User identifier required');
  }

  const cleanName = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 40) : undefined;
  const cleanPicture = typeof picture === 'string' ? picture.trim() : undefined;
  const now = new Date();
  let updatedDoc = null;

  if (isMongoConnected && User) {
    try {
      const orClauses = [];
      if (cleanId) orClauses.push({ googleId: cleanId });
      if (cleanEmail && cleanEmail.includes('@')) orClauses.push({ email: cleanEmail });
      let user = orClauses.length ? await User.findOne({ $or: orClauses }) : null;

      if (!user) {
        user = new User({
          googleId: cleanId || ('usr_' + Date.now().toString(36)),
          email: cleanEmail,
          name: cleanName || (cleanEmail ? cleanEmail.split('@')[0] : 'FOBS Member'),
          picture: cleanPicture || '',
          customNameSet: Boolean(cleanName),
          customAvatarSet: Boolean(cleanPicture && !removeAvatar),
          createdAt: now,
          lastLogin: now
        });
      } else {
        // Email is strictly immutable
        if (cleanName) {
          user.name = cleanName;
          user.customNameSet = true;
        }
        if (removeAvatar) {
          user.picture = cleanPicture || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.name || 'FOBS')}`;
          user.customAvatarSet = false;
        } else if (cleanPicture) {
          user.picture = cleanPicture;
          user.customAvatarSet = true;
        }
        user.lastLogin = now;
      }
      await user.save();
      updatedDoc = user.toObject();
    } catch (err) {
      console.warn('⚠️ MongoDB updateUserProfile warning:', err.message);
    }
  }

  const usersMap = getLocalUsersMap();
  let mapKey = cleanId && usersMap[cleanId] ? cleanId : '';
  if (!mapKey && cleanEmail && cleanEmail.includes('@')) {
    mapKey = Object.keys(usersMap).find(k => (usersMap[k]?.email || '').toLowerCase() === cleanEmail) || '';
  }
  const targetKey = mapKey || cleanId || updatedDoc?.googleId || ('usr_' + Date.now().toString(36));
  const existingLocal = usersMap[targetKey] || memoryUsers.get(targetKey) || null;

  const finalEmail = existingLocal?.email || updatedDoc?.email || cleanEmail || '';
  const mergedUser = {
    ...(existingLocal || {}),
    ...(updatedDoc || {}),
    googleId: updatedDoc?.googleId || existingLocal?.googleId || targetKey,
    email: finalEmail,
    name: cleanName || updatedDoc?.name || existingLocal?.name || (finalEmail ? finalEmail.split('@')[0] : 'FOBS Member'),
    picture: removeAvatar
      ? (cleanPicture || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanName || existingLocal?.name || 'FOBS')}`)
      : (cleanPicture || updatedDoc?.picture || existingLocal?.picture || ''),
    customNameSet: Boolean(cleanName || existingLocal?.customNameSet || updatedDoc?.customNameSet),
    customAvatarSet: removeAvatar ? false : Boolean(cleanPicture || existingLocal?.customAvatarSet || updatedDoc?.customAvatarSet),
    lastLogin: now.toISOString()
  };

  memoryUsers.set(mergedUser.googleId, mergedUser);
  usersMap[mergedUser.googleId] = mergedUser;
  saveLocalUsersMap(usersMap);
  return mergedUser;
}

async function getUserById(googleId) {
  if (isMongoConnected && User) {
    try {
      const user = await User.findOne({ googleId });
      if (user) return user.toObject();
    } catch (err) {
      console.warn('⚠️ MongoDB getUserById error:', err.message);
    }
  }
  const usersMap = getLocalUsersMap();
  return usersMap[googleId] || memoryUsers.get(googleId) || null;
}

async function toggleWatchlist(googleId, mediaItem) {
  if (isMongoConnected && User) {
    try {
      const user = await User.findOne({ googleId });
      if (user) {
        const index = user.watchlist.findIndex(w => w.mediaId === mediaItem.mediaId);
        let added = false;
        if (index > -1) {
          user.watchlist.splice(index, 1); // remove
        } else {
          user.watchlist.unshift({
            mediaId: mediaItem.mediaId,
            title: mediaItem.title || 'Untitled',
            poster: mediaItem.poster || '',
            type: mediaItem.type || 'movie',
            rating: mediaItem.rating || '',
            year: mediaItem.year || '',
            addedAt: new Date()
          });
          added = true;
        }
        await user.save();
        return { added, watchlist: user.watchlist };
      }
    } catch (err) {
      console.warn('⚠️ MongoDB toggleWatchlist error:', err.message);
    }
  }

  const usersMap = getLocalUsersMap();
  let user = usersMap[googleId] || memoryUsers.get(googleId);
  if (!user) {
    user = {
      googleId,
      email: '',
      name: 'User',
      watchlist: [],
      history: []
    };
  }
  if (!Array.isArray(user.watchlist)) user.watchlist = [];

  const index = user.watchlist.findIndex(w => w.mediaId === mediaItem.mediaId);
  let added = false;
  if (index > -1) {
    user.watchlist.splice(index, 1);
  } else {
    user.watchlist.unshift({ ...mediaItem, addedAt: new Date() });
    added = true;
  }
  memoryUsers.set(googleId, user);
  usersMap[googleId] = user;
  saveLocalUsersMap(usersMap);
  return { added, watchlist: user.watchlist };
}

async function updateWatchHistory(googleId, historyItem) {
  const updateData = {
    mediaId: historyItem.mediaId,
    title: historyItem.title || 'Untitled',
    poster: historyItem.poster || '',
    type: historyItem.type || 'movie',
    seasonNumber: parseInt(historyItem.seasonNumber || 1, 10),
    episodeNumber: parseInt(historyItem.episodeNumber || 1, 10),
    progressSeconds: Math.round(historyItem.progressSeconds || 0),
    durationSeconds: Math.round(historyItem.durationSeconds || 0),
    completed: Boolean(historyItem.progressSeconds && historyItem.durationSeconds && (historyItem.progressSeconds / historyItem.durationSeconds > 0.9)),
    updatedAt: new Date()
  };

  const targetId = String(googleId || '').trim();
  const targetEmail = String(historyItem.userEmail || '').toLowerCase().trim();

  if (isMongoConnected && User) {
    try {
      const q = { $or: [{ googleId: targetId }] };
      if (mongoose.isValidObjectId(targetId)) q.$or.push({ _id: targetId });
      if (targetEmail && targetEmail.includes('@')) q.$or.push({ email: targetEmail });
      if (targetEmail && targetEmail.includes('@')) q.$or.push({ email: targetEmail });

      const user = await User.findOne(q);
      if (user) {
        if (!Array.isArray(user.history)) user.history = [];
        const index = user.history.findIndex(h => h.mediaId === updateData.mediaId);
        if (index > -1) {
          user.history.splice(index, 1);
        }
        user.history.unshift(updateData);
        if (user.history.length > 50) user.history.pop(); // Keep top 50
        user.lastActive = new Date();
        await user.save();
      }
    } catch (err) {
      console.warn('⚠️ MongoDB updateWatchHistory error:', err.message);
    }
  }

  const usersMap = getLocalUsersMap();
  let targetKey = targetId;
  let user = usersMap[targetKey];
  if (!user) {
    for (const [k, u] of Object.entries(usersMap)) {
      if (!u) continue;
      if (u.googleId === targetId || u._id === targetId || (u.email && u.email.toLowerCase() === targetEmail)) {
        targetKey = k;
        user = u;
        break;
      }
    }
  }

  if (!user) {
    user = {
      googleId: targetId,
      email: targetEmail,
      name: 'User',
      watchlist: [],
      history: []
    };
  }
  if (!Array.isArray(user.history)) user.history = [];

  const index = user.history.findIndex(h => h.mediaId === updateData.mediaId);
  if (index > -1) user.history.splice(index, 1);
  user.history.unshift(updateData);
  if (user.history.length > 50) user.history.pop();
  user.lastActive = new Date().toISOString();
  memoryUsers.set(targetKey, user);
  usersMap[targetKey] = user;
  saveLocalUsersMap(usersMap);

  try { updateUserLastActive(targetId, targetEmail); } catch (_) {}
  return user.history;
}

// ----------------------------------------------------
// 4. REAL-TIME FEEDBACK & NOTIFICATIONS (PERSISTENCE)
// ----------------------------------------------------

async function saveFeedback({ googleId = 'guest', name = 'User', email = '', type = 'feedback', message = '', rating = 5 }) {
  const doc = {
    googleId,
    name,
    email,
    type,
    message,
    rating: parseInt(rating || 5, 10),
    createdAt: new Date()
  };

  if (isMongoConnected && Feedback) {
    const feedbackDoc = new Feedback(doc);
    await feedbackDoc.save();
    return feedbackDoc.toObject();
  }

  memoryFeedback.unshift(doc);
  if (memoryFeedback.length > 100) memoryFeedback.pop();
  try { updateUserLastActive(googleId, email); } catch (_) {}
  return doc;
}

const REQUESTS_FILE = path.join(__dirname, '..', 'data', 'requests.json');

function readRequestsFile() {
  try {
    if (fs.existsSync(REQUESTS_FILE)) {
      const data = JSON.parse(fs.readFileSync(REQUESTS_FILE, 'utf8'));
      if (Array.isArray(data)) return data;
    }
  } catch (e) {}
  return [];
}

function writeRequestsFile(list) {
  try {
    fs.writeFileSync(REQUESTS_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (e) {
    console.error('Error writing requests.json in dbService:', e);
  }
}

async function saveMediaRequest(data) {
  const doc = {
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    googleId: data.googleId || 'guest',
    userId: data.userId || '',
    deviceId: data.deviceId || '',
    userEmail: data.userEmail || '',
    userName: data.userName || data.userEmail || 'FOBS TV App User',
    title: data.title,
    type: data.type || 'Movie',
    year: data.year || '',
    language: data.language || 'Hindi Dubbed',
    notes: data.notes || '',
    tmdbId: data.tmdbId || '',
    poster: data.poster || '',
    backdrop: data.backdrop || '',
    rating: data.rating || '',
    overview: data.overview || '',
    status: 'Pending',
    popupPending: false,
    createdAt: new Date().toISOString()
  };

  const list = readRequestsFile();
  list.unshift(doc);
  if (list.length > 500) list.pop();
  writeRequestsFile(list);
  saveAppConfigMongo('requests', list).catch(() => {});

  return doc;
}

function getMediaRequests(googleId = null) {
  const list = readRequestsFile();
  if (googleId && googleId !== 'guest') {
    return list.filter(r => r.googleId === googleId);
  }
  return list;
}

function getSystemNotifications() {
  try {
    const notifPath = path.join(__dirname, '..', 'data', 'notifications.json');
    if (fs.existsSync(notifPath)) {
      const saved = JSON.parse(fs.readFileSync(notifPath, 'utf8'));
      if (Array.isArray(saved) && saved.length > 0) {
        return saved;
      }
    }
  } catch (e) {}

  return [
    {
      id: 'notif_1',
      title: 'Welcome to FOBS TV v2.8.5! 🚀',
      message: 'Experience ultra-fast buffering, Hindi Dubbed Movies, Turkish Series and Live Cricket streams.',
      time: 'Just now',
      unread: true,
      tag: 'System'
    },
    {
      id: 'notif_2',
      title: 'Cloud Sync & Watch History Active 🍃',
      message: 'Sign in with your Google Account to automatically sync Watchlist and Watch History across all your phones and TV devices.',
      time: '2 hours ago',
      unread: true,
      tag: 'Update'
    },
    {
      id: 'notif_3',
      title: 'New Content Added 🎬',
      message: 'Love Next Door, Vincenzo, Hope, and A Shop for Killers Hindi dub now available in Full HD 1080p.',
      time: 'Yesterday',
      unread: false,
      tag: 'New'
    }
  ];
}

// ----------------------------------------------------
// 7. REAL-TIME BOOKINGS ENGINE (MONGODB + PERSISTENT FALLBACK)
// ----------------------------------------------------

function getLocalBookingsMap() {
  try {
    if (fs.existsSync(BOOKINGS_FILE)) {
      return JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Error reading bookings file:', e.message);
  }
  return {};
}

function saveLocalBookingsMap(map) {
  try {
    fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(map, null, 2), 'utf8');
  } catch (e) {
    console.error('Error saving bookings file:', e.message);
  }
}

async function getAllBookings() {
  const localMap = getLocalBookingsMap();
  const resultMap = { ...localMap };

  if (isMongoConnected && Booking) {
    try {
      const counts = await Booking.aggregate([
        { $group: { _id: "$mediaId", count: { $sum: 1 } } }
      ]);
      counts.forEach(c => {
        if (c._id) {
          resultMap[c._id] = Math.max(resultMap[c._id] || 0, c.count);
        }
      });
    } catch (err) {
      console.warn('MongoDB aggregate bookings error:', err.message);
    }
  }
  return resultMap;
}

async function getMediaBookings(mediaId) {
  if (!mediaId) return 0;
  const localMap = getLocalBookingsMap();
  let count = localMap[mediaId] || 0;

  if (isMongoConnected && Booking) {
    try {
      const mongoCount = await Booking.countDocuments({ mediaId: String(mediaId) });
      count = Math.max(count, mongoCount);
    } catch (err) {
      console.warn('MongoDB count bookings error:', err.message);
    }
  }
  return count;
}

async function getMediaBookingsDetailed(mediaId) {
  const cleanId = String(mediaId || '').trim();
  if (!cleanId) return { totalCount: 0, records: [] };
  const totalCount = await getMediaBookings(cleanId);
  const records = [];

  if (isMongoConnected && Booking) {
    try {
      const docs = await Booking.find({ mediaId: cleanId }).sort({ createdAt: -1 }).limit(300).lean();
      const userIds = [...new Set(docs.map(d => d.userId).filter(u => u && u !== 'anonymous'))];
      const userEmailMap = new Map();
      if (userIds.length > 0 && User) {
        const uDocs = await User.find({ $or: [{ googleId: { $in: userIds } }, { email: { $in: userIds } }] })
          .select('googleId name email')
          .lean();
        for (const u of uDocs) {
          if (u.googleId) userEmailMap.set(String(u.googleId), { name: u.name || '', email: u.email || '' });
          if (u.email) userEmailMap.set(String(u.email), { name: u.name || '', email: u.email || '' });
        }
      }
      for (const d of docs) {
        const uInfo = userEmailMap.get(String(d.userId || '')) || {};
        records.push({
          userId: d.userId || 'anonymous',
          name: d.name || uInfo.name || 'Viewer',
          email: uInfo.email || (String(d.userId || '').includes('@') ? d.userId : ''),
          bookedAt: d.createdAt || null
        });
      }
    } catch (err) {
      console.warn('MongoDB detailed bookings error:', err.message);
    }
  }

  return { totalCount: Math.max(totalCount, records.length), records };
}

async function recordMediaBooking(mediaId, { userId = 'anonymous', name = 'Viewer', title = '' } = {}) {
  if (!mediaId) return 0;
  const cleanId = String(mediaId).trim();

  // 1. Update local persistent storage
  const localMap = getLocalBookingsMap();
  const nextCount = (localMap[cleanId] || 0) + 1;
  localMap[cleanId] = nextCount;
  saveLocalBookingsMap(localMap);

  // 2. Save to MongoDB
  if (isMongoConnected && Booking) {
    try {
      const doc = new Booking({
        mediaId: cleanId,
        title: title || cleanId,
        userId: userId || 'anonymous',
        name: name || 'Viewer',
        createdAt: new Date()
      });
      await doc.save();

      // If user is authenticated, attach to user document bookings array
      if (userId && userId !== 'anonymous' && User) {
        await User.findOneAndUpdate(
          { googleId: userId },
          { $push: { bookings: { mediaId: cleanId, title: title || cleanId, bookedAt: new Date() } } }
        ).catch(() => {});
      }

      const totalMongo = await Booking.countDocuments({ mediaId: cleanId });
      return Math.max(nextCount, totalMongo);
    } catch (err) {
      console.warn('MongoDB record booking error:', err.message);
    }
  }

  return nextCount;
}

// ----------------------------------------------------
// 8. REAL-TIME COMMENTS & REVIEWS ENGINE (MONGODB + PERSISTENT JSON)
// ----------------------------------------------------

function getLocalCommentsMap() {
  try {
    if (fs.existsSync(COMMENTS_FILE)) {
      return JSON.parse(fs.readFileSync(COMMENTS_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Error reading comments file:', e.message);
  }
  return {};
}

function saveLocalCommentsMap(map) {
  try {
    fs.writeFileSync(COMMENTS_FILE, JSON.stringify(map, null, 2), 'utf8');
  } catch (e) {
    console.error('Error saving comments file:', e.message);
  }
}

async function getMediaComments(mediaId) {
  if (!mediaId) return [];
  const cleanId = String(mediaId).trim();

  if (isMongoConnected && Comment) {
    try {
      const mongoDocs = await Comment.find({ mediaId: cleanId }).sort({ createdAt: -1 }).limit(100).lean();
      if (mongoDocs && mongoDocs.length > 0) {
        return mongoDocs.map(d => ({
          id: d._id ? d._id.toString() : d.id,
          mediaId: d.mediaId,
          userId: d.userId,
          userName: d.userName,
          userAvatar: d.userAvatar,
          text: d.text,
          imageUrl: d.imageUrl || '',
          likes: d.likes || 0,
          replies: d.replies || [],
          createdAt: d.createdAt
        }));
      }
    } catch (err) {
      console.warn('MongoDB get comments error:', err.message);
    }
  }

  // Fallback to local comments map
  const localMap = getLocalCommentsMap();
  const list = localMap[cleanId] || [];
  return list;
}

async function addMediaComment(mediaId, { userId = 'anonymous', userName = 'Viewer', userAvatar = '', text = '', imageUrl = '' } = {}) {
  if (!mediaId || !text) return null;
  const cleanId = String(mediaId).trim();
  const commentObj = {
    id: 'c_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    mediaId: cleanId,
    userId: userId || 'anonymous',
    userName: userName || 'Viewer',
    userAvatar: userAvatar || '',
    text: text.trim(),
    imageUrl: imageUrl || '',
    likes: 0,
    createdAt: new Date().toISOString()
  };

  // 1. Save to local fallback file
  const localMap = getLocalCommentsMap();
  if (!localMap[cleanId]) localMap[cleanId] = [];
  localMap[cleanId].unshift(commentObj);
  saveLocalCommentsMap(localMap);

  // 2. Save to MongoDB
  if (isMongoConnected && Comment) {
    try {
      const doc = new Comment({
        mediaId: cleanId,
        userId: commentObj.userId,
        userName: commentObj.userName,
        userAvatar: commentObj.userAvatar,
        text: commentObj.text,
        imageUrl: commentObj.imageUrl,
        likes: 0,
        createdAt: new Date()
      });
      const saved = await doc.save();
      commentObj.id = saved._id.toString();
    } catch (err) {
      console.warn('MongoDB save comment error:', err.message);
    }
  }

  return commentObj;
}

async function likeComment(mediaId, commentId) {
  if (!mediaId || !commentId) return { success: false };
  const cleanId = String(mediaId).trim();
  let updatedLikes = 1;

  // Local map update
  const localMap = getLocalCommentsMap();
  const list = localMap[cleanId] || [];
  const found = list.find(c => String(c.id) === String(commentId));
  if (found) {
    found.likes = (found.likes || 0) + 1;
    updatedLikes = found.likes;
    saveLocalCommentsMap(localMap);
  }

  // MongoDB update
  if (isMongoConnected && Comment) {
    try {
      if (mongoose.Types.ObjectId.isValid(commentId)) {
        const doc = await Comment.findByIdAndUpdate(commentId, { $inc: { likes: 1 } }, { new: true });
        if (doc) updatedLikes = doc.likes;
      }
    } catch (e) {}
  }

  return { success: true, likes: updatedLikes };
}

async function getAllMediaComments(limit = 150) {
  let allComments = [];

  if (isMongoConnected && Comment) {
    try {
      const mongoDocs = await Comment.find().sort({ createdAt: -1 }).limit(limit).lean();
      if (mongoDocs && mongoDocs.length > 0) {
        allComments = mongoDocs.map(c => ({
          id: c._id.toString(),
          mediaId: c.mediaId,
          userId: c.userId,
          userName: c.userName,
          userAvatar: c.userAvatar,
          text: c.text,
          imageUrl: c.imageUrl,
          likes: c.likes || 0,
          replies: c.replies || [],
          createdAt: c.createdAt
        }));
      }
    } catch (e) {
      console.warn('MongoDB get all comments error:', e.message);
    }
  }

  // Also include local map comments
  const localMap = getLocalCommentsMap();
  for (const [mediaId, comments] of Object.entries(localMap)) {
    if (Array.isArray(comments)) {
      for (const c of comments) {
        if (!allComments.some(x => String(x.id) === String(c.id))) {
          allComments.push({
            ...c,
            mediaId
          });
        }
      }
    }
  }

  allComments.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return allComments.slice(0, limit);
}

async function deleteMediaComment(mediaId, commentId) {
  if (!commentId) return { success: false, error: 'commentId required' };

  if (isMongoConnected && Comment) {
    try {
      if (mongoose.Types.ObjectId.isValid(commentId)) {
        await Comment.findByIdAndDelete(commentId);
      }
    } catch (e) {}
  }

  const localMap = getLocalCommentsMap();
  let found = false;

  if (mediaId && localMap[mediaId]) {
    localMap[mediaId] = localMap[mediaId].filter(c => String(c.id) !== String(commentId));
    found = true;
  } else {
    for (const mId of Object.keys(localMap)) {
      if (Array.isArray(localMap[mId])) {
        const origLen = localMap[mId].length;
        localMap[mId] = localMap[mId].filter(c => String(c.id) !== String(commentId));
        if (localMap[mId].length !== origLen) found = true;
      }
    }
  }

  saveLocalCommentsMap(localMap);
  return { success: true };
}

async function addMediaCommentReply(mediaId, commentId, replyText, author = 'FOBS TV Admin') {
  if (!commentId || !replyText) return { success: false, error: 'commentId and replyText required' };
  const replyObj = {
    id: 'rep_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    author: author || 'FOBS TV Admin',
    role: 'admin',
    text: String(replyText).trim(),
    createdAt: new Date().toISOString()
  };

  // 1. Update in MongoDB
  if (isMongoConnected && Comment) {
    try {
      if (mongoose.Types.ObjectId.isValid(commentId)) {
        await Comment.findByIdAndUpdate(commentId, {
          $push: { replies: replyObj }
        });
      }
    } catch (e) {
      console.warn('MongoDB reply error:', e.message);
    }
  }

  // 2. Update in local comments map
  const localMap = getLocalCommentsMap();
  let found = false;
  if (mediaId && localMap[mediaId]) {
    const c = localMap[mediaId].find(x => String(x.id) === String(commentId));
    if (c) {
      if (!Array.isArray(c.replies)) c.replies = [];
      c.replies.push(replyObj);
      found = true;
    }
  }
  if (!found) {
    for (const mId of Object.keys(localMap)) {
      if (Array.isArray(localMap[mId])) {
        const c = localMap[mId].find(x => String(x.id) === String(commentId));
        if (c) {
          if (!Array.isArray(c.replies)) c.replies = [];
          c.replies.push(replyObj);
          found = true;
          break;
        }
      }
    }
  }

  saveLocalCommentsMap(localMap);
  return { success: true, reply: replyObj };
}


// ----------------------------------------------------
// VIDEO ISSUE REPORTS (MongoDB + Local Disk JSON)
// ----------------------------------------------------
const ReportSchema = new mongoose.Schema({
  id: { type: String, default: '', index: true },
  mediaId: { type: String, required: true, index: true },
  mediaTitle: { type: String, default: '' },
  reason: { type: String, required: true },
  details: { type: String, default: '' },
  season: { type: Number, default: 0 },
  episode: { type: Number, default: 0 },
  audioTrack: { type: String, default: '' },
  streamUrl: { type: String, default: '' },
  userEmail: { type: String, default: '' },
  userName: { type: String, default: 'Guest' },
  userId: { type: String, default: '' },
  deviceId: { type: String, default: '' },
  ip: { type: String, default: '' },
  status: { type: String, default: 'pending', index: true }, // 'pending' | 'resolved'
  adminReply: { type: String, default: '' },
  repliedAt: { type: Date, default: null },
  repliedBy: { type: String, default: '' },
  replyRead: { type: Boolean, default: false },
  replyReadAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now }
});

let Report = null;

let _reportsCache = null;
let _reportsMtime = 0;
let _reportsFile = '';

function getLocalReports() {
  for (const fPath of [REPORTS_LOCAL_FILE, REPORTS_FILE]) {
    try {
      if (!fs.existsSync(fPath)) continue;
      const st = fs.statSync(fPath);
      if (_reportsCache && _reportsFile === fPath && st.mtimeMs > 0 && st.mtimeMs === _reportsMtime) {
        return _reportsCache;
      }
      const data = JSON.parse(fs.readFileSync(fPath, 'utf8'));
      if (Array.isArray(data) && (fPath === REPORTS_FILE || data.length > 0)) {
        _reportsCache = data;
        _reportsFile = fPath;
        _reportsMtime = st.mtimeMs;
        return data;
      }
    } catch (e) {}
  }
  return _reportsCache || [];
}

function saveLocalReports(reports) {
  try {
    _reportsCache = reports;
    const dir = path.dirname(REPORTS_LOCAL_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(REPORTS_LOCAL_FILE, JSON.stringify(reports, null, 2), 'utf8');
    try { fs.writeFileSync(REPORTS_FILE, JSON.stringify(reports, null, 2), 'utf8'); } catch (_) {}
    try { _reportsMtime = fs.statSync(REPORTS_LOCAL_FILE).mtimeMs; _reportsFile = REPORTS_LOCAL_FILE; } catch (_) { _reportsMtime = Date.now(); }
  } catch (e) {
    console.error('Error saving reports file:', e.message);
  }
}

async function saveReport(data) {
  const reportObj = {
    id: 'rep_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
    mediaId: data.mediaId || 'unknown',
    mediaTitle: data.mediaTitle || 'Untitled',
    reason: data.reason || 'Playback Issue',
    details: data.details || '',
    season: parseInt(data.season || 0, 10),
    episode: parseInt(data.episode || 0, 10),
    audioTrack: data.audioTrack || '',
    streamUrl: data.streamUrl || '',
    userEmail: data.userEmail || '',
    userName: data.userName || 'Guest User',
    userId: data.userId || '',
    deviceId: data.deviceId || '',
    ip: data.ip || '',
    status: 'pending',
    adminReply: '',
    repliedAt: null,
    repliedBy: '',
    replyRead: false,
    replyReadAt: null,
    createdAt: new Date().toISOString()
  };

  // 1. Save locally with immune persistence
  const reports = getLocalReports();
  reports.unshift(reportObj);
  saveLocalReports(reports);

  // Immediately update user last active on report
  try {
    updateUserLastActive(reportObj.userId, reportObj.userEmail, reportObj.deviceId);
  } catch (_) {}

  // 2. Append-only persistent JSONL log
  try {
    fs.appendFileSync(REPORTS_LOG_FILE, JSON.stringify(reportObj) + '\n', 'utf8');
  } catch (_) {}

  // 3. Save in MongoDB if online
  if (isMongoConnected && Report) {
    try {
      const doc = new Report(reportObj);
      await doc.save();
    } catch (e) {
      console.warn('MongoDB report save warning:', e.message);
    }
  }

  return reportObj;
}

async function getAllReports() {
  if (isMongoConnected && Report) {
    try {
      const docs = await Report.find().sort({ createdAt: -1 }).lean();
      if (docs && docs.length > 0) {
        return docs.map(d => ({
          ...d,
          _id: d._id ? d._id.toString() : (d.id || ''),
          id: d.id || (d._id ? d._id.toString() : '')
        }));
      }
    } catch (e) {}
  }
  return getLocalReports();
}

async function resolveReport(reportId) {
  const sReportId = String(reportId || '').trim();
  const reports = getLocalReports();
  const target = reports.find(r => String(r.id || '') === sReportId || String(r._id || '') === sReportId);
  if (target) {
    target.status = 'resolved';
    target.resolvedAt = new Date().toISOString();
    saveLocalReports(reports);
  }

  if (isMongoConnected && Report) {
    try {
      const query = {
        $or: [
          { id: sReportId },
          ...(mongoose.Types.ObjectId.isValid(sReportId) ? [{ _id: new mongoose.Types.ObjectId(sReportId) }] : [])
        ]
      };
      await Report.updateOne(query, { status: 'resolved', resolvedAt: new Date() });
    } catch (e) {}
  }

  return { success: true };
}

async function deleteReport(reportId) {
  const sReportId = String(reportId || '').trim();
  let reports = getLocalReports();
  reports = reports.filter(r => String(r.id || '') !== sReportId && String(r._id || '') !== sReportId);
  saveLocalReports(reports);

  if (isMongoConnected && Report) {
    try {
      const query = {
        $or: [
          { id: sReportId },
          ...(mongoose.Types.ObjectId.isValid(sReportId) ? [{ _id: new mongoose.Types.ObjectId(sReportId) }] : [])
        ]
      };
      await Report.deleteOne(query);
    } catch (e) {}
  }

  return { success: true };
}

async function replyReport(reportId, replyMessage, adminName = 'FOBS Admin') {
  const sReportId = String(reportId || '').trim();
  let found = false;
  let target = null;
  const nowIso = new Date().toISOString();
  const nowDate = new Date();

  // 1. If MongoDB is connected, find and update document
  if (isMongoConnected && Report) {
    try {
      const query = {
        $or: [
          { id: sReportId },
          ...(mongoose.Types.ObjectId.isValid(sReportId) ? [{ _id: new mongoose.Types.ObjectId(sReportId) }] : [])
        ]
      };
      const mongoDoc = await Report.findOneAndUpdate(
        query,
        {
          $set: {
            adminReply: replyMessage,
            repliedAt: nowDate,
            repliedBy: adminName,
            replyRead: false,
            status: 'resolved',
            resolvedAt: nowDate
          }
        },
        { new: true }
      ).lean();

      if (mongoDoc) {
        found = true;
        target = {
          ...mongoDoc,
          _id: mongoDoc._id ? mongoDoc._id.toString() : (mongoDoc.id || ''),
          id: mongoDoc.id || (mongoDoc._id ? mongoDoc._id.toString() : '')
        };
      }
    } catch (err) {
      console.warn('MongoDB replyReport error:', err.message);
    }
  }

  // 2. Also find and update in Local Disk JSON
  const reports = getLocalReports();
  let localTarget = reports.find(r => {
    const rid = String(r.id || '');
    const roid = String(r._id || '');
    return rid === sReportId || roid === sReportId;
  });

  // If not found by direct ID, match by target's mediaId/userEmail if found in Mongo
  if (!localTarget && target) {
    localTarget = reports.find(r => r.mediaId === target.mediaId && (r.userEmail === target.userEmail || r.userName === target.userName));
  }

  if (localTarget) {
    localTarget.adminReply = replyMessage;
    localTarget.repliedAt = nowIso;
    localTarget.repliedBy = adminName;
    localTarget.replyRead = false;
    localTarget.status = 'resolved';
    localTarget.resolvedAt = nowIso;
    saveLocalReports(reports);
    found = true;
    if (!target) target = localTarget;
  } else if (target) {
    reports.unshift(target);
    saveLocalReports(reports);
  }

  if (!found) {
    return { success: false, error: 'Report not found' };
  }

  return { success: true, report: target };
}

async function getAllUserReportReplies({ userId, deviceId, reportIds, userEmail, userName }) {
  const reports = await getAllReports();
  const idList = Array.isArray(reportIds) ? reportIds.map(String) : [];
  const uId = userId ? String(userId).trim() : '';
  const dId = deviceId ? String(deviceId).trim() : '';
  const email = userEmail ? String(userEmail).trim().toLowerCase() : '';
  const name = userName ? String(userName).trim().toLowerCase() : '';

  return reports.filter(r => {
    if (!r.adminReply || !r.adminReply.trim()) return false;
    const rId = String(r.id || '');
    const roId = String(r._id || '');

    // 1. Matched by ID
    if (idList.length > 0 && (idList.includes(rId) || idList.includes(roId))) return true;

    // 2. Matched by User Email (case-insensitive)
    if (email && r.userEmail && r.userEmail.trim().toLowerCase() === email) return true;

    // 3. Matched by User ID
    if (uId && r.userId && String(r.userId) === uId) return true;

    // 4. Matched by Device ID
    if (dId && r.deviceId && String(r.deviceId) === dId) return true;

    // 5. Matched by User Name
    if (name && r.userName && r.userName.trim().toLowerCase() === name) return true;

    return false;
  }).map(r => ({
    id: String(r._id || r.id),
    mediaTitle: r.mediaTitle || 'Video',
    mediaId: r.mediaId,
    season: r.season,
    episode: r.episode,
    reason: r.reason,
    userNotes: r.userNotes,
    adminReply: r.adminReply,
    adminReplyAt: r.adminReplyAt || r.updatedAt || r.createdAt,
    replyAdminName: r.replyAdminName || 'FOBS TV Admin',
    replyRead: !!r.replyRead
  })).sort((a, b) => new Date(b.adminReplyAt || 0) - new Date(a.adminReplyAt || 0));
}

async function getUnreadReportReplies({ userId, deviceId, reportIds, userEmail, userName }) {
  const reports = await getAllReports();
  const idList = Array.isArray(reportIds) ? reportIds.map(String) : [];
  const uId = userId ? String(userId).trim() : '';
  const dId = deviceId ? String(deviceId).trim() : '';
  const email = userEmail ? String(userEmail).trim().toLowerCase() : '';
  const name = userName ? String(userName).trim().toLowerCase() : '';

  const matched = reports.filter(r => {
    if (!r.adminReply || r.replyRead === true) return false;
    const rId = String(r.id || '');
    const roId = String(r._id || '');

    // 1. Matched by ID
    if (idList.length > 0 && (idList.includes(rId) || idList.includes(roId))) return true;

    // 2. Matched by User Email (case-insensitive)
    if (email && r.userEmail && r.userEmail.trim().toLowerCase() === email) return true;

    // 3. Matched by User ID
    if (uId && r.userId && String(r.userId) === uId) return true;

    // 4. Matched by Device ID
    if (dId && r.deviceId && String(r.deviceId) === dId) return true;

    // 5. Matched by User Name
    if (name && r.userName && r.userName.trim().toLowerCase() === name) return true;

    return false;
  });

  return matched;
}

async function markReportReplyRead(reportId) {
  const sReportId = String(reportId || '').trim();
  const reports = getLocalReports();
  const target = reports.find(r => String(r.id || '') === sReportId || String(r._id || '') === sReportId);
  if (target) {
    target.replyRead = true;
    target.replyReadAt = new Date().toISOString();
    saveLocalReports(reports);
  }

  if (isMongoConnected && Report) {
    try {
      const query = {
        $or: [
          { id: sReportId },
          ...(mongoose.Types.ObjectId.isValid(sReportId) ? [{ _id: new mongoose.Types.ObjectId(sReportId) }] : [])
        ]
      };
      await Report.updateOne(query, { replyRead: true, replyReadAt: new Date() });
    } catch (_) {}
  }
  return { success: true };
}

/**
 * Purge all users and devices from older app versions, keeping ONLY v3.2.0 & modern verified users
 */
async function purgeOldVersionUsers(targetVersion = '3.2.0') {
  // v3.1.8 was released today, Nov 10, 2026 at 3:15 PM (+06:00) / 09:15:00 UTC
  const v318Threshold = new Date('2026-11-10T09:15:00.000Z').getTime();

  let mongoDeleted = 0;
  if (isMongoConnected && User) {
    try {
      const deleteResult = await User.deleteMany({
        $and: [
          { email: { $ne: 'tanvir210111@gmail.com' } },
          { email: { $not: /@/ } }, // NEVER delete registered members with real email addresses!
          {
            $or: [
              { appVersion: { $ne: targetVersion } },
              { lastLogin: { $lt: new Date(v318Threshold) } },
              { createdAt: { $lt: new Date(v318Threshold) } }
            ]
          }
        ]
      });
      mongoDeleted = deleteResult.deletedCount || 0;
    } catch (e) {
      console.warn('Error purging MongoDB users:', e.message);
    }
  }

  // Purge local users
  const usersMap = getLocalUsersMap();
  const keptUsers = {};
  let deletedUsers = 0;

  for (const [key, u] of Object.entries(usersMap)) {
    const isAdmin = (u.email === 'tanvir210111@gmail.com');
    const hasEmail = u.email && u.email.includes('@') && u.email !== 'Google User' && u.email !== 'google user';
    const isV318Time = new Date(u.lastLogin || u.createdAt || 0).getTime() >= v318Threshold;
    const isV318Ver = (u.appVersion === targetVersion);

    // Legitimate registered users are NEVER purged!
    if (isAdmin || hasEmail || (isV318Time && isV318Ver)) {
      keptUsers[key] = u;
    } else {
      deletedUsers++;
    }
  }

  memoryUsers.clear();
  for (const [k, v] of Object.entries(keptUsers)) {
    memoryUsers.set(k, v);
  }
  saveLocalUsersMap(keptUsers);

  // Purge old devices
  const devicesMap = getDevicesMap();
  const keptDevices = {};
  let deletedDevices = 0;

  for (const [id, d] of Object.entries(devicesMap)) {
    const isV318Time = new Date(d.lastActive || d.firstSeen || 0).getTime() >= v318Threshold;
    const isV318Ver = (d.appVersion === targetVersion);

    if (isV318Time && isV318Ver) {
      keptDevices[id] = d;
    } else {
      deletedDevices++;
    }
  }

  try {
    fs.writeFileSync(DEVICES_LOCAL_FILE, JSON.stringify(keptDevices, null, 2), 'utf8');
    fs.writeFileSync(DEVICES_FILE, JSON.stringify(keptDevices, null, 2), 'utf8');
  } catch (e) {}

  return {
    success: true,
    targetVersion,
    deletedUsers: deletedUsers + mongoDeleted,
    keptUsers: Object.keys(keptUsers).length,
    deletedDevices,
    keptDevices: Object.keys(keptDevices).length
  };
}

// ----------------------------------------------------
// 10. CATALOG PERSISTENCE & MONGODB STORAGE
// ----------------------------------------------------
async function upsertMovie(movie) {
  if (!movie || !movie.id) return null;
  if (isMongoConnected && Movie) {
    try {
      const clean = { ...movie };
      delete clean._id;
      return await Movie.findOneAndUpdate({ id: movie.id }, { $set: clean }, { upsert: true, new: true, lean: true });
    } catch (e) {
      console.warn('[dbService] upsertMovie error:', e.message);
    }
  }
  return null;
}

async function deleteMovie(id) {
  if (!id) return false;
  if (isMongoConnected && Movie) {
    try {
      await Movie.deleteOne({ id });
      return true;
    } catch (e) {
      console.warn('[dbService] deleteMovie error:', e.message);
    }
  }
  return false;
}

async function upsertSeries(series) {
  if (!series || !series.id) return null;
  if (isMongoConnected && Series) {
    try {
      const clean = { ...series };
      delete clean._id;
      return await Series.findOneAndUpdate({ id: series.id }, { $set: clean }, { upsert: true, new: true, lean: true });
    } catch (e) {
      console.warn('[dbService] upsertSeries error:', e.message);
    }
  }
  return null;
}

async function deleteSeries(id) {
  if (!id) return false;
  if (isMongoConnected && Series) {
    try {
      await Series.deleteOne({ id });
      return true;
    } catch (e) {
      console.warn('[dbService] deleteSeries error:', e.message);
    }
  }
  return false;
}

async function getAllMoviesFromMongo() {
  if (isMongoConnected && Movie) {
    try {
      return await Movie.find({}, { _id: 0 }).lean();
    } catch (e) {
      console.warn('[dbService] getAllMovies error:', e.message);
    }
  }
  return [];
}

async function getAllSeriesFromMongo() {
  if (isMongoConnected && Series) {
    try {
      return await Series.find({}, { _id: 0 }).lean();
    } catch (e) {
      console.warn('[dbService] getAllSeries error:', e.message);
    }
  }
  return [];
}

async function saveSpecialSectionsMongo(sectionsData) {
  if (!sectionsData) return null;
  if (isMongoConnected && SpecialSection) {
    try {
      return await SpecialSection.findOneAndUpdate(
        { key: 'special_sections' },
        { $set: { ...sectionsData, updatedAt: new Date() } },
        { upsert: true, new: true, lean: true }
      );
    } catch (e) {
      console.warn('[dbService] saveSpecialSections error:', e.message);
    }
  }
  return null;
}

async function getSpecialSectionsMongo() {
  if (isMongoConnected && SpecialSection) {
    try {
      return await SpecialSection.findOne({ key: 'special_sections' }, { _id: 0 }).lean();
    } catch (e) {
      console.warn('[dbService] getSpecialSections error:', e.message);
    }
  }
  return null;
}

async function bulkUpsertCatalogMongo(catalog) {
  if (!isMongoConnected || !Movie || !Series) {
    return { success: false, reason: 'MongoDB not connected' };
  }
  try {
    let moviesCount = 0;
    let seriesCount = 0;
    if (Array.isArray(catalog.movies) && catalog.movies.length > 0) {
      const ops = catalog.movies.filter(m => m && m.id).map(m => {
        const clean = { ...m };
        delete clean._id;
        return {
          updateOne: {
            filter: { id: m.id },
            update: { $set: clean },
            upsert: true
          }
        };
      });
      if (ops.length > 0) {
        const res = await Movie.bulkWrite(ops, { ordered: false });
        moviesCount = (res.upsertedCount || 0) + (res.modifiedCount || 0) + (res.matchedCount || 0);
      }
    }
    if (Array.isArray(catalog.series) && catalog.series.length > 0) {
      const ops = catalog.series.filter(s => s && s.id).map(s => {
        const clean = { ...s };
        delete clean._id;
        return {
          updateOne: {
            filter: { id: s.id },
            update: { $set: clean },
            upsert: true
          }
        };
      });
      if (ops.length > 0) {
        const res = await Series.bulkWrite(ops, { ordered: false });
        seriesCount = (res.upsertedCount || 0) + (res.modifiedCount || 0) + (res.matchedCount || 0);
      }
    }
    return { success: true, moviesCount, seriesCount };
  } catch (err) {
    console.error('[dbService] bulkUpsertCatalogMongo error:', err);
    return { success: false, error: err.message };
  }
}

// ----------------------------------------------------
// SUBTITLE DYNAMIC SYNC & CLOUD OFFSET PERSISTENCE
// ----------------------------------------------------
async function saveSubtitleOffset(mediaId, season = 0, episode = 0, offsetSeconds = 0, scale = 1.0, syncedBy = 'user') {
  if (!mediaId) return null;
  const sNum = parseInt(season, 10) || 0;
  const eNum = parseInt(episode, 10) || 0;
  const offNum = parseFloat(offsetSeconds) || 0.0;
  const scaleNum = (typeof scale === 'number' && scale > 0.5 && scale < 2.0) ? Math.round(scale * 10000) / 10000 : 1.0;
  const cleanId = String(mediaId).trim();
  const key = `${cleanId}_s${sNum}_e${eNum}`;

  // 1. Local JSON file storage for instant offline / cache recovery
  let localOffsets = {};
  try {
    if (fs.existsSync(SUBTITLE_OFFSETS_FILE)) {
      localOffsets = JSON.parse(fs.readFileSync(SUBTITLE_OFFSETS_FILE, 'utf8') || '{}');
    }
  } catch (_) {}

  const record = {
    mediaId: cleanId,
    season: sNum,
    episode: eNum,
    offsetSeconds: Math.round(offNum * 100) / 100,
    scale: scaleNum,
    syncedBy: String(syncedBy || 'user').trim(),
    updatedAt: new Date().toISOString()
  };

  localOffsets[key] = record;
  try {
    const parentDir = path.dirname(SUBTITLE_OFFSETS_FILE);
    if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
    fs.writeFileSync(SUBTITLE_OFFSETS_FILE, JSON.stringify(localOffsets, null, 2), 'utf8');
  } catch (fErr) {
    console.warn('Local subtitle offsets file write warning:', fErr.message);
  }

  // 2. Cloud MongoDB permanent storage for all other users
  if (isMongoConnected && SubtitleOffset) {
    try {
      await SubtitleOffset.findOneAndUpdate(
        { mediaId: cleanId, season: sNum, episode: eNum },
        { offsetSeconds: record.offsetSeconds, scale: record.scale, syncedBy: record.syncedBy, updatedAt: new Date() },
        { upsert: true, new: true }
      );
    } catch (mErr) {
      console.warn('MongoDB saveSubtitleOffset warning:', mErr.message);
    }
  }

  return record;
}

async function getSubtitleOffset(mediaId, season = 0, episode = 0) {
  if (!mediaId) return { offsetSeconds: 0.0, scale: 1.0 };
  const sNum = parseInt(season, 10) || 0;
  const eNum = parseInt(episode, 10) || 0;
  const cleanId = String(mediaId).trim();

  const idVariants = [cleanId];
  if (cleanId.startsWith('mb-s-')) idVariants.push(cleanId.replace(/^mb-s-/, ''));
  else if (cleanId.startsWith('mb-m-')) idVariants.push(cleanId.replace(/^mb-m-/, ''));
  else {
    idVariants.push(`mb-s-${cleanId}`);
    idVariants.push(`mb-m-${cleanId}`);
  }

  // Try MongoDB first for latest cloud value
  if (isMongoConnected && SubtitleOffset) {
    try {
      const doc = await SubtitleOffset.findOne({ mediaId: { $in: idVariants }, season: sNum, episode: eNum }).lean();
      if (doc && typeof doc.offsetSeconds === 'number') {
        return {
          offsetSeconds: doc.offsetSeconds,
          scale: typeof doc.scale === 'number' && doc.scale > 0.5 ? doc.scale : 1.0
        };
      }
    } catch (_) {}
  }

  // Fallback to local file
  try {
    if (fs.existsSync(SUBTITLE_OFFSETS_FILE)) {
      const localOffsets = JSON.parse(fs.readFileSync(SUBTITLE_OFFSETS_FILE, 'utf8') || '{}');
      for (const idV of idVariants) {
        const k = `${idV}_s${sNum}_e${eNum}`;
        if (localOffsets[k] && typeof localOffsets[k].offsetSeconds === 'number') {
          return {
            offsetSeconds: localOffsets[k].offsetSeconds,
            scale: typeof localOffsets[k].scale === 'number' && localOffsets[k].scale > 0.5 ? localOffsets[k].scale : 1.0
          };
        }
      }
    }
  } catch (_) {}

  return { offsetSeconds: 0.0, scale: 1.0 };
}

// Initialize connections
initMongoDB();
initRedis();

async function addReportUserReply(reportId, { text, userId = '', userName = 'Viewer' }) {
  const sReportId = String(reportId || '').trim();
  const cleanText = String(text || '').trim();
  if (!sReportId || !cleanText) return { success: false, error: 'Reply text is required' };
  const replyObj = {
    id: `rur_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    text: cleanText,
    userId: String(userId || '').trim(),
    userName: String(userName || 'Viewer').trim(),
    at: new Date().toISOString()
  };

  if (isMongoConnected && Report) {
    try {
      const query = {
        $or: [
          { id: sReportId },
          ...(mongoose.Types.ObjectId.isValid(sReportId) ? [{ _id: new mongoose.Types.ObjectId(sReportId) }] : [])
        ]
      };
      await Report.findOneAndUpdate(query, {
        $push: { userReplies: replyObj },
        $set: { replyRead: true }
      });
    } catch (_) {}
  }

  const reports = getLocalReports();
  const target = reports.find(r => String(r.id || '') === sReportId || String(r._id || '') === sReportId);
  if (target) {
    if (!Array.isArray(target.userReplies)) target.userReplies = [];
    target.userReplies.push(replyObj);
    target.replyRead = true;
    saveLocalReports(reports);
  }
  return { success: true, reply: replyObj };
}

const ReviewReplySchema = new mongoose.Schema({
  id: String,
  userId: String,
  userName: String,
  userAvatar: { type: String, default: '' },
  replyToName: { type: String, default: '' },
  text: String,
  role: { type: String, default: 'user' },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const ReviewCommentSchema = new mongoose.Schema({
  id: String,
  userId: String,
  userName: String,
  userAvatar: { type: String, default: '' },
  text: String,
  likes: { type: [String], default: [] },
  replies: { type: [ReviewReplySchema], default: [] },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const MediaReviewSchema = new mongoose.Schema({
  id: { type: String, unique: true, index: true },
  mediaId: { type: String, required: true, index: true },
  mediaTitle: { type: String, default: '' },
  mediaType: { type: String, default: 'movie' },
  userId: { type: String, required: true, index: true },
  userName: { type: String, default: 'Viewer' },
  userEmail: { type: String, default: '' },
  userAvatar: { type: String, default: '' },
  rating: { type: Number, required: true, min: 1, max: 10 },
  subRatings: {
    story: { type: Number, default: 0 },
    acting: { type: Number, default: 0 },
    music: { type: Number, default: 0 },
    rewatch: { type: Number, default: 0 }
  },
  status: { type: String, default: 'completed' }, // watching | completed | dropped
  headline: { type: String, default: '' },
  text: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  isSpoiler: { type: Boolean, default: false },
  reactions: {
    like: { type: [String], default: [] },
    love: { type: [String], default: [] },
    fire: { type: [String], default: [] },
    haha: { type: [String], default: [] },
    wow: { type: [String], default: [] },
    sad: { type: [String], default: [] }
  },
  comments: { type: [ReviewCommentSchema], default: [] },
  reports: { type: Array, default: [] },
  helpfulScore: { type: Number, default: 0, index: true },
  isHidden: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, index: true },
  updatedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });
let MediaReview = null;

const VALID_REVIEW_REACTIONS = ['like', 'love', 'fire', 'haha', 'wow', 'sad'];

function roundRating1(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(10, Math.max(1, Math.round(n * 10) / 10));
}

function normalizeOptionalSubRating(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(10, Math.max(1, Math.round(n * 10) / 10));
}

function readLocalReviewsMap() {
  try {
    if (fs.existsSync(REVIEWS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf8') || '{}');
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    }
  } catch (_) {}
  return {};
}

function saveLocalReviewsMap(map) {
  try {
    const tmp = `${REVIEWS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf8');
    fs.renameSync(tmp, REVIEWS_FILE);
  } catch (e) {
    console.error('[dbService] saveLocalReviewsMap error:', e.message);
  }
}

function readReviewBansSet() {
  try {
    if (fs.existsSync(REVIEW_BANS_FILE)) {
      const arr = JSON.parse(fs.readFileSync(REVIEW_BANS_FILE, 'utf8') || '[]');
      if (Array.isArray(arr)) return new Set(arr.map(x => String(x).trim().toLowerCase()).filter(Boolean));
    }
  } catch (_) {}
  return new Set();
}

function saveReviewBansSet(set) {
  try {
    fs.writeFileSync(REVIEW_BANS_FILE, JSON.stringify([...set], null, 2), 'utf8');
  } catch (_) {}
}

function isUserBannedFromReviews(userId, userEmail = '') {
  const bans = readReviewBansSet();
  const uid = String(userId || '').trim().toLowerCase();
  const em = String(userEmail || '').trim().toLowerCase();
  return Boolean((uid && bans.has(uid)) || (em && bans.has(em)) || (uid && isBlocked(uid)));
}

function toggleReviewUserBan(identifier, banned = true) {
  const key = String(identifier || '').trim().toLowerCase();
  if (!key) return { success: false, error: 'userId or email required' };
  const bans = readReviewBansSet();
  if (banned) bans.add(key);
  else bans.delete(key);
  saveReviewBansSet(bans);
  return { success: true, identifier: key, banned: bans.has(key), totalBanned: bans.size };
}

function ensureReviewModel() {
  if (isMongoConnected && !MediaReview) {
    MediaReview = mongoose.models.MediaReview || mongoose.model('MediaReview', MediaReviewSchema);
  }
  return MediaReview;
}

function computeHelpfulScore(r) {
  const rx = r?.reactions || {};
  const rxTotal = VALID_REVIEW_REACTIONS.reduce((sum, k) => sum + (Array.isArray(rx[k]) ? rx[k].length : 0), 0);
  const cmtCount = Array.isArray(r?.comments)
    ? r.comments.reduce((s, c) => s + 1 + (Array.isArray(c?.replies) ? c.replies.length : 0), 0)
    : 0;
  return rxTotal + cmtCount;
}

function formatReviewForClient(r, viewerId = '') {
  const rxRaw = r.reactions || {};
  const reactionCounts = {};
  let myReaction = null;
  let totalReactions = 0;
  const vId = String(viewerId || '').trim();
  for (const k of VALID_REVIEW_REACTIONS) {
    const arr = Array.isArray(rxRaw[k]) ? rxRaw[k] : [];
    reactionCounts[k] = arr.length;
    totalReactions += arr.length;
    if (vId && arr.includes(vId)) myReaction = k;
  }
  const comments = (Array.isArray(r.comments) ? r.comments : []).map(c => {
    const likes = Array.isArray(c.likes) ? c.likes : [];
    return {
      id: c.id,
      userId: c.userId,
      userName: c.userName || 'Viewer',
      userAvatar: c.userAvatar || '',
      role: c.role || 'user',
      text: c.text || '',
      likesCount: likes.length,
      likedByMe: Boolean(vId && likes.includes(vId)),
      createdAt: c.createdAt,
      replies: (Array.isArray(c.replies) ? c.replies : []).map(rep => ({
        id: rep.id,
        userId: rep.userId || '',
        userName: rep.userName || rep.author || 'Viewer',
        userAvatar: rep.userAvatar || '',
        replyToName: rep.replyToName || '',
        text: rep.text || '',
        role: rep.role || 'user',
        createdAt: rep.createdAt
      }))
    };
  });
  return {
    id: r.id,
    mediaId: r.mediaId,
    mediaTitle: r.mediaTitle || '',
    mediaType: r.mediaType || 'movie',
    userId: r.userId,
    userName: r.userName || 'Viewer',
    userAvatar: r.userAvatar || '',
    rating: Number(r.rating) || 0,
    subRatings: r.subRatings || { story: 0, acting: 0, music: 0, rewatch: 0 },
    status: r.status || 'completed',
    headline: r.headline || '',
    text: r.text || '',
    imageUrl: r.imageUrl || '',
    isSpoiler: Boolean(r.isSpoiler),
    reactionCounts,
    totalReactions,
    myReaction,
    comments,
    commentsCount: comments.reduce((s, c) => s + 1 + c.replies.length, 0),
    helpfulScore: Number(r.helpfulScore) || computeHelpfulScore(r),
    isMine: Boolean(vId && String(r.userId) === vId),
    reportsCount: Array.isArray(r.reports) ? r.reports.length : 0,
    isHidden: Boolean(r.isHidden),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt || r.createdAt
  };
}

function buildReviewsSummary(allVisible) {
  const total = allVisible.length;
  const dist = { '9-10': 0, '7-8': 0, '5-6': 0, '3-4': 0, '1-2': 0 };
  if (total === 0) {
    return {
      avgRating: 0,
      totalReviews: 0,
      distribution: dist,
      distributionPct: { '9-10': 0, '7-8': 0, '5-6': 0, '3-4': 0, '1-2': 0 },
      subAvg: { story: 0, acting: 0, music: 0, rewatch: 0 }
    };
  }
  let sum = 0;
  let ratedCount = 0;
  const subSums = { story: 0, acting: 0, music: 0, rewatch: 0 };
  const subCnts = { story: 0, acting: 0, music: 0, rewatch: 0 };
  for (const r of allVisible) {
    const rt = Number(r.rating) || 0;
    if (rt >= 1) {
      sum += rt;
      ratedCount++;
      if (rt >= 9) dist['9-10']++;
      else if (rt >= 7) dist['7-8']++;
      else if (rt >= 5) dist['5-6']++;
      else if (rt >= 3) dist['3-4']++;
      else dist['1-2']++;
    }
    const sr = r.subRatings || {};
    ['story', 'acting', 'music', 'rewatch'].forEach(k => {
      const val = Number(sr[k]) || 0;
      if (val > 0) { subSums[k] += val; subCnts[k]++; }
    });
  }
  const distributionPct = {};
  Object.keys(dist).forEach(k => {
    distributionPct[k] = ratedCount > 0 ? Math.round((dist[k] / ratedCount) * 100) : 0;
  });
  const subAvg = {};
  ['story', 'acting', 'music', 'rewatch'].forEach(k => {
    subAvg[k] = subCnts[k] > 0 ? Math.round((subSums[k] / subCnts[k]) * 10) / 10 : 0;
  });
  return {
    avgRating: ratedCount > 0 ? Math.round((sum / ratedCount) * 10) / 10 : 0,
    totalReviews: total,
    totalRatings: ratedCount,
    distribution: dist,
    distributionPct,
    subAvg
  };
}

async function loadRawReviewsForMedia(mediaId) {
  const cleanId = String(mediaId || '').trim();
  if (!cleanId) return [];
  const M = ensureReviewModel();
  if (M) {
    try {
      const docs = await M.find({ mediaId: cleanId }).lean();
      if (Array.isArray(docs) && docs.length > 0) return docs;
    } catch (e) {
      console.warn('[dbService] loadRawReviewsForMedia mongo err:', e.message);
    }
  }
  const map = readLocalReviewsMap();
  return Array.isArray(map[cleanId]) ? map[cleanId] : [];
}

async function persistSingleReview(review) {
  const cleanId = String(review.mediaId || '').trim();
  const map = readLocalReviewsMap();
  if (!Array.isArray(map[cleanId])) map[cleanId] = [];
  const idx = map[cleanId].findIndex(x => String(x.id) === String(review.id));
  if (idx >= 0) map[cleanId][idx] = review;
  else map[cleanId].unshift(review);
  saveLocalReviewsMap(map);

  const M = ensureReviewModel();
  if (M) {
    try {
      const doc = { ...review };
      delete doc._id;
      await M.findOneAndUpdate({ id: review.id }, { $set: doc }, { upsert: true, returnDocument: 'after' });
    } catch (e) {
      console.warn('[dbService] persistSingleReview mongo err:', e.message);
    }
  }
  return review;
}

async function getMediaReviews(mediaId, { sort = 'helpful', hideSpoilers = false, page = 1, limit = 10, viewerId = '' } = {}) {
  const allRaw = await loadRawReviewsForMedia(mediaId);
  const visible = allRaw.filter(r => r && !r.isHidden);
  const summary = buildReviewsSummary(visible);

  let pool = hideSpoilers ? visible.filter(r => !r.isSpoiler) : [...visible];
  const s = String(sort || 'helpful').toLowerCase();
  if (s === 'newest') {
    pool.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  } else if (s === 'highest') {
    pool.sort((a, b) => (Number(b.rating) - Number(a.rating)) || (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));
  } else if (s === 'lowest') {
    pool.sort((a, b) => (Number(a.rating) - Number(b.rating)) || (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));
  } else {
    pool.sort((a, b) => ((Number(b.helpfulScore) || computeHelpfulScore(b)) - (Number(a.helpfulScore) || computeHelpfulScore(a))) || (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));
  }

  const pg = Math.max(1, parseInt(page, 10) || 1);
  const lim = Math.min(30, Math.max(1, parseInt(limit, 10) || 10));
  const startIdx = (pg - 1) * lim;
  const pageSlice = pool.slice(startIdx, startIdx + lim);

  const vId = String(viewerId || '').trim();
  const myRaw = vId ? visible.find(r => String(r.userId) === vId) : null;

  return {
    summary,
    reviews: pageSlice.map(r => formatReviewForClient(r, vId)),
    totalFiltered: pool.length,
    page: pg,
    limit: lim,
    hasMore: startIdx + lim < pool.length,
    myReview: myRaw ? formatReviewForClient(myRaw, vId) : null
  };
}

async function upsertMediaReview(mediaId, payload = {}) {
  const cleanId = String(mediaId || '').trim();
  const userId = String(payload.userId || '').trim();
  if (!cleanId || !userId || userId === 'anonymous' || userId === 'guest') {
    throw new Error('Please sign in to post a review.');
  }
  if (isUserBannedFromReviews(userId, payload.userEmail)) {
    throw new Error('You are currently restricted from posting reviews.');
  }
  const mode = String(payload.mode || '').toLowerCase(); // 'rate' | 'review' | ''
  const allRaw = await loadRawReviewsForMedia(cleanId);
  const existing = allRaw.find(r => r && String(r.userId) === userId && !r.isHidden);
  const nowIso = new Date().toISOString();

  let rating = existing ? (Number(existing.rating) || 0) : 0;
  if (mode === 'rate' || mode === '') {
    const parsed = roundRating1(payload.rating);
    if (!parsed || parsed < 1 || parsed > 10) {
      throw new Error('Rating must be between 1.0 and 10.0.');
    }
    rating = parsed;
  } else if (payload.rating !== undefined && payload.rating !== null && Number(payload.rating) >= 1) {
    rating = Math.min(10, Math.max(1, roundRating1(payload.rating)));
  }

  const allowedStatuses = ['watching', 'completed', 'dropped'];
  const status = (mode === 'rate' && existing)
    ? (existing.status || 'completed')
    : (allowedStatuses.includes(String(payload.status || '').toLowerCase())
      ? String(payload.status).toLowerCase()
      : (existing?.status || 'completed'));

  const subRaw = payload.subRatings || {};
  const subRatings = (mode === 'review' && existing)
    ? (existing.subRatings || { story: 0, acting: 0, music: 0, rewatch: 0 })
    : {
      story: normalizeOptionalSubRating(subRaw.story),
      acting: normalizeOptionalSubRating(subRaw.acting),
      music: normalizeOptionalSubRating(subRaw.music),
      rewatch: normalizeOptionalSubRating(subRaw.rewatch)
    };

  const headline = (mode === 'rate')
    ? (existing ? (existing.headline || '') : '')
    : String(payload.headline || '').trim().slice(0, 120);
  const text = (mode === 'rate')
    ? (existing ? (existing.text || '') : '')
    : String(payload.text || '').trim().slice(0, 3500);
  const imageUrl = (mode === 'rate')
    ? (existing ? (existing.imageUrl || '') : '')
    : (payload.imageUrl !== undefined ? String(payload.imageUrl || '').slice(0, 400000) : (existing?.imageUrl || ''));
  const isSpoiler = (mode === 'rate')
    ? Boolean(existing && existing.isSpoiler)
    : Boolean(payload.isSpoiler);

  if (mode === 'review' && !headline && !text && !imageUrl) {
    throw new Error('Please write your review text or headline.');
  }

  const reviewObj = existing ? {
    ...existing,
    rating,
    subRatings,
    status,
    headline,
    text,
    imageUrl,
    isSpoiler,
    userName: String(payload.userName || existing.userName || 'Viewer').trim().slice(0, 80),
    userAvatar: String(payload.userAvatar || existing.userAvatar || '').trim().slice(0, 500),
    userEmail: String(payload.userEmail || existing.userEmail || '').trim().slice(0, 160),
    updatedAt: nowIso
  } : {
    id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    mediaId: cleanId,
    mediaTitle: String(payload.mediaTitle || '').trim().slice(0, 160),
    mediaType: payload.mediaType === 'series' ? 'series' : 'movie',
    userId,
    userName: String(payload.userName || 'Viewer').trim().slice(0, 80),
    userEmail: String(payload.userEmail || '').trim().slice(0, 160),
    userAvatar: String(payload.userAvatar || '').trim().slice(0, 500),
    rating,
    subRatings,
    status,
    headline,
    text,
    imageUrl,
    isSpoiler,
    reactions: { like: [], love: [], fire: [], haha: [], wow: [], sad: [] },
    comments: [],
    reports: [],
    helpfulScore: 0,
    isHidden: false,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  reviewObj.helpfulScore = computeHelpfulScore(reviewObj);
  await persistSingleReview(reviewObj);
  return { review: formatReviewForClient(reviewObj, userId), updated: Boolean(existing) };
}

async function deleteMediaReview(mediaId, reviewId, requesterId = '', isAdmin = false) {
  const cleanId = String(mediaId || '').trim();
  const rId = String(reviewId || '').trim();
  if (!cleanId || !rId) return { success: false, error: 'mediaId and reviewId required' };
  const allRaw = await loadRawReviewsForMedia(cleanId);
  const target = allRaw.find(r => r && String(r.id) === rId);
  if (!target) return { success: false, error: 'Review not found' };
  if (!isAdmin && String(target.userId) !== String(requesterId)) {
    return { success: false, error: 'Not authorized to delete this review' };
  }
  const map = readLocalReviewsMap();
  if (Array.isArray(map[cleanId])) {
    map[cleanId] = map[cleanId].filter(r => r && String(r.id) !== rId);
    saveLocalReviewsMap(map);
  }
  const M = ensureReviewModel();
  if (M) {
    try { await M.deleteOne({ id: rId }); } catch (_) {}
  }
  return { success: true };
}

async function reactToMediaReview(mediaId, reviewId, userId, reactionType) {
  const cleanId = String(mediaId || '').trim();
  const rId = String(reviewId || '').trim();
  const uid = String(userId || '').trim();
  const rxType = String(reactionType || '').toLowerCase();
  if (!cleanId || !rId || !uid || uid === 'anonymous' || uid === 'guest') {
    throw new Error('Please sign in to react.');
  }
  if (!VALID_REVIEW_REACTIONS.includes(rxType)) {
    throw new Error('Invalid reaction type.');
  }
  const allRaw = await loadRawReviewsForMedia(cleanId);
  const target = allRaw.find(r => r && String(r.id) === rId);
  if (!target) throw new Error('Review not found.');

  if (!target.reactions) target.reactions = {};
  let alreadyHadSame = false;
  for (const k of VALID_REVIEW_REACTIONS) {
    const arr = Array.isArray(target.reactions[k]) ? target.reactions[k] : [];
    if (k === rxType && arr.includes(uid)) alreadyHadSame = true;
    target.reactions[k] = arr.filter(id => id !== uid);
  }
  if (!alreadyHadSame) {
    target.reactions[rxType].push(uid);
  }
  target.helpfulScore = computeHelpfulScore(target);
  await persistSingleReview(target);
  return { review: formatReviewForClient(target, uid), toggledOff: alreadyHadSame };
}

async function addReviewComment(mediaId, reviewId, { userId, userName, userEmail = '', userAvatar = '', text = '', role = 'user' } = {}) {
  const cleanId = String(mediaId || '').trim();
  const rId = String(reviewId || '').trim();
  const uid = String(userId || '').trim();
  const cleanText = String(text || '').trim().slice(0, 1200);
  if (!cleanText) throw new Error('Comment text is required.');
  if (role !== 'admin' && (!uid || uid === 'anonymous' || uid === 'guest')) {
    throw new Error('Please sign in to comment.');
  }
  if (role !== 'admin' && isUserBannedFromReviews(uid, userEmail)) {
    throw new Error('You are currently restricted from commenting.');
  }
  const allRaw = await loadRawReviewsForMedia(cleanId);
  const target = allRaw.find(r => r && String(r.id) === rId);
  if (!target) throw new Error('Review not found.');

  if (!Array.isArray(target.comments)) target.comments = [];
  const commentObj = {
    id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: uid || 'admin',
    userName: String(userName || (role === 'admin' ? 'FOBS TV Admin' : 'Viewer')).trim().slice(0, 80),
    userAvatar: String(userAvatar || '').trim().slice(0, 500),
    text: cleanText,
    likes: [],
    replies: [],
    role,
    createdAt: new Date().toISOString()
  };
  target.comments.push(commentObj);
  target.helpfulScore = computeHelpfulScore(target);
  await persistSingleReview(target);

  // Send gentle alert to review author if someone else commented
  if (target.userId && target.userId !== uid) {
    sendUserAlert({
      userId: target.userId,
      userEmail: target.userEmail || '',
      title: `💬 New comment on your review`,
      message: `${commentObj.userName} commented on your review for ${target.mediaTitle || 'a title'}: "${cleanText.slice(0, 80)}"`,
      type: 'review_reply'
    }).catch(() => {});
  }
  return { comment: commentObj, review: formatReviewForClient(target, uid) };
}

async function addReviewCommentReply(mediaId, reviewId, commentId, { userId, userName, userEmail = '', userAvatar = '', text = '', replyToName = '', role = 'user' } = {}) {
  const cleanId = String(mediaId || '').trim();
  const rId = String(reviewId || '').trim();
  const cId = String(commentId || '').trim();
  const uid = String(userId || '').trim();
  const cleanText = String(text || '').trim().slice(0, 1200);
  if (!cleanText) throw new Error('Reply text is required.');
  if (role !== 'admin' && (!uid || uid === 'anonymous' || uid === 'guest')) {
    throw new Error('Please sign in to reply.');
  }
  if (role !== 'admin' && isUserBannedFromReviews(uid, userEmail)) {
    throw new Error('You are currently restricted from replying.');
  }
  const allRaw = await loadRawReviewsForMedia(cleanId);
  const target = allRaw.find(r => r && String(r.id) === rId);
  if (!target) throw new Error('Review not found.');
  const comment = (target.comments || []).find(c => c && String(c.id) === cId);
  if (!comment) throw new Error('Comment not found.');

  if (!Array.isArray(comment.replies)) comment.replies = [];
  const replyObj = {
    id: `rr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: uid || 'admin',
    userName: String(userName || (role === 'admin' ? 'FOBS TV Admin' : 'Viewer')).trim().slice(0, 80),
    userAvatar: String(userAvatar || '').trim().slice(0, 500),
    replyToName: String(replyToName || comment.userName || '').trim().slice(0, 80),
    text: cleanText,
    role,
    createdAt: new Date().toISOString()
  };
  comment.replies.push(replyObj);
  target.helpfulScore = computeHelpfulScore(target);
  await persistSingleReview(target);

  if (comment.userId && comment.userId !== uid) {
    sendUserAlert({
      userId: comment.userId,
      title: `↩️ ${replyObj.userName} replied to your comment`,
      message: `${target.mediaTitle ? `[${target.mediaTitle}] ` : ''}"${cleanText.slice(0, 90)}"`,
      type: 'review_reply'
    }).catch(() => {});
  }
  return { reply: replyObj, review: formatReviewForClient(target, uid) };
}

async function deleteReviewComment(mediaId, reviewId, commentId, requesterId = '', isAdmin = false) {
  const cleanId = String(mediaId || '').trim();
  const rId = String(reviewId || '').trim();
  const cId = String(commentId || '').trim();
  const allRaw = await loadRawReviewsForMedia(cleanId);
  const target = allRaw.find(r => r && String(r.id) === rId);
  if (!target) return { success: false, error: 'Review not found' };

  const comments = Array.isArray(target.comments) ? target.comments : [];
  let deleted = false;
  target.comments = comments.filter(c => {
    if (String(c.id) === cId) {
      if (!isAdmin && String(c.userId) !== String(requesterId)) return true;
      deleted = true;
      return false;
    }
    if (Array.isArray(c.replies)) {
      const before = c.replies.length;
      c.replies = c.replies.filter(rep => {
        if (String(rep.id) === cId && (isAdmin || String(rep.userId) === String(requesterId))) return false;
        return true;
      });
      if (c.replies.length < before) deleted = true;
    }
    return true;
  });
  if (!deleted) return { success: false, error: 'Comment not found or not authorized' };
  target.helpfulScore = computeHelpfulScore(target);
  await persistSingleReview(target);
  return { success: true, review: formatReviewForClient(target, requesterId) };
}

async function reportMediaReview(mediaId, reviewId, { userId = 'guest', reason = 'Spam / Inappropriate' } = {}) {
  const allRaw = await loadRawReviewsForMedia(mediaId);
  const target = allRaw.find(r => r && String(r.id) === String(reviewId));
  if (!target) return { success: false, error: 'Review not found' };
  if (!Array.isArray(target.reports)) target.reports = [];
  const uid = String(userId || 'guest');
  if (!target.reports.some(rep => rep && String(rep.userId) === uid)) {
    target.reports.push({ userId: uid, reason: String(reason || 'Reported').slice(0, 200), createdAt: new Date().toISOString() });
    await persistSingleReview(target);
  }
  return { success: true, reportsCount: target.reports.length };
}

async function toggleHideMediaReview(mediaId, reviewId, isHidden) {
  const allRaw = await loadRawReviewsForMedia(mediaId);
  const target = allRaw.find(r => r && String(r.id) === String(reviewId));
  if (!target) return { success: false, error: 'Review not found' };
  target.isHidden = Boolean(isHidden);
  await persistSingleReview(target);
  return { success: true, isHidden: target.isHidden };
}

async function getAllReviewsForAdmin({ filter = 'all', q = '', limit = 200 } = {}) {
  let list = [];
  const M = ensureReviewModel();
  if (M) {
    try {
      const docs = await M.find({}).sort({ createdAt: -1 }).limit(limit * 2).lean();
      if (Array.isArray(docs) && docs.length > 0) list = docs;
    } catch (_) {}
  }
  if (list.length === 0) {
    const map = readLocalReviewsMap();
    for (const arr of Object.values(map)) {
      if (Array.isArray(arr)) list.push(...arr);
    }
    list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }

  const f = String(filter || 'all').toLowerCase();
  const query = String(q || '').trim().toLowerCase();
  const totalCount = list.length;
  const reportedCount = list.filter(r => Array.isArray(r.reports) && r.reports.length > 0).length;
  const hiddenCount = list.filter(r => Boolean(r.isHidden)).length;

  let filtered = list;
  if (f === 'reported') filtered = filtered.filter(r => Array.isArray(r.reports) && r.reports.length > 0);
  else if (f === 'hidden') filtered = filtered.filter(r => Boolean(r.isHidden));
  if (query) {
    filtered = filtered.filter(r =>
      `${r.mediaTitle || ''} ${r.userName || ''} ${r.userEmail || ''} ${r.headline || ''} ${r.text || ''}`
        .toLowerCase().includes(query)
    );
  }
  return {
    success: true,
    counts: { total: totalCount, reported: reportedCount, hidden: hiddenCount, banned: readReviewBansSet().size },
    reviews: filtered.slice(0, limit).map(r => formatReviewForClient(r, ''))
  };
}

module.exports = {
  getMediaReviews,
  upsertMediaReview,
  deleteMediaReview,
  reactToMediaReview,
  addReviewComment,
  addReviewCommentReply,
  deleteReviewComment,
  reportMediaReview,
  toggleHideMediaReview,
  getAllReviewsForAdmin,
  toggleReviewUserBan,
  isUserBannedFromReviews,
  addReportUserReply,
  recordDevice,
  getUserStats,
  findOrCreateUser,
  syncUserEmail,
  purgeOldVersionUsers,
  getUserById,
  updateUserProfile,
  toggleWatchlist,
  updateWatchHistory,
  saveFeedback,
  saveMediaRequest,
  getMediaRequests,
  getSystemNotifications,
  recordViewerHeartbeat,
  getMediaViews,
  getAllBookings,
  getMediaBookings,
  getMediaBookingsDetailed,
  recordMediaBooking,
  getMediaComments,
  getAllMediaComments,
  deleteMediaComment,
  addMediaCommentReply,
  addMediaComment,
  likeComment,
  saveReport,
  getAllReports,
  resolveReport,
  deleteReport,
  replyReport,
  getUnreadReportReplies,
  getAllUserReportReplies,
  markReportReplyRead,
  upsertMovie,
  deleteMovie,
  upsertSeries,
  deleteSeries,
  getAllMoviesFromMongo,
  getAllSeriesFromMongo,
  saveSpecialSectionsMongo,
  getSpecialSectionsMongo,
  bulkUpsertCatalogMongo,
  recordPresence,
  recordLeave,
  sendUserAlert,
  popPendingAlerts,
  getPendingAlerts,
  ackUserAlert,
  replyToUserAlert,
  getUserAlertsHistory,
  toggleBlockUser,
  isBlocked,
  getUserHistory,
  updateUserLastActive,
  saveSubtitleOffset,
  getSubtitleOffset,
  saveAppConfigMongo,
  getAppConfigMongo,
  recordSurpriseClick,
  getSurpriseClicks,
  getAdsPopupConfig,
  saveAdsPopupConfig,
  recordAdsPopupClick,
  getAdsPopupStats,
  getServerMaintenanceConfig,
  saveServerMaintenanceConfig,
  recordServerNotifyClick,
  getServerNotifyStats,
  presenceEmitter,
  userPresenceMap,
  isMongoConnected: () => isMongoConnected,
  isRedisConnected: () => isRedisConnected,
  getRedis: () => (isRedisConnected && redis ? redis : null)
};


