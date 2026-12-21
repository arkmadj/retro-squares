import { useEffect } from 'react'

// Marks a title that changed while the tab was in the background
const UNSEEN = '● '

type TabTitleOptions = {
  // Mark the title until the player comes back to the tab
  alert?: boolean
}

// Shows a title that comes from live state, which the router can't know, and
// puts the router's title back afterwards, because the router only writes a
// title that has changed
export const useTabTitle = (
  title: string | undefined,
  { alert = false }: TabTitleOptions = {},
) => {
  useEffect(() => {
    if (!title) return
    const previous = document.title
    const marked = `${UNSEEN}${title}`
    document.title = alert && document.hidden ? marked : title
    // Coming back to the tab counts as seeing the title, so the mark goes
    const onVisible = () => {
      if (!document.hidden && document.title === marked) document.title = title
    }
    if (alert) document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      // The router writes the next page's title before this runs, so a title
      // that isn't this one is the router's, and it stays
      if (document.title === title || document.title === marked) {
        document.title = previous
      }
    }
  }, [title, alert])
}
