const PROTOCOL_VERSION = 1;

function normalizeId(raw) {
  return String(raw || '').replace(/[^0-9]/g, '').slice(0, 9);
}

function formatId(raw) {
  const digits = normalizeId(raw);
  if (digits.length !== 9) return digits;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`;
}

function isValidId(raw) {
  return /^\d{9}$/.test(normalizeId(raw));
}

function generateId() {
  const first = Math.floor(1 + Math.random() * 9);
  let rest = '';
  for (let i = 0; i < 8; i++) {
    rest += Math.floor(Math.random() * 10);
  }
  return `${first}${rest}`;
}

const MSG = {
  REGISTER: 'register',
  REGISTERED: 'registered',
  PING: 'ping',
  PONG: 'pong',
  CHECK_PEER: 'check-peer',
  PEER_STATUS: 'peer-status',
  CONNECT_REQUEST: 'connect-request',
  INCOMING_REQUEST: 'incoming-request',
  AUTH_CHALLENGE: 'auth-challenge',
  AUTH_RESPONSE: 'auth-response',
  CONNECT_ACCEPT: 'connect-accept',
  CONNECT_REJECT: 'connect-reject',
  SESSION_ENDED: 'session-ended',
  RTC_OFFER: 'rtc-offer',
  RTC_ANSWER: 'rtc-answer',
  RTC_ICE: 'rtc-ice',
  ERROR: 'error'
};

module.exports = { PROTOCOL_VERSION, normalizeId, formatId, isValidId, generateId, MSG };
