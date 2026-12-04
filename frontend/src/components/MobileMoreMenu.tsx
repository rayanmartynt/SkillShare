import { useEffect, useRef } from 'react'
import {
  BookOpen, CircleHelp, FolderKanban, LogOut, MessageCircle, Settings, UserRound, Users, X,
} from 'lucide-react'

const moreItems = [
  { label: 'Communities', icon: Users },
  { label: 'Projects', icon: FolderKanban },
  { label: 'Messages', icon: MessageCircle },
  { label: 'Books', icon: BookOpen },
  { label: 'Profile', icon: UserRound },
  { label: 'Settings', icon: Settings },
  { label: 'Help & Support', icon: CircleHelp },
]

export function MobileMoreMenu({ user, onSignOut, onNavigate, onClose }: {
  user: boolean
  onSignOut: () => void
  onNavigate: (label: string) => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    function dismissOutside(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', dismissOutside)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', dismissOutside)
    }
  }, [onClose])

  return <section className="mobile-more-menu" aria-label="More navigation">
    <div className="mobile-more-panel" ref={menuRef}>
      <div className="mobile-more-heading"><strong>More</strong><button type="button" onClick={onClose} aria-label="Close menu"><X size={18} /></button></div>
      {moreItems.map(({ label, icon: Icon }) => <button type="button" className="mobile-more-item" key={label} onClick={() => onNavigate(label)}>
        <Icon size={18} /><span>{label}</span>
      </button>)}
      {user && <button type="button" className="mobile-more-item sign-out" onClick={onSignOut}><LogOut size={18} /><span>Sign out</span></button>}
    </div>
  </section>
}
