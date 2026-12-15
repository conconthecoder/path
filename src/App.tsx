import { GoalsProvider } from './goals.tsx'
import { RouterProvider, useRoute } from './router.tsx'
import { Shell } from './components/Shell.tsx'
import { ActivityView } from './views/ActivityView.tsx'
import { ArchiveView } from './views/ArchiveView.tsx'
import { AreaView } from './views/AreaView.tsx'
import { GoalView } from './views/GoalView.tsx'
import { GraphView } from './views/GraphView.tsx'
import { HistoryView } from './views/HistoryView.tsx'
import { GoalsView } from './views/HomeView.tsx'
import { MoneyView } from './views/MoneyView.tsx'
import { NowView } from './views/NowView.tsx'
import { SettingsView } from './views/SettingsView.tsx'

export default function App() {
  return (
    <GoalsProvider>
      <RouterProvider>
        <Shell>
          <Routes />
        </Shell>
      </RouterProvider>
    </GoalsProvider>
  )
}

function Routes() {
  const { route } = useRoute()
  const key = route.name === 'goal' ? route.id : route.name
  return (
    <div key={key}>
      {route.name === 'archive' ? (
        <ArchiveView />
      ) : route.name === 'now' ? (
        <NowView />
      ) : route.name === 'graph' ? (
        <GraphView />
      ) : route.name === 'goals' || route.name === 'home' ? (
        <GoalsView />
      ) : route.name === 'activity' ? (
        <ActivityView />
      ) : route.name === 'history' ? (
        <HistoryView />
      ) : route.name === 'modeling' ? (
        <AreaView area="modeling" />
      ) : route.name === 'cs' ? (
        <AreaView area="cs" />
      ) : route.name === 'money' ? (
        <MoneyView />
      ) : route.name === 'settings' ? (
        <SettingsView />
      ) : route.name === 'goal' ? (
        <GoalView id={route.id} graph={route.graph} />
      ) : (
        <NowView />
      )}
    </div>
  )
}
