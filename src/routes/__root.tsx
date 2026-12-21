import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
  rootRouteId,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { BUTTON_VARIANTS } from '#/components/common/Button'
import { CRT_INIT_SCRIPT, CrtToggle } from '#/components/CrtToggle'
import { SoundToggle } from '#/components/SoundToggle'
import { THEME_INIT_SCRIPT, ThemeToggle } from '#/components/ThemeToggle'

import appCss from '../styles.css?url'

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        // Every page adds its own route to the matches, so the root route is
        // last only on a bad address. Deciding it here means the server sends
        // the 404 with this title too
        title:
          matches.at(-1)?.routeId === rootRouteId
            ? 'Page not found · Retro Squares'
            : 'Retro Squares',
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
      {
        rel: 'icon',
        type: 'image/svg+xml',
        href: '/favicon.svg',
      },
    ],
  }),
  shellComponent: RootDocument,
  // The page can be black, so the router's default black message might not be seen
  notFoundComponent: NotFound,
})

function NotFound() {
  return (
    <main className="min-h-svh flex flex-col items-center justify-center gap-4 p-4 text-center font-mono text-green-500">
      <h1 className="text-2xl font-bold uppercase tracking-widest">
        Page not found
      </h1>
      <Link to="/" className={`text-sm px-4 py-2 ${BUTTON_VARIANTS.secondary}`}>
        Home
      </Link>
    </main>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    // The CRT and theme scripts can set attributes here before React hydrates
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: CRT_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <ThemeToggle className="theme-toggle fixed left-2 top-2 z-40" />
        <CrtToggle />
        <SoundToggle className="sound-toggle fixed right-12 top-2 z-40 bg-black" />
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
