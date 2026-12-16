import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getAnalytics, logEvent } from 'firebase/analytics'
import { getFunctions, httpsCallable } from 'firebase/functions'
import * as Sentry from '@sentry/react'

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// Student portal app (default)
const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)

// Google Analytics 4 — tracks traffic, user behavior, and suspicious activity patterns
export const analytics = getAnalytics(app)

// Helper: log a custom security/app event to GA4 dashboard
export const trackEvent = (eventName, params = {}) => {
  logEvent(analytics, eventName, params)
}



// Google Cloud Logging + Sentry — writes structured security events.
// View in Sentry: lcspace-uspf.sentry.io → Issues / Logs
export const securityLog = (severity, message, data = {}) => {
  // Always log to browser console for local dev visibility
  const entry = { severity, logName: 'lcspace-security', message, timestamp: new Date().toISOString(), ...data }
  if (severity === 'ERROR' || severity === 'CRITICAL') console.error('[SECURITY]', entry)
  else if (severity === 'WARNING') console.warn('[SECURITY]', entry)
  else console.info('[SECURITY]', entry)

  // Send to Sentry for cloud monitoring dashboard
  Sentry.withScope(scope => {
    scope.setTag('log_type', 'security')
    scope.setTag('severity', severity)
    scope.setExtras(data)
    if (severity === 'CRITICAL' || severity === 'ERROR') {
      Sentry.captureException(new Error(message))
    } else {
      Sentry.captureMessage(message, severity === 'WARNING' ? 'warning' : 'info')
    }
  })
}

// Admin portal app — separate instance so admin and student sessions never conflict.
// When a student signs in/registers on the same browser, it will NOT sign out the admin.
const adminApp = initializeApp(firebaseConfig, 'admin')
export const adminAuth = getAuth(adminApp)
export const adminDb = getFirestore(adminApp)
