import { NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { ActivityIndicator, View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native'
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

// Icons
import { Home, Calendar, ClipboardList, Mail, User, MessageSquare } from 'lucide-react-native'

const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()

const TAB_ICONS = { Home, Reserve: Calendar, Bookings: ClipboardList, Mail }

// The 4 main tabs that live inside the pill
const PILL_TABS = ['Home', 'Reserve', 'Bookings', 'Mail']

function CustomTabBar({ state, descriptors, navigation }) {
  const { theme } = useTheme()
  const { setContactOpen } = useContact()

  const pillRoutes = state.routes.filter(r => PILL_TABS.includes(r.name))

  const blurTint = theme.type === 'dark' ? 'dark' : 'light'
  const blurIntensity = theme.type === 'dark' ? 65 : 85
  const glassBorder = theme.type === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.85)'

  return (
    <View style={styles.tabBarContainer}>
      {/* ── Main pill-shaped glass nav bar ── */}
      <View style={[styles.pillBarOuter, { borderColor: glassBorder }]}>
        <BlurView
          intensity={blurIntensity}
          tint={blurTint}
          experimentalBlurMethod="dimezis"
          style={styles.pillBlur}
        >
          <View style={[
            styles.pillBarInner,
            {
              backgroundColor: theme.type === 'dark'
                ? 'rgba(15, 17, 32, 0.65)'
                : 'rgba(255, 255, 255, 0.55)',
            },
          ]}>
            {pillRoutes.map((route) => {
              const realIndex = state.routes.indexOf(route)
              const focused = state.index === realIndex
              const Icon = TAB_ICONS[route.name]
              const activeColor = COLORS.primary
              const inactiveColor = theme.type === 'dark' ? 'rgba(255,255,255,0.45)' : COLORS.gray400
              const iconColor = focused ? activeColor : inactiveColor
              const labelColor = focused ? activeColor : inactiveColor

              return (
                <TouchableOpacity
                  key={route.key}
                  accessibilityRole="button"
                  accessibilityState={focused ? { selected: true } : {}}
                  onPress={() => {
                    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
                    if (!focused && !event.defaultPrevented) {
                      navigation.navigate(route.name)
                    }
                  }}
                  onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                  style={[styles.tabItem, focused && styles.tabItemActive]}
                  activeOpacity={0.75}
                >
                  <Icon size={18} color={iconColor} />
                  <Text style={[styles.tabLabel, { color: labelColor }, focused && styles.tabLabelActive]} numberOfLines={1}>
                    {route.name}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </BlurView>
      </View>

      {/* ── Separate circular glass Message button ── */}
      <View style={[styles.mailCircleOuter, { borderColor: glassBorder }]}>
        <BlurView
          intensity={blurIntensity}
          tint={blurTint}
          experimentalBlurMethod="dimezis"
          style={styles.mailCircleBlur}
        >
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setContactOpen(true)}
            style={[
              styles.mailCircleInner,
              {
                backgroundColor: theme.type === 'dark'
                  ? 'rgba(15, 17, 32, 0.65)'
                  : 'rgba(255, 255, 255, 0.55)',
              },
            ]}
            activeOpacity={0.75}
          >
            <MessageSquare
              size={22}
              color={theme.type === 'dark' ? theme.text : COLORS.primary}
            />
          </TouchableOpacity>
        </BlurView>
      </View>
    </View>
  )
}

function TabNavigator({ profile }) {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home" children={() => <HomeScreen profile={profile} />} />
      <Tab.Screen name="Reserve" children={({ route }) => <ReserveScreen profile={profile} route={route} />} />
      <Tab.Screen name="Bookings" children={() => <BookingsScreen profile={profile} />} />
      <Tab.Screen name="Mail" children={() => <MailScreen profile={profile} />} />
      <Tab.Screen name="Profile" children={() => <ProfileScreen profile={profile} />} />
    </Tab.Navigator>
  )
}

export default function Navigation() {
  const [user, setUser] = useState(undefined)
  const [profile, setProfile] = useState(null)

  useEffect(() => {
    let unsubProfile = null
    const unsubAuth = onAuthStateChanged(auth, u => {
      setUser(u)
      if (unsubProfile) { unsubProfile(); unsubProfile = null }
      if (u) {
        unsubProfile = onSnapshot(doc(db, 'users', u.uid), snap => {
          if (snap.exists()) setProfile({ uid: u.uid, ...snap.data() })
        })
      } else {
        setProfile(null)
      }
    })
    return () => { unsubAuth(); if (unsubProfile) unsubProfile() }
  }, [])

  if (user === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.primary }}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={{ color: COLORS.accent, marginTop: 12, fontSize: 14, fontWeight: '500' }}>Loading LCspace…</Text>
      </View>
    )
  }

  return (
    <ThemeProvider>
      <ContactProvider>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            {!user ? (
              <>
                <Stack.Screen name="Welcome" component={WelcomeScreen} />
                <Stack.Screen name="Login" component={LoginScreen} />
              </>
            ) : (
              <>
                <Stack.Screen name="Main" children={() => <TabNavigator profile={profile} />} />
                <Stack.Screen name="Cyberspace" component={CyberspaceScreen} />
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
    paddingHorizontal: 14,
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

  // ── Message circle (glass) ──
  mailCircleOuter: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    overflow: 'hidden',
    marginLeft: 10,
    // Shadow
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  mailCircleBlur: {
    flex: 1,
    borderRadius: 27,
    overflow: 'hidden',
  },
  mailCircleInner: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
})
