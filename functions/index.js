const { onCall, HttpsError } = require('firebase-functions/v2/https')
const { defineSecret } = require('firebase-functions/params')
const { RtcTokenBuilder, RtcRole } = require('agora-token')
const { getAuth } = require('firebase-admin/auth')
const { initializeApp } = require('firebase-admin/app')

initializeApp()

const AGORA_APP_CERTIFICATE = defineSecret('AGORA_APP_CERTIFICATE')

const AGORA_APP_ID = process.env.AGORA_APP_ID
const TOKEN_EXPIRY_SECONDS = 3600 // 1 hour

exports.getAgoraToken = onCall(
  { secrets: [AGORA_APP_CERTIFICATE] },
  (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be logged in.')
    }
    const { channelName, uid } = request.data
    if (!channelName || uid == null) {
      throw new HttpsError('invalid-argument', 'channelName and uid are required.')
    }
    const certificate = AGORA_APP_CERTIFICATE.value()
    const expirationTime = Math.floor(Date.now() / 1000) + TOKEN_EXPIRY_SECONDS
    const token = RtcTokenBuilder.buildTokenWithUid(
      AGORA_APP_ID,
      certificate,
      channelName,
      uid,
      RtcRole.PUBLISHER,
      expirationTime,
      expirationTime
    )
    return { token }
  }
)

// ── Google Cloud Security Logging ──────────────────────────────────────────
// Receives security events from the client app and writes them to
// Google Cloud Logging. View logs at:
// console.cloud.google.com → Logging → Logs Explorer
// Filter: resource.type="cloud_run_revision" AND jsonPayload.logName="lcspace-security"
exports.logSecurityEvent = onCall(async (request) => {
  const { severity = 'INFO', message, data = {} } = request.data

  // Attach caller metadata (IP is not available on client, but auth UID is)
  const meta = {
    logName: 'lcspace-security',
    uid: request.auth?.uid || 'unauthenticated',
    ...data,
  }

  // Firebase Functions console output goes directly to Google Cloud Logging
  if (severity === 'CRITICAL' || severity === 'ERROR') {
    console.error(JSON.stringify({ severity, message, ...meta }))
  } else if (severity === 'WARNING') {
    console.warn(JSON.stringify({ severity, message, ...meta }))
  } else {
    console.log(JSON.stringify({ severity, message, ...meta }))
  }

  return { logged: true }
})
