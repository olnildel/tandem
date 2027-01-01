import { initializeApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, query, where, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp,
  terminate, clearIndexedDbPersistence,
} from 'firebase/firestore';
import { firebaseConfig } from './config.js';

const EMU = __EMULATOR__; // replaced at build time; false in the published app
const config = EMU ? { apiKey: 'demo', projectId: 'demo-tandem', authDomain: 'localhost' } : firebaseConfig;
export const configured = !!config;

let auth, db;
if (configured) {
  const app = initializeApp(config);
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (EMU) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
}

export const onUser = (fn) => onAuthStateChanged(auth, fn);
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export async function signUp(name, email, password) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(user, { displayName: name });
}
/** Signs out and removes the offline copy of the data from this device. */
export async function leaveDevice() {
  await signOut(auth);
  await terminate(db);
  await clearIndexedDbPersistence(db).catch(() => {});
  location.reload();
}

const homeRef = () => doc(db, 'home', 'main');
const newCode = () => {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const out = [];
  while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && out.length < 16) out.push(abc[b % 31]);
  return out.join('');
};

/** Resolves to 'member' or 'needs-invite'. Opens the space if nobody has yet. */
export async function enter(uid) {
  try {
    const snap = await getDoc(homeRef());
    if (snap.exists()) return 'member';
  } catch (e) {
    if (e.code === 'permission-denied') return 'needs-invite';
    throw e;
  }
  await setDoc(homeRef(), { members: [uid], invite: newCode(), createdAt: serverTimestamp() });
  return 'member';
}

/** The first member's uid is not readable before joining, so it travels in the invite. */
export function join(uid, invite) {
  const [host, code] = invite.trim().split('.');
  return updateDoc(homeRef(), { members: [host, uid], proof: code ?? '' });
}

/** Live data for both people. `fn` gets one patch per collection. */
export function watch(from, fn, fail) {
  const rows = (s) => s.docs.map((d) => d.data({ serverTimestamps: 'estimate' }));
  const pending = {};
  const opts = { includeMetadataChanges: true };
  const meta = (k, s) => { pending[k] = s.metadata.hasPendingWrites; return { saving: Object.values(pending).some(Boolean) }; };
  const stops = [
    onSnapshot(homeRef(), (s) => fn({ home: s.data() }), fail),
    onSnapshot(collection(db, 'people'), opts, (s) => fn({ people: Object.fromEntries(s.docs.map((d) => [d.id, d.data()])), ...meta('p', s) }), fail),
    onSnapshot(query(collection(db, 'days'), where('date', '>=', from)), opts, (s) => fn({ days: rows(s), ...meta('d', s) }), fail),
    onSnapshot(collection(db, 'weights'), opts, (s) => fn({ weights: rows(s), ...meta('w', s) }), fail),
  ];
  return () => stops.forEach((stop) => stop());
}

export const saveProfile = (uid, p) => setDoc(doc(db, 'people', uid), p);
export const saveDay = (uid, date, patch) => setDoc(doc(db, 'days', `${uid}_${date}`), { uid, date, ...patch }, { merge: true });
const weightRef = (uid, week) => doc(db, 'weights', `${uid}_${week}`);
export const addWeight = (uid, week, date, kg) => setDoc(weightRef(uid, week), { uid, week, date, kg, at: serverTimestamp() });
export const fixWeight = (uid, week, kg) => updateDoc(weightRef(uid, week), { kg });
export const removeWeight = (uid, week) => deleteDoc(weightRef(uid, week));
