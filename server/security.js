import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt=promisify(scryptCb);
export const hashToken=t=>createHash('sha256').update(t).digest('hex');
export const newToken=()=>randomBytes(32).toString('hex');
export const emailValid=e=>typeof e==='string' && e.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const passwordValid=p=>typeof p==='string' && p.length>=10 && Buffer.byteLength(p)<=128 && /\S/.test(p);
export async function hashPassword(p){const salt=randomBytes(16).toString('hex');return salt+':'+(await scrypt(p,salt,64)).toString('hex');}
export async function verifyPassword(p,h){if(typeof h!=='string'||! /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(h))return false;const [salt,key]=h.split(':');const expected=Buffer.from(key,'hex');const actual=await scrypt(p,salt,64);return expected.length===actual.length&&timingSafeEqual(expected,actual);}
export function originAllowed(origin,allowed){return origin===allowed;}
export function sessionToken(cookie=''){const t=cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('finalert_session='))?.slice(17);return /^[a-f0-9]{64}$/.test(t||'')?t:null;}
