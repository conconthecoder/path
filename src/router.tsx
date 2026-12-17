import { createContext, useCallback, useContext, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { hrefFor, parseHash, redirectHash, type Route } from './routes.ts'

type RouterValue = {
  route: Route
  navigate: (href: string) => void
}

const RouterContext = createContext<RouterValue | null>(null)

function routeFromLocation(): Route {
  const next = redirectHash(window.location.hash)
  if (next && window.location.hash !== next) {
    window.history.replaceState(null, '', next)
    return parseHash(next)
  }
  return parseHash(window.location.hash)
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>(routeFromLocation)

  useEffect(() => {
    const apply = () => {
      setRoute(routeFromLocation())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', apply)
    window.addEventListener('popstate', apply)
    return () => {
      window.removeEventListener('hashchange', apply)
      window.removeEventListener('popstate', apply)
    }
  }, [])

  const navigate = useCallback((href: string) => {
    const next = href.startsWith('#') ? href : `#${href}`
    if (window.location.hash !== next) window.history.pushState(null, '', next)
    setRoute(parseHash(next))
    window.scrollTo(0, 0)
  }, [])

  return <RouterContext.Provider value={{ route, navigate }}>{children}</RouterContext.Provider>
}

export function useRoute(): RouterValue {
  const value = useContext(RouterContext)
  if (!value) throw new Error('useRoute must be used within RouterProvider')
  return value
}

export function Link({ href, onClick, ...props }: ComponentProps<'a'> & { href: string }) {
  const { navigate } = useRoute()
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented) return
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        navigate(href)
      }}
    />
  )
}

export { hrefFor }
