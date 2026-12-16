import { useEffect, useRef, useState } from 'react'
import {
  View, Text, TouchableOpacity, StyleSheet, ActivityIndicator,
  StatusBar, PermissionsAndroid, Platform, Dimensions, ScrollView, BackHandler,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import {
  ChevronLeft, Mic, MicOff, Video, VideoOff, PhoneOff, RefreshCw, Users, SwitchCamera,
} from 'lucide-react-native'
import { doc, setDoc, deleteDoc, onSnapshot, collection, serverTimestamp } from 'firebase/firestore'
import Constants from 'expo-constants'
import { auth, db, fetchAgoraToken } from '../lib/firebase'
import { COLORS, FONTS } from '../lib/theme'

const AGORA_APP_ID = process.env.EXPO_PUBLIC_AGORA_APP_ID || ''
const SESSION_BASE_URL = 'https://lcspace-uspf-portal.web.app/session'
const { width: SCREEN_W } = Dimensions.get('window')

const WEBVIEW_INJECTED_JS = `
  (function() {
    if (window.__lcspacePatched) return;
    window.__lcspacePatched = true;
    window.__LCSPACE_MOBILE = true;
    var meta = document.querySelector('meta[name=viewport]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      document.head.appendChild(meta);
    }
    meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
    var _log = console.log, _warn = console.warn, _err = console.error;
    function post(lvl, args) {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'console', level: lvl, text: Array.prototype.slice.call(args).map(String).join(' ')
        }));
      } catch(e) {}
    }
    console.log = function() { post('log', arguments); return _log.apply(console, arguments); };
    console.warn = function() { post('warn', arguments); return _warn.apply(console, arguments); };
    console.error = function() { post('error', arguments); return _err.apply(console, arguments); };
    window.addEventListener('error', function(e) { post('error', [e.message]); });
    window.addEventListener('unhandledrejection', function(e) { post('error', [e.reason]); });
    var style = document.createElement('style');
    style.textContent = \`
      * { -webkit-tap-highlight-color: transparent; }
      body, html { overflow: hidden !important; height: 100% !important; }
      .text-4xl { font-size: 1.5rem !important; }
      .text-3xl { font-size: 1.25rem !important; }
      video { object-fit: cover !important; }
      .h-14, .h-16 {
        height: 60px !important;
        padding-left: 10px !important;
        padding-right: 10px !important;
        gap: 6px !important;
        justify-content: space-evenly !important;
      }
      .h-14 > button, .h-16 > button,
      .h-14 > div > button, .h-16 > div > button {
        flex: 1 1 0 !important;
        max-width: 46px !important;
        min-width: 0 !important;
        height: 40px !important;
        padding-left: 0 !important;
        padding-right: 0 !important;
        border-radius: 12px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
    \`;
    document.head.appendChild(style);
  })();
  true;
`

// Map Firebase string UID → stable Agora numeric UID (matches web Session.jsx)
function hashToAgoraUid(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0
  }
  return (Math.abs(h) % 999998) + 1
}

// Safely load react-native-agora so Expo Go doesn't crash on startup
let AgoraModule = null
try {
  AgoraModule = require('react-native-agora')
} catch {
  AgoraModule = null
}

export default function CyberspaceScreen({ route, navigation }) {
  const insets = useSafeAreaInsets()
  const bookingId = route?.params?.bookingId || ''
  const inviteId = route?.params?.inviteId || ''
  const channelName = inviteId || bookingId || 'TEST-LOBBY'

  const isExpoGo = Constants.appOwnership === 'expo'
  const agoraAvailable = !isExpoGo && !!AgoraModule?.createAgoraRtcEngine

  const engineRef = useRef(null)
  const handlerRef = useRef(null)
  const webRef = useRef(null)
  const sawLoginRedirectRef = useRef(false)

  const [joining, setJoining] = useState(false)
  const [joined, setJoined] = useState(false)
  const [micOn, setMicOn] = useState(true)
  const [cameraOn, setCameraOn] = useState(true)
  const [remoteUids, setRemoteUids] = useState([])
  const [peers, setPeers] = useState({}) // { [agoraUid]: { name, micOn, cameraOn } }
  const [errorMsg, setErrorMsg] = useState('')

  // WebView fallback state (when running in Expo Go)
  const webUrl = inviteId
    ? `${SESSION_BASE_URL}?invite=${encodeURIComponent(inviteId)}`
    : bookingId
      ? `${SESSION_BASE_URL}?bookingId=${encodeURIComponent(bookingId)}`
      : SESSION_BASE_URL
  const [webLoading, setWebLoading] = useState(true)
  const [webError, setWebError] = useState(false)
  const [webCanGoBack, setWebCanGoBack] = useState(false)
  const [needsWebLogin, setNeedsWebLogin] = useState(false)
  const [webPermsReady, setWebPermsReady] = useState(Platform.OS !== 'android')

  useEffect(() => {
    if (agoraAvailable || !webLoading) return
    const t = setTimeout(() => setWebLoading(false), 8000)
    return () => clearTimeout(t)
  }, [agoraAvailable, webLoading])

  useEffect(() => {
    if (agoraAvailable) return
    if (Platform.OS === 'android') {
      PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.CAMERA,
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      ])
        .catch(() => {})
        .finally(() => setWebPermsReady(true))
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (webCanGoBack && webRef.current) { webRef.current.goBack(); return true }
      return false
    })
    return () => sub.remove()
  }, [agoraAvailable, webCanGoBack])

  // Listen to Firestore presence so we can display participant names alongside video tiles
  useEffect(() => {
    const uid = auth.currentUser?.uid
    if (!uid || !joined) return
    const unsub = onSnapshot(collection(db, 'sessions', channelName, 'presence'), snap => {
      const map = {}
      snap.docs.forEach(d => {
        const data = d.data()
        if (data.agoraUid) {
          map[data.agoraUid] = {
            name: data.name || 'Student',
            micOn: data.micOn !== false,
            cameraOn: data.cameraOn !== false,
          }
        }
      })
      setPeers(map)
    })
    return unsub
  }, [channelName, joined])

  // Cleanup Agora engine and Firestore presence on unmount
  useEffect(() => {
    return () => {
      cleanupCall()
    }
  }, [])

  async function cleanupCall() {
    const uid = auth.currentUser?.uid
    if (uid) {
      deleteDoc(doc(db, 'sessions', channelName, 'presence', uid)).catch(() => {})
    }
    const engine = engineRef.current
    if (engine) {
      try {
        if (handlerRef.current) {
          engine.unregisterEventHandler(handlerRef.current)
          handlerRef.current = null
        }
        engine.stopPreview()
        engine.leaveChannel()
        engine.release()
      } catch (e) {
        console.warn('[Agora] cleanup warning:', e?.message || e)
      }
      engineRef.current = null
    }
    setJoined(false)
    setRemoteUids([])
  }

  async function requestAndroidPermissions() {
    if (Platform.OS !== 'android') return true
    const granted = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.CAMERA,
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    ])
    const camOk = granted[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED
    const micOk = granted[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED
    return camOk && micOk
  }

  async function startCall() {
    if (joining || joined) return
    setErrorMsg('')

    if (!agoraAvailable) {
      setErrorMsg('Native Agora video requires a custom Development Build (expo-dev-client), not Expo Go.')
      return
    }
    if (!AGORA_APP_ID) {
      setErrorMsg('Missing EXPO_PUBLIC_AGORA_APP_ID in mobile/.env.')
      return
    }

    const user = auth.currentUser
    if (!user) {
      setErrorMsg('You must be signed in to join Cyberspace.')
      return
    }

    setJoining(true)
    try {
      // 1. Await runtime permissions on Android BEFORE creating/initializing engine
      const hasPerm = await requestAndroidPermissions()
      if (!hasPerm) {
        setErrorMsg('Camera and Microphone permissions are required to join Cyberspace.')
        setJoining(false)
        return
      }

      const {
        createAgoraRtcEngine,
        ChannelProfileType,
        ClientRoleType,
      } = AgoraModule

      const agoraUid = hashToAgoraUid(user.uid)

      // 2. Fetch Agora token from Firebase Cloud Function
      let token = ''
      try {
        token = await fetchAgoraToken(channelName, agoraUid)
      } catch (tokErr) {
        console.warn('[Agora] getAgoraToken failed:', tokErr?.message || tokErr)
      }

      console.log('[Agora] App ID:', AGORA_APP_ID)
      console.log('[Agora] Channel:', channelName)
      console.log('[Agora] UID:', agoraUid, '| Token:', token ? `present (${token.length} chars)` : 'MISSING/EMPTY')

      // 3. Create & initialize engine with ChannelProfileCommunication
      const engine = createAgoraRtcEngine()
      engineRef.current = engine

      engine.initialize({
        appId: AGORA_APP_ID,
        channelProfile: ChannelProfileType.ChannelProfileCommunication,
      })

      // 4. Register event handler for lifecycle & token expiry
      const handler = {
        onJoinChannelSuccess: (connection, elapsed) => {
          console.log('[Agora] onJoinChannelSuccess:', connection.channelId, 'uid:', connection.localUid, 'elapsed:', elapsed)
          setJoined(true)
          setJoining(false)
          setDoc(doc(db, 'sessions', channelName, 'presence', user.uid), {
            name: user.displayName || 'Student',
            agoraUid,
            micOn: true,
            cameraOn: true,
            joinedAt: serverTimestamp(),
          }).catch(() => {})
        },
        onUserJoined: (_connection, remoteUid, elapsed) => {
          console.log('[Agora] onUserJoined:', remoteUid, 'elapsed:', elapsed)
          setRemoteUids(prev => (prev.includes(remoteUid) ? prev : [...prev, remoteUid]))
        },
        onUserOffline: (_connection, remoteUid, reason) => {
          console.log('[Agora] onUserOffline:', remoteUid, 'reason:', reason)
          setRemoteUids(prev => prev.filter(id => id !== remoteUid))
        },
        onTokenPrivilegeWillExpire: async (_connection, _token) => {
          console.log('[Agora] onTokenPrivilegeWillExpire — refreshing token')
          try {
            const freshToken = await fetchAgoraToken(channelName, agoraUid)
            if (freshToken) engine.renewToken(freshToken)
          } catch (e) {
            console.warn('[Agora] renewToken failed:', e?.message || e)
          }
        },
        onError: (err, msg) => {
          console.error('[Agora] onError:', err, msg)
          setErrorMsg(`Agora error (${err}): ${msg || 'Check App ID, token, or network.'}`)
          setJoining(false)
        },
      }
      handlerRef.current = handler
      engine.registerEventHandler(handler)

      // 5. Enable video & start local preview before joining
      engine.enableVideo()
      engine.startPreview()

      // 6. Join channel as Broadcaster so mobile publishes both audio and video
      engine.joinChannel(token, channelName, agoraUid, {
        clientRoleType: ClientRoleType.ClientRoleBroadcaster,
        publishMicrophoneTrack: true,
        publishCameraTrack: true,
      })
    } catch (err) {
      console.error('[Agora] startCall failed:', err)
      setErrorMsg(err?.message || 'Failed to start Cyberspace video call.')
      setJoining(false)
      await cleanupCall()
    }
  }

  function toggleMic() {
    const next = !micOn
    setMicOn(next)
    engineRef.current?.muteLocalAudioStream(!next)
    const uid = auth.currentUser?.uid
    if (uid && joined) {
      setDoc(doc(db, 'sessions', channelName, 'presence', uid), { micOn: next }, { merge: true }).catch(() => {})
    }
  }

  function toggleCamera() {
    const next = !cameraOn
    setCameraOn(next)
    engineRef.current?.muteLocalVideoStream(!next)
    const uid = auth.currentUser?.uid
    if (uid && joined) {
      setDoc(doc(db, 'sessions', channelName, 'presence', uid), { cameraOn: next }, { merge: true }).catch(() => {})
    }
  }

  function switchCamera() {
    engineRef.current?.switchCamera()
  }

  async function leaveCall() {
    await cleanupCall()
    navigation.goBack()
  }

  const RtcSurfaceView = AgoraModule?.RtcSurfaceView
  const tileWidth = remoteUids.length === 0 ? SCREEN_W - 24 : Math.floor((SCREEN_W - 36) / 2)
  const tileHeight = remoteUids.length === 0 ? 360 : 220

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={leaveCall} style={s.headerBtn} hitSlop={10}>
          <ChevronLeft size={22} color={COLORS.white} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Cyberspace</Text>
          <Text style={s.subtitle} numberOfLines={1}>Room: {channelName}</Text>
        </View>
        {joined && (
          <View style={s.liveBadge}>
            <View style={s.liveDot} />
            <Text style={s.liveText}>{remoteUids.length + 1} live</Text>
          </View>
        )}
      </View>

      {/* Main Content */}
      <View style={s.body}>
        {!agoraAvailable ? (
          <View style={{ flex: 1 }}>
            {needsWebLogin && (
              <View style={s.loginHint}>
                <Text style={s.loginHintText}>Sign in once with your USPF account below to enter Cyberspace.</Text>
              </View>
            )}
            {webPermsReady ? (
              <WebView
                ref={webRef}
                source={{ uri: webUrl }}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
                thirdPartyCookiesEnabled
                allowsInlineMediaPlayback
                allowsFullscreenVideo
                javaScriptCanOpenWindowsAutomatically
                setSupportMultipleWindows={false}
                mixedContentMode="compatibility"
                mediaPlaybackRequiresUserAction={false}
                mediaCapturePermissionGrantType="grant"
                onPermissionRequest={(request) => request.grant(request.resources)}
                allowsProtectedMedia
                injectedJavaScriptBeforeContentLoaded={WEBVIEW_INJECTED_JS}
                onMessage={(ev) => {
                  try {
                    const msg = JSON.parse(ev.nativeEvent.data)
                    if (msg.type === 'console') console.log(`[Cyberspace WebView:${msg.level}]`, msg.text)
                  } catch {}
                }}
                onNavigationStateChange={(nav) => {
                  setWebCanGoBack(!!nav.canGoBack)
                  const path = (nav.url || '').split('?')[0].replace(/\/+$/, '')
                  const isLogin = path === 'https://lcspace-uspf-portal.web.app' || path.endsWith('/login')
                  if (isLogin) sawLoginRedirectRef.current = true
                  setNeedsWebLogin(isLogin)
                  if (sawLoginRedirectRef.current && path.endsWith('/dashboard')) {
                    sawLoginRedirectRef.current = false
                    webRef.current?.injectJavaScript(`window.location.replace(${JSON.stringify(webUrl)}); true;`)
                  }
                }}
                onLoadStart={() => { setWebLoading(true); setWebError(false) }}
                onLoadProgress={({ nativeEvent }) => { if (nativeEvent.progress >= 0.85) setWebLoading(false) }}
                onLoadEnd={() => setWebLoading(false)}
                onError={() => { setWebLoading(false); setWebError(true) }}
                onHttpError={({ nativeEvent }) => { if (nativeEvent.statusCode >= 400) { setWebLoading(false); setWebError(true) } }}
                renderLoading={() => null}
                style={{ flex: 1, backgroundColor: '#0B111A' }}
              />
            ) : null}
            {webLoading && (
              <View style={s.webOverlay} pointerEvents="none">
                <ActivityIndicator size="large" color={COLORS.accent} />
                <Text style={s.webOverlayText}>Loading Cyberspace…</Text>
              </View>
            )}
            {webError && (
              <View style={s.webOverlay}>
                <Text style={s.errorTitle}>Couldn't load Cyberspace</Text>
                <Text style={s.errorBody}>Check your internet connection and try again.</Text>
                <TouchableOpacity onPress={() => { setWebError(false); setWebLoading(true); webRef.current?.reload() }} style={s.retryBtn}>
                  <Text style={s.retryText}>Retry</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ) : !joined ? (
          <View style={s.centerCard}>
            <View style={s.lobbyIconBox}>
              <Users size={34} color="#60A5FA" />
            </View>
            <Text style={s.lobbyTitle}>{channelName === 'TEST-LOBBY' ? 'Test Lobby' : 'Cyberspace Room'}</Text>
            <Text style={s.lobbySub}>LCSPACE · USPF CYBERSPACE</Text>
            {!!errorMsg && <Text style={s.errorText}>{errorMsg}</Text>}
            <TouchableOpacity
              onPress={startCall}
              disabled={joining}
              style={[s.joinBtn, joining && { opacity: 0.7 }]}
              activeOpacity={0.85}
            >
              {joining ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator color={COLORS.primary} />
                  <Text style={s.joinBtnText}>Connecting…</Text>
                </View>
              ) : (
                <Text style={s.joinBtnText}>Join Cyberspace</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView contentContainerStyle={s.grid} showsVerticalScrollIndicator={false}>
            {/* Local Video Tile */}
            <View style={[s.videoTile, { width: tileWidth, height: tileHeight }]}>
              {cameraOn && RtcSurfaceView ? (
                <RtcSurfaceView
                  canvas={{ uid: 0 }}
                  style={{ width: tileWidth, height: tileHeight }}
                />
              ) : (
                <View style={s.videoOff}>
                  <VideoOff size={28} color="rgba(255,255,255,0.4)" />
                  <Text style={s.videoOffText}>Camera Off</Text>
                </View>
              )}
              <View style={s.nameTag}>
                <Text style={s.nameTagText}>You</Text>
              </View>
            </View>

            {/* Remote Participant Tiles */}
            {remoteUids.map(rUid => {
              const info = peers[rUid]
              return (
                <View key={rUid} style={[s.videoTile, { width: tileWidth, height: tileHeight }]}>
                  {RtcSurfaceView ? (
                    <RtcSurfaceView
                      canvas={{ uid: rUid }}
                      style={{ width: tileWidth, height: tileHeight }}
                    />
                  ) : null}
                  <View style={s.nameTag}>
                    <Text style={s.nameTagText}>{info?.name || `User ${rUid}`}</Text>
                  </View>
                </View>
              )
            })}
          </ScrollView>
        )}
      </View>

      {/* Bottom Controls (only when joined in native Agora) */}
      {joined && (
        <View style={[s.controlsBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <TouchableOpacity onPress={toggleMic} style={[s.ctrlBtn, !micOn && s.ctrlBtnOff]}>
            {micOn ? <Mic size={20} color={COLORS.white} /> : <MicOff size={20} color="#FCA5A5" />}
          </TouchableOpacity>
          <TouchableOpacity onPress={toggleCamera} style={[s.ctrlBtn, !cameraOn && s.ctrlBtnOff]}>
            {cameraOn ? <Video size={20} color={COLORS.white} /> : <VideoOff size={20} color="#FCA5A5" />}
          </TouchableOpacity>
          <TouchableOpacity onPress={switchCamera} style={s.ctrlBtn}>
            <SwitchCamera size={20} color={COLORS.white} />
          </TouchableOpacity>
          <TouchableOpacity onPress={leaveCall} style={s.leaveBtn}>
            <PhoneOff size={20} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      )}
      {!agoraAvailable && insets.bottom > 0 && (
        <View style={{ height: insets.bottom, backgroundColor: '#0D1520' }} />
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.primary },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: COLORS.primary },
  headerBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 15, ...FONTS.extrabold, color: COLORS.white },
  subtitle: { fontSize: 11, color: 'rgba(255,255,255,0.55)', ...FONTS.medium, marginTop: 1 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(16,185,129,0.18)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  liveDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#10B981' },
  liveText: { fontSize: 11, ...FONTS.bold, color: '#34D399' },

  body: { flex: 1, backgroundColor: '#0B111A', justifyContent: 'center' },
  centerCard: { alignItems: 'center', paddingHorizontal: 28, gap: 12 },
  lobbyIconBox: { width: 76, height: 76, borderRadius: 24, backgroundColor: 'rgba(59,130,246,0.15)', justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
  lobbyTitle: { fontSize: 22, ...FONTS.extrabold, color: COLORS.white, textAlign: 'center' },
  lobbySub: { fontSize: 11, ...FONTS.bold, color: 'rgba(255,255,255,0.45)', letterSpacing: 1.5, marginBottom: 8 },
  lobbyDesc: { fontSize: 13, color: 'rgba(255,255,255,0.7)', textAlign: 'center', lineHeight: 20, marginBottom: 8 },
  errorText: { fontSize: 12.5, color: '#FCA5A5', textAlign: 'center', lineHeight: 18, marginBottom: 4 },
  joinBtn: { width: '100%', maxWidth: 280, backgroundColor: COLORS.white, borderRadius: 28, paddingVertical: 15, alignItems: 'center', marginTop: 6 },
  joinBtnText: { fontSize: 15, ...FONTS.extrabold, color: COLORS.primary },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 12, justifyContent: 'center' },
  videoTile: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#151C2C', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', position: 'relative' },
  videoOff: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  videoOffText: { fontSize: 12, color: 'rgba(255,255,255,0.45)', ...FONTS.medium },
  nameTag: { position: 'absolute', left: 10, bottom: 10, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  nameTagText: { fontSize: 11.5, ...FONTS.bold, color: COLORS.white },

  controlsBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingTop: 12, paddingHorizontal: 16, backgroundColor: '#0D1520', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  ctrlBtn: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  ctrlBtnOff: { backgroundColor: 'rgba(239,68,68,0.22)' },
  leaveBtn: { width: 54, height: 48, borderRadius: 16, backgroundColor: '#DC2626', justifyContent: 'center', alignItems: 'center' },
  loginHint: { backgroundColor: '#1E2548', paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  loginHintText: { color: COLORS.accent, fontSize: 12, ...FONTS.semibold, textAlign: 'center' },
  webOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#0B0D1A', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  webOverlayText: { color: COLORS.white, fontSize: 13, ...FONTS.medium, marginTop: 12 },
  errorTitle: { color: COLORS.white, fontSize: 16, ...FONTS.bold, marginBottom: 6 },
  errorBody: { color: 'rgba(255,255,255,0.65)', fontSize: 13, textAlign: 'center', ...FONTS.regular, marginBottom: 18 },
  retryBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 28, paddingVertical: 11, borderRadius: 12 },
  retryText: { color: COLORS.primary, fontSize: 14, ...FONTS.bold },
})
