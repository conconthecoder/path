import { GoalsProvider } from './goals.tsx'
import { RouterProvider, useRoute } from './router.tsx'
import { Shell } from './components/Shell.tsx'
import { ArchiveView } from './views/ArchiveView.tsx'
import { GoalView } from './views/GoalView.tsx'
import { HomeView } from './views/HomeView.tsx'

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
      ) : route.name === 'goal' ? (
        <GoalView id={route.id} />
      ) : (
        <HomeView />
      )}
    </div>
  )
}
