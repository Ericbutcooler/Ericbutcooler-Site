// Small helpers shared by the comments and leaderboard functions.
import { getStore } from '@netlify/blobs';

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export const store = (name) => getStore({ name, consistency: 'strong' });

// The original site stored data as { comments: [...] } or { scores: [...] }.
// Read either that shape or a bare array; always write the original shape.
export async function readList(s, key, field) {
  const v = await s.get(key, { type: 'json' });
  if (Array.isArray(v)) return v;
  if (v && Array.isArray(v[field])) return v[field];
  return [];
}
export function writeList(s, key, field, list) {
  return s.setJSON(key, { [field]: list });
}

// Trim, collapse whitespace, strip control characters.
export function clean(str, max) {
  return String(str ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export async function readBody(req) {
  try { return await req.json(); } catch { return null; }
}

// Very light per-IP throttle stored alongside the data.
export async function tooSoon(s, ip, ms) {
  if (!ip) return false;
  const key = 'throttle/' + ip.replace(/[^a-zA-Z0-9.:]/g, '_');
  const last = Number(await s.get(key)) || 0;
  const now = Date.now();
  if (now - last < ms) return true;
  await s.set(key, String(now));
  return false;
}

// ---------- Keep it clean ----------
// Comments and leaderboard names go on a site people look at for university
// applications, so slurs, swearing, sexual stuff, threats and insults are
// refused on the way in and hidden (then deleted) on the way out.
const LEET = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '+': 't', '8': 'b' };
// matched anywhere, even inside other words or split across name + comment
const STEMS = [
  'nigg', 'nigr', 'niqq', 'nlgg', 'fuck', 'fuk', 'fck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'pussy',
  'penis', 'dildo', 'porn', 'pedo', 'paedo', 'predator', 'epstein', 'retard', 'faggot', 'fagot', 'tranny',
  'kike', 'chink', 'autis', 'chud', 'buttplug', 'buttmunch', 'buttsniff', 'buttlick', 'hairybutt',
  'pussylick', 'femboy', 'horny', 'boob', 'masturb', 'jerkoff', 'wank', 'lube', 'luber', 'murder',
  'suicide', 'nazi', 'hitler', 'bajs', 'motherf', 'pregnant', 'yearnforyourtouch', 'cracksomeofmyfamily',
  'dirtymagazine', 'blowjob', 'handjob', 'nudes', 'onlyfans', 'cocksuck',
];
// matched as whole words (or the start of one), so "skill", "grape" and "peacock" are fine
const WORDS = [
  'kill', 'rape', 'raping', 'ass', 'asses', 'asshole', 'arse', 'cum', 'cumming', 'sex', 'sexy', 'mf', 'kys',
  'tits', 'titties', 'butt', 'butts', 'suck', 'sucks', 'dick', 'dicks', 'cock', 'cocks', 'hoe', 'hoes',
  'nig', 'fag', 'fags', 'spic', 'twat', 'prick', 'nude', 'naked', 'stfu', 'wtf', 'thot',
];
// these also catch longer forms (killing, rapist, sucker)
const PREFIXES = ['kill', 'rape', 'rapist', 'suck'];
function normalise(str) {
  return String(str ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[0134578!|@$+]/g, (c) => LEET[c] || c);
}
function hasNasty(str) {
  const n = normalise(str);
  const compact = n.replace(/[^a-z]/g, '');
  const squashed = compact.replace(/(.)\1+/g, '$1');          // fuuuuck -> fuck
  if (STEMS.some((w) => compact.includes(w) || squashed.includes(w))) return true;
  const words = n.split(/[^a-z]+/).filter(Boolean);
  return words.some((w) => WORDS.includes(w) || PREFIXES.some((b) => w.startsWith(b)));
}
// true if a name/comment pair should not be shown
export function isNasty(...parts) {
  const strs = parts.filter((p) => p != null).map(String);
  if (strs.some((s) => /<\s*\/?\s*[a-z]/i.test(s))) return true;   // pasted HTML/code
  return strs.some(hasNasty) || hasNasty(strs.join(''));          // catches words split across fields
}
// Read a list and drop anything nasty; if something was dropped, save the cleaned list.
export async function readClean(s, key, field, textOf = (x) => [x.name, x.text]) {
  const list = await readList(s, key, field);
  const kept = list.filter((x) => !isNasty(...textOf(x)));
  if (kept.length !== list.length) await writeList(s, key, field, kept);
  return kept;
}
