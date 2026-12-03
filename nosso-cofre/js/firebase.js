// Adaptador Firebase — só é carregado quando config.js tem apiKey.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, collection, doc, onSnapshot, setDoc, deleteDoc,
  query, orderBy, limit,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig, COUPLE_ID } from './config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Cache local: o app abre rápido e funciona mesmo com internet instável.
const db = initializeFirestore(app, { localCache: persistentLocalCache() });
const col = (c) => collection(db, 'couples', COUPLE_ID, c);

export const backend = {
  subscribe(c, cb, onErr) {
    const q = c === 'audit' ? query(col(c), orderBy('ts', 'desc'), limit(300)) : col(c);
    return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);
  },
  set: (c, id, data) => setDoc(doc(col(c), id), data),
  remove: (c, id) => deleteDoc(doc(col(c), id)),
};

export const login = (email, senha) => signInWithEmailAndPassword(auth, email, senha);
export const logout = () => signOut(auth);
export const resetSenha = (email) => sendPasswordResetEmail(auth, email);
export const onAuth = (cb) => onAuthStateChanged(auth, (u) => cb(u ? u.email : null));
