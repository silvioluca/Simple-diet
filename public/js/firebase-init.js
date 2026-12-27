import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.2.0/firebase-app.js';
import {
  initializeAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  browserPopupRedirectResolver
} from 'https://www.gstatic.com/firebasejs/11.2.0/firebase-auth.js';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager
} from 'https://www.gstatic.com/firebasejs/11.2.0/firebase-firestore.js';
import { firebaseConfig } from './config.js';

export const app = initializeApp(firebaseConfig);

// Su Safari (quindi su iPad) l'SDK, quando conosce il "resolver" di popup e
// redirect, carica un riquadro nascosto da Google PRIMA di ripristinare la
// sessione: secondi di attesa a ogni avvio, per qualcosa che serve solo ad
// accedere. Chi ha già una sessione salvata parte quindi senza.
export const hasSession = (() => {
  try {
    return Boolean(localStorage.getItem(`firebase:authUser:${firebaseConfig.apiKey}:[DEFAULT]`));
  } catch {
    return false;
  }
})();

// La sessione sopravvive alla chiusura della PWA sull'iPad.
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, indexedDBLocalPersistence],
  popupRedirectResolver: hasSession ? undefined : browserPopupRedirectResolver
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Cache su disco: l'app resta consultabile offline (dati già visti).
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() })
});
