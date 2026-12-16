import { initializeApp } from 'firebase/app'
import { initializeAuth, getReactNativePersistence } from 'firebase/auth'
import { initializeFirestore } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import AsyncStorage from '@react-native-async-storage/async-storage'

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
}

const app = initializeApp(firebaseConfig)

export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage)
})

// Auto-detect long polling when needed on React Native instead of forcing it,
// which avoids 10s WebChannel stalls in Firebase v12 on iOS/Android.
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
})

export const functions = getFunctions(app)

export async function fetchAgoraToken(channelName, uid) {
  const fn = httpsCallable(functions, 'getAgoraToken')
  const res = await fn({ channelName, uid })
  return res.data?.token || ''
}
