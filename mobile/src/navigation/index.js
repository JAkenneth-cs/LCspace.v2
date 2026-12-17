import { NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { useEffect, useRef, useState } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { isRegistrationInProgress, subscribeRegistrationInProgress } from '../lib/authFlow'
import { ActivityIndicator, Alert, Animated, Dimensions, Easing, View, Text, StyleSheet, TouchableOpacity, Pressable, Platform, Modal, ScrollView } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BlurView } from 'expo-blur'
import { COLORS } from '../lib/theme'
import { ThemeProvider, useTheme } from '../lib/ThemeContext'
import { ContactProvider, useContact } from '../lib/ContactContext'

// Screens
import WelcomeScreen from '../screens/WelcomeScreen'
import LoginScreen from '../screens/LoginScreen'
import HomeScreen from '../screens/HomeScreen'
import ReserveScreen from '../screens/ReserveScreen'
import BookingsScreen from '../screens/BookingsScreen'
import MailScreen from '../screens/MailScreen'
import ProfileScreen from '../screens/ProfileScreen'
import CyberspaceScreen from '../screens/CyberspaceScreen'
import CalendarScreen from '../screens/CalendarScreen'

// Icons (Phosphor duotone/bold)
import {
  House, CalendarPlus, ClipboardText, CalendarBlank, Desktop,
  EnvelopeSimple, BellRinging, ChatCircleText, Books, BookOpenText,
  Question, Scales, GearSix, SquaresFour, X, WarningOctagon, SignOut,
} from 'phosphor-react-native'

const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()

const TAB_ICONS = { Home: House, Reserve: CalendarPlus, Bookings: ClipboardText, Mail: EnvelopeSimple }

// The 4 main tabs that live inside the pill
const PILL_TABS = ['Home', 'Reserve', 'Bookings', 'Mail']

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window')
const CIRCLE_DIAM = Math.ceil(Math.hypot(SCREEN_W, SCREEN_H) * 2.1)
const MENU_BTN_SIZE = 72
const MENU_MIN_SCALE = MENU_BTN_SIZE / CIRCLE_DIAM
const MENU_BTN_BOTTOM = Platform.OS === 'ios' ? 28 : 20

function CustomTabBar({ state, descriptors, navigation }) {
  const { theme } = useTheme()
  const { setContactOpen } = useContact()
  const [menuOpen, setMenuOpen] = useState(false)
  const circleScale = useRef(new Animated.Value(MENU_MIN_SCALE)).current
  const contentAnim = useRef(new Animated.Value(0)).current

  function openMenu() {
    circleScale.setValue(MENU_MIN_SCALE)
    contentAnim.setValue(0)
    setMenuOpen(true)
    Animated.parallel([
      Animated.timing(circleScale, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(contentAnim, {
        toValue: 1,
        duration: 220,
        delay: 60,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start()
  }

  function closeMenu(afterClose) {
    Animated.parallel([
      Animated.timing(contentAnim, {
        toValue: 0,
        duration: 120,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(circleScale, {
        toValue: MENU_MIN_SCALE,
        duration: 240,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      setMenuOpen(false)
      afterClose?.()
    })
  }

  const pillRoutes = state.routes.filter(r => PILL_TABS.includes(r.name))

  const blurTint = theme.type === 'dark' ? 'dark' : 'light'
  const blurIntensity = theme.type === 'dark' ? 50 : 60
  const glassBorder = theme.type === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.85)'
  const primaryIconColor = theme.type === 'dark' ? theme.text : COLORS.primary

  const MENU_SECTIONS = [
    {
      title: 'Booking & Spaces',
      items: [
        { label: 'Home', Icon: House, color: '#262367', bg: '#EEF0FA', onPress: () => navigation.navigate('Home') },
        { label: 'Reserve', Icon: CalendarPlus, color: '#2563EB', bg: '#DBEAFE', onPress: () => navigation.navigate('Reserve') },
        { label: 'Bookings', Icon: ClipboardText, color: '#059669', bg: '#D1FAE5', onPress: () => navigation.navigate('Bookings') },
        { label: 'Calendar', Icon: CalendarBlank, color: '#0284C7', bg: '#E0F2FE', onPress: () => navigation.navigate('Calendar') },
        { label: 'Cyberspace', Icon: Desktop, color: '#7C3AED', bg: '#EDE9FE', onPress: () => navigation.navigate('Cyberspace') },
      ],
    },
    {
      title: 'Communication',
      items: [
        { label: 'Mail', Icon: EnvelopeSimple, color: '#EA580C', bg: '#FFEDD5', onPress: () => navigation.navigate('Mail') },
        { label: 'Alerts', Icon: BellRinging, color: '#D97706', bg: '#FEF3C7', onPress: () => navigation.navigate('Home', { openNotifs: Date.now() }) },
        { label: 'Contact', Icon: ChatCircleText, color: '#262367', bg: '#FEF9C3', onPress: () => setContactOpen(true) },
      ],
    },
    {
      title: 'Resources & Account',
      items: [
        {
          label: 'Card Catalog',
          Icon: Books,
          color: '#9333EA',
          bg: '#F3E8FF',
          onPress: () => Alert.alert(
            'Library Catalog Coming Soon',
            'The Library Catalog is not available at the moment. This feature is currently under development and will be available soon.'
          ),
        },
        { label: 'Guide', Icon: BookOpenText, color: '#0D9488', bg: '#CCFBF1', onPress: () => navigation.navigate('Profile', { openModal: 'guide', ts: Date.now() }) },
        { label: 'Help', Icon: Question, color: '#4F46E5', bg: '#E0E7FF', onPress: () => navigation.navigate('Profile', { openModal: 'guide', ts: Date.now() }) },
        { label: 'Appeal Strike', Icon: Scales, color: '#DC2626', bg: '#FEE2E2', onPress: () => navigation.navigate('Profile', { openModal: 'appeal', ts: Date.now() }) },
        { label: 'Settings', Icon: GearSix, color: '#4B5563', bg: '#F3F4F6', onPress: () => navigation.navigate('Profile') },
      ],
    },
  ]

  return (
    <>
      <View style={styles.tabBarContainer} pointerEvents="box-none">
        {/* ── Single centered circular Menu button ── */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Menu"
          onPress={openMenu}
          style={({ pressed }) => [
            styles.mailCircleOuter,
            {
              borderColor: theme.type === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.06)',
              backgroundColor: menuOpen
                ? COLORS.accent
                : theme.type === 'dark'
                  ? 'rgba(22, 25, 45, 0.94)'
                  : 'rgba(255, 255, 255, 0.94)',
              opacity: pressed ? 0.85 : 1,
              transform: [{ scale: pressed ? 0.96 : 1 }],
            },
          ]}
        >
          <View style={styles.mailCircleInner}>
            <SquaresFour
              size={24}
              color={menuOpen ? COLORS.primary : primaryIconColor}
              weight="regular"
            />
            <Text style={[styles.menuCircleLabel, { color: menuOpen ? COLORS.primary : primaryIconColor }]}>
              Menu
            </Text>
          </View>
        </Pressable>
      </View>

      {/* ── All Categories Full-Screen Menu (expands from circle button) ── */}
      <Modal visible={menuOpen} transparent animationType="none" statusBarTranslucent onRequestClose={() => closeMenu()}>
        <View style={styles.menuFullWrap}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.menuCircleReveal,
              {
                backgroundColor: theme.type === 'dark' ? '#0B0D1A' : '#F8F9FD',
                transform: [{ scale: circleScale }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.menuFullContent,
              {
                opacity: contentAnim,
                transform: [
                  {
                    translateY: contentAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [12, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
              <View style={styles.menuHeader}>
                <Text style={[styles.menuTitle, { color: theme.text }]}>Menu</Text>
                <TouchableOpacity onPress={() => closeMenu()} style={[styles.menuCloseBtn, { backgroundColor: theme.type === 'dark' ? 'rgba(255,255,255,0.08)' : '#EAECF4' }]} activeOpacity={0.7}>
                  <X size={20} color={theme.textSub} weight="bold" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.menuScrollBody}>
                {MENU_SECTIONS.map((section) => (
                  <View key={section.title} style={styles.menuSection}>
                    <Text style={[styles.menuSectionTitle, { color: theme.textSub }]}>
                      {section.title}
                    </Text>
                    <View style={styles.menuGrid}>
                      {section.items.map(({ label, Icon, color, bg, onPress }) => (
                        <TouchableOpacity
                          key={label}
                          style={styles.menuGridItem}
                          activeOpacity={0.75}
                          onPress={() => closeMenu(onPress)}
                        >
                          <View style={[styles.menuIconTile, { backgroundColor: theme.type === 'dark' ? 'rgba(255,255,255,0.08)' : bg }]}>
                            <Icon size={24} color={theme.type === 'dark' ? COLORS.accent : color} weight="duotone" />
                          </View>
                          <Text style={[styles.menuItemLabel, { color: theme.text }]} numberOfLines={1}>
                            {label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </SafeAreaView>
          </Animated.View>
        </View>
      </Modal>
    </>
  )
}

function TabNavigator({ profile }) {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home" children={({ route }) => <HomeScreen profile={profile} route={route} />} />
      <Tab.Screen name="Reserve" children={({ route }) => <ReserveScreen profile={profile} route={route} />} />
      <Tab.Screen name="Bookings" children={() => <BookingsScreen profile={profile} />} />
      <Tab.Screen name="Mail" children={() => <MailScreen profile={profile} />} />
      <Tab.Screen name="Profile" children={({ route }) => <ProfileScreen profile={profile} route={route} />} />
    </Tab.Navigator>
  )
}

function AccountRestrictedScreen({ status }) {
  const meta = status === 'pending'
    ? {
        title: 'Account Pending Approval',
        body: 'Your registration is waiting for administrator approval. Please check back once an admin confirms your account.',
        color: '#D97706',
        bg: '#FEF3C7',
      }
    : status === 'rejected'
      ? {
          title: 'Registration Rejected',
          body: 'Your account registration was rejected. Please contact the LCspace administrator for assistance.',
          color: '#DC2626',
          bg: '#FEE2E2',
        }
      : status === 'SUSPENDED'
        ? {
            title: 'Account Suspended',
            body: 'Your account has been suspended. Please visit the LCspace admin desk to resolve or appeal your suspension.',
            color: '#DC2626',
            bg: '#FEE2E2',
          }
        : {
            title: 'Account Restricted',
            body: 'Your account is currently unavailable. Please contact the LCspace administrator.',
            color: '#DC2626',
            bg: '#FEE2E2',
          }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F8F9FD', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
      <View style={{ width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 24, padding: 28, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 20, elevation: 6 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: meta.bg, justifyContent: 'center', alignItems: 'center', marginBottom: 16 }}>
          <WarningOctagon size={32} color={meta.color} weight="duotone" />
        </View>
        <Text style={{ fontSize: 19, fontWeight: '800', color: '#111827', textAlign: 'center', marginBottom: 8 }}>{meta.title}</Text>
        <Text style={{ fontSize: 13.5, color: '#6B7280', textAlign: 'center', lineHeight: 20, marginBottom: 24 }}>{meta.body}</Text>
        <TouchableOpacity
          onPress={() => signOut(auth).catch(() => { })}
          activeOpacity={0.85}
          style={{ width: '100%', backgroundColor: COLORS.primary, paddingVertical: 14, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <SignOut size={16} color={COLORS.white} weight="bold" />
          <Text style={{ color: COLORS.white, fontSize: 14, fontWeight: '700' }}>Back to Sign In</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  )
}

export default function Navigation() {
  const [user, setUser] = useState(undefined)
  const [profile, setProfile] = useState(undefined)
  const [registering, setRegistering] = useState(() => isRegistrationInProgress())

  useEffect(() => subscribeRegistrationInProgress(setRegistering), [])

  useEffect(() => {
    let unsubProfile = null
    const unsubAuth = onAuthStateChanged(auth, u => {
      setUser(u)
      if (unsubProfile) { unsubProfile(); unsubProfile = null }
      if (u) {
        setProfile(undefined)
        unsubProfile = onSnapshot(doc(db, 'users', u.uid), snap => {
          if (snap.exists()) setProfile({ uid: u.uid, ...snap.data() })
          else setProfile(null)
        }, () => {
          setProfile(null)
        })
      } else {
        setProfile(null)
      }
    })
    return () => { unsubAuth(); if (unsubProfile) unsubProfile() }
  }, [])

  const showAuthStack = !user || registering

  if (user === undefined || (!showAuthStack && profile === undefined)) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.primary }}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={{ color: COLORS.accent, marginTop: 12, fontSize: 14, fontWeight: '500' }}>Loading LCspace…</Text>
      </View>
    )
  }

  if (!showAuthStack && profile?.status !== 'ACTIVE') {
    return (
      <ThemeProvider>
        <AccountRestrictedScreen status={profile?.status || 'restricted'} />
      </ThemeProvider>
    )
  }

  return (
    <ThemeProvider>
      <ContactProvider>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            {showAuthStack ? (
              <>
                <Stack.Screen name="Welcome" component={WelcomeScreen} />
                <Stack.Screen name="Login" component={LoginScreen} />
              </>
            ) : (
              <>
                <Stack.Screen name="Main" children={() => <TabNavigator profile={profile} />} />
                <Stack.Screen name="Cyberspace" component={CyberspaceScreen} />
                <Stack.Screen name="Calendar" component={CalendarScreen} />
              </>
            )}
          </Stack.Navigator>
        </NavigationContainer>
      </ContactProvider>
    </ThemeProvider>
  )
}

const styles = StyleSheet.create({
  tabBarContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: Platform.OS === 'ios' ? 24 : 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Pill bar (glass) ──
  pillBarOuter: {
    flex: 1,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    overflow: 'hidden',
    // Shadow
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  pillBlur: {
    flex: 1,
    borderRadius: 32,
    overflow: 'hidden',
  },
  pillBarInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },

  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 22,
    minWidth: 54,
  },
  tabItemActive: {
    backgroundColor: COLORS.accent,
    borderRadius: 22,
    paddingVertical: 5,
    paddingHorizontal: 14,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  tabLabelActive: {
    fontWeight: '800',
  },

  // ── Menu circle (glass, GoTyme-style) ──
  mailCircleOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    overflow: 'hidden',
    // Shadow
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  mailCircleBlur: {
    flex: 1,
    borderRadius: 36,
    overflow: 'hidden',
  },
  mailCircleInner: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuCircleLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 3,
  },
  menuFullWrap: {
    flex: 1,
    overflow: 'hidden',
  },
  menuCircleReveal: {
    position: 'absolute',
    width: CIRCLE_DIAM,
    height: CIRCLE_DIAM,
    borderRadius: CIRCLE_DIAM / 2,
    left: SCREEN_W / 2 - CIRCLE_DIAM / 2,
    bottom: MENU_BTN_BOTTOM + MENU_BTN_SIZE / 2 - CIRCLE_DIAM / 2,
  },
  menuFullContent: {
    flex: 1,
    paddingHorizontal: 20,
  },
  menuScrollBody: {
    paddingTop: 8,
    paddingBottom: 32,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    marginBottom: 22,
  },
  menuTitle: {
    fontSize: 22,
    fontWeight: '800',
  },
  menuCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuSection: {
    marginBottom: 14,
  },
  menuSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  menuGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  menuGridItem: {
    width: '25%',
    alignItems: 'center',
    marginBottom: 14,
  },
  menuIconTile: {
    width: 54,
    height: 54,
    borderRadius: 27,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  menuItemLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
})
