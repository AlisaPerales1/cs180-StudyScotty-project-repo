
import { useEffect, useState } from 'react';
import { Tabs, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { configureNotifications } from '../lib/reminders';
import { getAccessToken } from '../api/tokenStorage';
import { getModerationAccess } from '../api/moderation';

configureNotifications();

// SDK 58 redirects away from href: null tabs. Hide only the button so these
// routes remain reachable through redirects, links, and programmatic navigation.
/** @type {import('expo-router/js-tabs').TabsScreenOptions} */
const hiddenTabOptions = {
  tabBarButton: () => null,
  tabBarItemStyle: { display: 'none' },
};

export default function RootLayout() {
  const pathname = usePathname();
  const [isStaff, setIsStaff] = useState(false);

  useEffect(() => {
    let active = true;
    getAccessToken().then((token) => {
      if (!active) return;
      if (['/', '/login', '/signup'].includes(pathname)) { setIsStaff(false); return; }
      if (!token) { setIsStaff(false); router.replace('/login'); return; }
      getModerationAccess().then((access) => {
        if (active) setIsStaff(access.is_staff);
      }).catch(() => { if (active) setIsStaff(false); });
    }).catch(() => {
      if (active) { setIsStaff(false); router.replace('/login'); }
    });
    return () => { active = false; };
  }, [pathname]);

  return (
    <>
      <StatusBar style="dark" />

      <Tabs
        id="root"
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#2463a0',
        }}
      >
        <Tabs.Screen name="index" options={hiddenTabOptions} />
        <Tabs.Screen name="link-google" options={hiddenTabOptions} />
        <Tabs.Screen
          name="discovery"
          options={{ title: 'Discovery' }}
        />

        <Tabs.Screen
          name="sessions"
          options={{ title: 'Study Circles' }}
        />

        <Tabs.Screen
          name="profile"
          options={{ title: 'Profile' }}
        />

        <Tabs.Screen
          name="admin"
          options={isStaff ? { title: 'Admin' } : hiddenTabOptions}
        />

        <Tabs.Screen name="report" options={hiddenTabOptions} />
        <Tabs.Screen name="admin-reports" options={hiddenTabOptions} />

        <Tabs.Screen
          name="login"
          options={{
            ...hiddenTabOptions,
            tabBarStyle: { display: 'none' },
          }}
        />

        <Tabs.Screen
          name="signup"
          options={{
            ...hiddenTabOptions,
            tabBarStyle: { display: 'none' },
          }}
        />

        <Tabs.Screen
          name="spots/[id]/index"
          options={hiddenTabOptions}
        />

        <Tabs.Screen
          name="spots/[id]/reviews"
          options={hiddenTabOptions}
        />

        <Tabs.Screen name="spots/[id]/photo" options={hiddenTabOptions} />

        <Tabs.Screen name="sessions/new" options={hiddenTabOptions} />
        <Tabs.Screen name="sessions/[id]" options={hiddenTabOptions} />
      </Tabs>
    </>
  );
}
