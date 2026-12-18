import { Stack } from 'expo-router';
import { AchievementsProvider } from '@/components/Badges';
import { NotificationsBridge } from '@/components/Notifications';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { MessagesProvider } from '@/lib/messages';

export default function AppLayout() {
  return (
    <AchievementsProvider>
    <MessagesProvider>
    <NotificationsBridge />
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 19 },
        headerShadowVisible: false,
        headerBackTitle: tx('Zpět'),
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="client/[id]" options={{ title: tx('KLIENT') }} />
      <Stack.Screen name="workout-new" options={{ title: tx('TRÉNINK') }} />
      <Stack.Screen name="sport-new" options={{ title: tx('SPORT') }} />
      <Stack.Screen name="round-timer" options={{ title: tx('KOLOVÝ ČASOVAČ') }} />
      <Stack.Screen name="belts" options={{ title: tx('PÁSKY') }} />
      <Stack.Screen name="session-new" options={{ title: tx('TERMÍN'), presentation: 'modal' }} />
      <Stack.Screen name="trainer/[id]" options={{ title: '' }} />
      <Stack.Screen name="profile-edit" options={{ title: tx('VEŘEJNÝ PROFIL') }} />
      <Stack.Screen name="food-add" options={{ title: tx('PŘIDAT JÍDLO'), presentation: 'modal' }} />
      <Stack.Screen name="nutrition-goals" options={{ title: tx('DENNÍ CÍLE'), presentation: 'modal' }} />
      <Stack.Screen name="meal-plan" options={{ title: tx('JÍDELNÍČEK') }} />
      <Stack.Screen name="plan-add" options={{ title: tx('NAPLÁNOVAT JÍDLO'), presentation: 'modal' }} />
      <Stack.Screen name="day-fill" options={{ title: tx('DOPLŇ MI DEN'), presentation: 'modal' }} />
      <Stack.Screen name="shopping" options={{ title: tx('NÁKUPNÍ SEZNAM') }} />
      <Stack.Screen name="body" options={{ title: tx('TĚLO A CÍL') }} />
      <Stack.Screen name="scan" options={{ title: tx('NASKENOVAT QR'), presentation: 'modal' }} />
      <Stack.Screen name="friends" options={{ title: tx('PŘÁTELÉ') }} />
      <Stack.Screen name="person/[id]" options={{ title: '' }} />
      <Stack.Screen name="social-profile" options={{ title: tx('MŮJ PROFIL') }} />
      <Stack.Screen name="post-new" options={{ title: tx('NOVÝ PŘÍSPĚVEK'), presentation: 'modal' }} />
      <Stack.Screen name="post/[id]" options={{ title: tx('PŘÍSPĚVEK') }} />
      <Stack.Screen name="team/[id]" options={{ title: '' }} />
      <Stack.Screen name="team-new" options={{ title: tx('TÝMOVÁ VÝZVA'), presentation: 'modal' }} />
      <Stack.Screen name="skills" options={{ title: tx('STROM DOVEDNOSTÍ') }} />
      <Stack.Screen name="shop" options={{ title: tx('OBCHOD') }} />
      <Stack.Screen name="gyms" options={{ title: tx('POSILOVNY') }} />
      <Stack.Screen name="gym/[id]" options={{ title: tx('POSILOVNA') }} />
      <Stack.Screen name="workout/[id]" options={{ title: tx('TRÉNINK') }} />
      <Stack.Screen name="gym-new" options={{ title: tx('PŘIDAT POSILOVNU') }} />
      <Stack.Screen name="gym-map" options={{ title: tx('MAPA POSILOVEN') }} />
      <Stack.Screen name="gym-claim" options={{ title: tx('PŘEVZÍT POSILOVNU') }} />
      <Stack.Screen name="gym-manage/[id]" options={{ title: tx('MOJE POSILOVNA') }} />
      <Stack.Screen name="class/[id]" options={{ title: tx('LEKCE') }} />
      <Stack.Screen name="classes" options={{ title: tx('LEKCE A TRÉNINKY') }} />
      <Stack.Screen name="class-edit" options={{ title: tx('LEKCE V ROZVRHU') }} />
      <Stack.Screen name="membership/[id]" options={{ title: tx('ČLENSTVÍ') }} />
      <Stack.Screen name="gym-join" options={{ title: tx('ČLENSTVÍ') }} />
      <Stack.Screen name="gym-member" options={{ title: tx('ČLEN') }} />
      <Stack.Screen name="gym-checkin/[id]" options={{ title: tx('VSTUP') }} />
      <Stack.Screen name="gym-stats/[id]" options={{ title: tx('STATISTIKY') }} />
      <Stack.Screen name="gym-report/[id]" options={{ title: tx('SOUHRN') }} />
      <Stack.Screen name="gym-kiosk/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="gym-door/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="gym-door-checkin" options={{ title: tx('VSTUP') }} />
      <Stack.Screen name="gym-plans/[id]" options={{ title: tx('PLÁNY') }} />
      <Stack.Screen name="gym-plan-edit" options={{ title: tx('PLÁN') }} />
      <Stack.Screen name="program/[id]" options={{ title: tx('PROGRAM') }} />
      <Stack.Screen name="program-edit" options={{ title: tx('PROGRAM') }} />
      <Stack.Screen name="gym-issue/[id]" options={{ title: tx('ZÁVADY') }} />
      <Stack.Screen name="event-edit" options={{ title: tx('AKCE') }} />
      <Stack.Screen name="gym-pt/[id]" options={{ title: tx('OSOBNÍ TRÉNINK') }} />
      <Stack.Screen name="gym-compete/[id]" options={{ title: tx('VÝZVY') }} />
      <Stack.Screen name="gym-challenge/[id]" options={{ title: tx('VÝZVA POSILOVNY') }} />
      <Stack.Screen name="gym-challenge-new" options={{ title: tx('VÝZVA POSILOVNY'), presentation: 'modal' }} />
      <Stack.Screen name="partner-new" options={{ title: tx('HLEDÁM PARŤÁKA'), presentation: 'modal' }} />
      <Stack.Screen name="group/[id]" options={{ title: tx('SKUPINA') }} />
      <Stack.Screen name="group-edit" options={{ title: tx('SKUPINA'), presentation: 'modal' }} />
      <Stack.Screen name="avatar" options={{ title: tx('MOJE POSTAVA') }} />
      <Stack.Screen name="meal/[id]" options={{ title: tx('ULOŽENÉ JÍDLO') }} />
      <Stack.Screen name="timeline" options={{ title: tx('ČASOVÁ OSA') }} />
      <Stack.Screen name="messages" options={{ title: tx('ZPRÁVY') }} />
      <Stack.Screen name="chat/[id]" options={{ title: '' }} />
      <Stack.Screen name="moderation" options={{ title: tx('NAHLÁŠENÍ') }} />
      <Stack.Screen name="admin-season" options={{ title: tx('SEZÓNA'), presentation: 'modal' }} />
      <Stack.Screen name="challenge/[id]" options={{ title: tx('VÝZVA') }} />
      <Stack.Screen name="group-challenge-new" options={{ title: tx('NOVÁ VÝZVA'), presentation: 'modal' }} />
      <Stack.Screen name="badges" options={{ title: tx('ODZNAKY') }} />
      <Stack.Screen name="leaderboard" options={{ title: tx('ŽEBŘÍČEK') }} />
      <Stack.Screen name="activity" options={{ title: tx('AKTIVITA') }} />
      <Stack.Screen name="challenge-new" options={{ title: tx('NOVÁ VÝZVA'), presentation: 'modal' }} />
    </Stack>
    </MessagesProvider>
    </AchievementsProvider>
  );
}
