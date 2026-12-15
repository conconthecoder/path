import { GoalsProvider } from './goals.tsx'
import { RouterProvider, useRoute } from './router.tsx'
import { Shell } from './components/Shell.tsx'
import { GoalView } from './views/GoalView.tsx'
import { GraphView } from './views/GraphView.tsx'
import { GoalsView } from './views/HomeView.tsx'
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
      {route.name === 'now' ? (
        <NowView />
      ) : route.name === 'graph' ? (
        <GraphView />
      ) : route.name === 'goals' || route.name === 'home' ? (
        <GoalsView />
      ) : route.name === 'settings' ? (
        <SettingsView section={route.section} />
      ) : route.name === 'goal' ? (
        <GoalView id={route.id} graph={route.graph} />
      ) : (
        <NowView />
      )}
    </div>
  )
}
