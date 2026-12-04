import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { realtime } from './services/realtime'
import {
  createPost, getDashboard, listCommunities, listPosts, listSuggestedPeople, setFollowed,
} from './services/community'
import { motion } from 'framer-motion'
import {
  BookOpen, ChevronRight, CircleHelp, Compass, Flame,
  FolderKanban, GraduationCap, Home, LayoutList, LogOut,
  MessageCircle, Search, Settings, ShieldCheck,
  Trophy, UserRound, Users, X
} from 'lucide-react'
import './App.css'
import { CourseCover } from './components/CourseCover'
import { ProfilePicture, ProfilePictureViewer } from './components/ProfilePicture'
import { CallDialog } from './components/CallDialog'
import { useDirectCall } from './hooks/useDirectCall'
import { getCurrentUser, signIn, signOut, signUp, type AuthUser } from './services/auth'
import { enrollCourse, listCourses, listMyEnrollments } from './services/learning'
import { findPeople, listConversations, listProjects, startConversation, startMarketplaceCheckout, type PublicProfile } from './services/features'

const AccountSettings = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.AccountSettings })))
const CommunitiesScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.CommunitiesScreen })))
const CourseStudio = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.CourseStudio })))
const BooksScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.BooksScreen })))
const LearningPlayer = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.LearningPlayer })))
const MessagesScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.MessagesScreen })))
const MarketplaceCheckoutPage = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.MarketplaceCheckoutPage })))
const NotificationsButton = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.NotificationsButton })))
const PostCard = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.PostCard })))
const ProfileScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.ProfileScreen })))
const PublicProfileScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.PublicProfileScreen })))
const ProjectsScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.ProjectsScreen })))
const TutorialsScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.TutorialsScreen })))
const RoadmapsScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.RoadmapsScreen })))
const HelpSupportScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.HelpSupportScreen })))
const AdminDashboardScreen = lazy(() => import('./components/FeatureScreens').then((module) => ({ default: module.AdminDashboardScreen })))
const MobileMoreMenu = lazy(() => import('./components/MobileMoreMenu').then((module) => ({ default: module.MobileMoreMenu })))

const navItems = [
  { label: 'Home', icon: Home },
  { label: 'Explore', icon: Compass },
  { label: 'My Learning', icon: GraduationCap },
  { label: 'Books', icon: BookOpen },
  { label: 'Communities', icon: Users },
  { label: 'Projects', icon: FolderKanban },
  { label: 'Messages', icon: MessageCircle },
]

function App() {
  const queryClient = useQueryClient()
  const [activeNav, setActiveNav] = useState('Home')
  const [mobileChatOpen, setMobileChatOpen] = useState(false)
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)
  const [dark, setDark] = useState(() => localStorage.getItem('skillshare-theme') === 'dark')
  const [todayLabel] = useState(() => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase())
  const [search, setSearch] = useState('')
  const [exploreSection, setExploreSection] = useState<'Courses' | 'Tutorials' | 'Roadmaps'>('Courses')
  const [courseCreatorOpen, setCourseCreatorOpen] = useState(false)
  const [courseFilter, setCourseFilter] = useState('Popular')
  const [toast, setToast] = useState('')
  const [postDraft, setPostDraft] = useState('')
  const [postBusy, setPostBusy] = useState(false)
  const [postError, setPostError] = useState('')
  const [pendingFollowIds, setPendingFollowIds] = useState<string[]>([])
  const [user, setUser] = useState<AuthUser | null>(null)
  const directCall = useDirectCall(user?.id ?? null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'sign-in' | 'register'>('sign-in')
  const [authBusy, setAuthBusy] = useState(false)
  const [signOutBusy, setSignOutBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authForm, setAuthForm] = useState({ email: '', password: '', fullName: '', username: '' })
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<{ src: string; alt: string } | null>(null)
  const [enrollingCourse, setEnrollingCourse] = useState('')
  const [openCourseSlug, setOpenCourseSlug] = useState('')
  const [checkoutCourse, setCheckoutCourse] = useState('')
  const [purchaseError, setPurchaseError] = useState('')
  const [profileUsername, setProfileUsername] = useState('')
  const [profileReturnNav, setProfileReturnNav] = useState('Home')
  const [pendingConversationId, setPendingConversationId] = useState('')
  const [checkoutPage, setCheckoutPage] = useState<{ orderId: string; mode: 'test' | 'payment' } | null>(() => {
    const params = new URLSearchParams(window.location.search)
    const checkout = params.get('checkout')
    const orderId = params.get('orderId')
    if (!orderId) return null
    if (checkout === 'test') return { orderId, mode: 'test' }
    if (checkout === 'return' || checkout === 'cancelled') return { orderId, mode: 'payment' }
    return null
  })
  const catalogQuery = useQuery({
    queryKey: ['courses'],
    queryFn: () => listCourses(),
    refetchInterval: false,
    retry: false,
  })
  const enrollmentsQuery = useQuery({
    queryKey: ['my-enrollments', user?.id],
    queryFn: listMyEnrollments,
    enabled: Boolean(user),
    retry: false,
  })
  const communitiesQuery = useQuery({
    queryKey: ['communities', user?.id],
    queryFn: listCommunities,
    retry: false,
  })
  const conversationsQuery = useQuery({
    queryKey: ['conversations', user?.id],
    queryFn: listConversations,
    enabled: Boolean(user),
    retry: false,
  })
  const unreadMessageCount = conversationsQuery.data?.reduce((total, conversation) => total + conversation.unread_count, 0) ?? 0
  const unreadMessageLabel = unreadMessageCount > 99 ? '99+' : String(unreadMessageCount)
  const postsQuery = useQuery({
    queryKey: ['posts', user?.id],
    queryFn: listPosts,
    enabled: activeNav === 'Home',
    retry: false,
  })
  const peopleQuery = useQuery({
    queryKey: ['suggested-people', user?.id],
    queryFn: listSuggestedPeople,
    enabled: activeNav === 'Home' && Boolean(user),
    retry: false,
  })
  const dashboardQuery = useQuery({
    queryKey: ['dashboard', user?.id],
    queryFn: getDashboard,
    enabled: activeNav === 'Home' && Boolean(user),
    retry: false,
  })
  const projectSearchQuery = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: activeNav === 'Explore' || search.trim().length >= 2,
    retry: false,
  })
  const peopleSearchQuery = useQuery({
    queryKey: ['people-search', user?.id, search],
    queryFn: () => findPeople(search),
    enabled: Boolean(user && search.trim().length >= 2),
    retry: false,
  })

  useEffect(() => {
    localStorage.removeItem('skillshare-communities')
  }, [])

  useEffect(() => {
    realtime.connect()
    const handleDataChanged = ({ resource }: { resource: string }) => {
      if (resource === 'courses' || resource === 'enrollments') {
        void queryClient.invalidateQueries({ queryKey: ['courses'] })
        void queryClient.invalidateQueries({ queryKey: ['my-enrollments'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      }
      if (resource === 'dashboard') void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      if (resource === 'communities') void queryClient.invalidateQueries({ queryKey: ['communities'] })
      if (resource === 'posts') {
        void queryClient.invalidateQueries({ queryKey: ['posts'] })
        void queryClient.invalidateQueries({ queryKey: ['community-posts'] })
        void queryClient.invalidateQueries({ queryKey: ['post-comments'] })
        void queryClient.invalidateQueries({ queryKey: ['community-moderation'] })
      }
      if (resource === 'people') void queryClient.invalidateQueries({ queryKey: ['suggested-people'] })
      if (resource === 'projects') {
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
        void queryClient.invalidateQueries({ queryKey: ['project-comments'] })
      }
      if (resource === 'notifications') {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
        void queryClient.invalidateQueries({ queryKey: ['conversations'] })
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
      }
      if (resource === 'messages') {
        void queryClient.invalidateQueries({ queryKey: ['conversations'] })
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
      }
    }
    realtime.on('data:changed', handleDataChanged)
    return () => {
      realtime.off('data:changed', handleDataChanged)
      realtime.disconnect()
    }
  }, [queryClient, user?.id])

  useEffect(() => {
    getCurrentUser()
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch((error: Error) => {
        if (!error.message.includes('Sign in required') && !error.message.includes('Session expired')) {
          setToast(`API connection unavailable: ${error.message}`)
        }
      })
  }, [])

  useEffect(() => {
      if (user?.role === 'admin') {
        setActiveNav('Admin')
        setSearch('')
        setMobileMoreOpen(false)
      } else if (activeNav === 'Admin') {
        setActiveNav('Home')
      }
  }, [user?.role, activeNav])

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError('')
    try {
      const result = authMode === 'sign-in'
        ? await signIn(authForm.email, authForm.password)
        : await signUp(authForm.email, authForm.password, authForm.fullName, authForm.username)
      queryClient.clear()
      setUser(result.user)
      setAuthOpen(false)
      if (authMode === 'register') setActiveNav('Profile')
      setToast(authMode === 'sign-in'
        ? 'Signed in successfully'
        : 'Account created. Upload an identity document in Profile to verify your account.')
      window.setTimeout(() => setToast(''), 2600)
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not authenticate')
    } finally {
      setAuthBusy(false)
    }
  }

  function openMarketplaceCheckout(orderId: string, mode: 'test' | 'payment') {
    setCheckoutPage({ orderId, mode })
    window.history.replaceState({}, '', `${window.location.pathname}?checkout=${mode === 'test' ? 'test' : 'return'}&orderId=${encodeURIComponent(orderId)}`)
  }

  async function handlePaidCoursePurchase(courseId: string) {
    setPurchaseError('')
    if (!user) {
      setAuthMode('sign-in')
      setAuthError('Sign in before purchasing a course.')
      setAuthOpen(true)
      return
    }
    setCheckoutCourse(courseId)
    try {
      const checkout = await startMarketplaceCheckout('course', courseId)
      openMarketplaceCheckout(checkout.orderId, checkout.testMode ? 'test' : 'payment')
      setCheckoutCourse('')
    } catch (error) {
      setPurchaseError(error instanceof Error ? error.message : 'Could not start course checkout')
      setCheckoutCourse('')
    }
  }

  function closeMarketplaceCheckout() {
    window.history.replaceState({}, '', window.location.pathname)
    setCheckoutPage(null)
  }

  async function handleSignOut() {
    if (signOutBusy) return
    setSignOutBusy(true)
    try {
      await signOut()
      queryClient.clear()
      setUser(null)
      setAuthOpen(false)
      setActiveNav('Home')
      setToast('You have signed out')
      window.setTimeout(() => setToast(''), 2600)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not sign out')
      window.setTimeout(() => setToast(''), 3500)
    } finally {
      setSignOutBusy(false)
    }
  }

  async function handleEnroll(courseId: string) {
    if (!user) {
      setAuthMode('sign-in')
      setAuthError('Sign in before enrolling in a course.')
      setAuthOpen(true)
      return
    }
    setEnrollingCourse(courseId)
    try {
      await enrollCourse(courseId)
      await queryClient.invalidateQueries({ queryKey: ['my-enrollments'] })
      setToast('You are enrolled in this course')
      window.setTimeout(() => setToast(''), 2600)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not enroll in course')
      window.setTimeout(() => setToast(''), 3500)
    } finally {
      setEnrollingCourse('')
    }
  }

  async function openCourse(slug: string) {
    if (!user) {
      setAuthMode('sign-in')
      setAuthError('Sign in before starting a tutorial.')
      setAuthOpen(true)
      return
    }
    const course = catalogQuery.data?.find((item) => item.slug === slug)
    if (!course) {
      setToast('This tutorial is not available right now.')
      window.setTimeout(() => setToast(''), 3500)
      return
    }
    try {
      await enrollCourse(course.id)
      await queryClient.invalidateQueries({ queryKey: ['my-enrollments'] })
      setOpenCourseSlug(slug)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not open tutorial')
      window.setTimeout(() => setToast(''), 3500)
    }
  }

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !postDraft.trim()) return
    setPostBusy(true)
    setPostError('')
    try {
      await createPost(postDraft.trim())
      setPostDraft('')
      await queryClient.invalidateQueries({ queryKey: ['posts'] })
    } catch (error) {
      setPostError(error instanceof Error ? error.message : 'Could not publish post')
    } finally {
      setPostBusy(false)
    }
  }

  async function toggleFollow(personId: string, following: boolean) {
    if (!user) {
      setAuthMode('sign-in')
      setAuthOpen(true)
      return
    }
    setPendingFollowIds((current) => [...current, personId])
    try {
      await setFollowed(personId, !following)
      await queryClient.invalidateQueries({ queryKey: ['suggested-people'] })
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not update follow')
      window.setTimeout(() => setToast(''), 3500)
    } finally {
      setPendingFollowIds((current) => current.filter((id) => id !== personId))
    }
  }

  async function messageMember(profile: PublicProfile) {
    if (!user) {
      setAuthMode('sign-in')
      setAuthError('Sign in to contact this learner.')
      setAuthOpen(true)
      return
    }
    try {
      const { conversationId } = await startConversation(profile.id)
      setPendingConversationId(conversationId)
      setActiveNav('Messages')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not start conversation')
    }
  }

  function openPublicProfile(username: string) {
    setProfileReturnNav(activeNav)
    setProfileUsername(username)
    setActiveNav('Public Profile')
  }

  const searchableItems: { title: string; type: string; meta: string; username?: string }[] = [
    ...(catalogQuery.data ?? []).map((item) => ({ title: item.title, type: 'Course', meta: item.category })),
    ...(communitiesQuery.data ?? []).map((item) => ({ title: item.name, type: 'Community', meta: `${item.member_count} members` })),
    ...(peopleQuery.data ?? []).map((item) => ({ title: item.full_name, type: 'Person', meta: item.headline ?? item.username, username: item.username })),
    ...(peopleSearchQuery.data ?? []).map((item) => ({ title: item.full_name, type: 'Person', meta: item.headline ?? item.username, username: item.username })),
    ...(projectSearchQuery.data ?? []).map((item) => ({ title: item.title, type: 'Project', meta: item.full_name ?? item.username ?? 'Project' })),
  ]
  const searchResults = search.trim()
    ? searchableItems.filter((item) => `${item.title} ${item.type} ${item.meta}`.toLowerCase().includes(search.toLowerCase())).slice(0, 5)
    : []

  const standaloneCopy: Record<string, { title: string; description: string }> = {
    Explore: { title: 'Explore skills', description: 'Discover courses, creators, communities, and projects.' },
    'My Learning': { title: 'My learning', description: 'Continue your courses and track upcoming lessons.' },
    Books: { title: 'Developer bookshop', description: 'Buy digital and printed books on software development from community creators.' },
    Communities: { title: 'Communities', description: 'Learn together with people who share your interests.' },
    Projects: { title: 'Project workspace', description: 'Build, submit, and get feedback on real-world projects.' },
    Messages: { title: 'Messages', description: 'Connect privately with learners, mentors, and collaborators.' },
    Profile: { title: 'Your profile', description: 'Update your photo, public name, username, headline, and bio.' },
    'Public Profile': { title: profileUsername ? `@${profileUsername}` : 'Member profile', description: 'View this member’s profile, skills, and portfolio.' },
    Settings: { title: 'Account settings', description: 'Manage your account details, appearance, and password security.' },
    'Help & Support': { title: 'Help & support', description: 'Find quick answers or connect with other learners.' },
    Admin: { title: 'Admin dashboard', description: 'Review identity documents, users, courses, and books.' },
  }
  const isAdmin = user?.role === 'admin'
  const visibleNavItems = isAdmin ? [{ label: 'Admin', icon: ShieldCheck }] : navItems
  const filteredCatalogCourses = (catalogQuery.data ?? [])
    .filter((course) => {
      if (courseFilter === 'Beginner') return course.level === 'beginner'
      if (courseFilter === 'Free') return course.is_free
      if (courseFilter === 'Premium') return !course.is_free
      return true
    })
    .sort((a, b) => courseFilter === 'New'
      ? Date.parse(b.created_at) - Date.parse(a.created_at)
      : b.enrollment_count - a.enrollment_count)

  function updateTheme(nextDark: boolean) {
    setDark(nextDark)
    localStorage.setItem('skillshare-theme', nextDark ? 'dark' : 'light')
  }

  return (
    <div className={`${dark ? 'app dark' : 'app'}${activeNav === 'Messages' ? ' messages-active' : ''}${mobileChatOpen ? ' chat-mobile-open' : ''}${isAdmin ? ' admin-app' : ''}`}>
      <aside className="sidebar">
        <button className="brand" aria-label={isAdmin ? 'SkillShare administration' : 'SkillShare home'}>
          <span className="brand-mark"><BookOpen size={20} strokeWidth={2.5} /></span>
          <span>{isAdmin ? 'SkillShare Admin' : 'SkillShare'}</span>
        </button>

        <nav className="side-nav" aria-label={isAdmin ? 'Administrator navigation' : 'Main navigation'}>
          {visibleNavItems.map((item) => (
            <button
              key={item.label}
              className={`${activeNav === item.label ? 'nav-item active' : 'nav-item'}${item.label === 'Messages' ? ' message-nav-item' : ''}`}
              aria-label={item.label === 'Messages' && unreadMessageCount > 0 ? `Messages, ${unreadMessageCount} unread` : undefined}
              onClick={() => setActiveNav(item.label)}
            >
              <item.icon size={20} strokeWidth={1.9} />
              <span>{item.label}</span>
              {item.label === 'Messages' && unreadMessageCount > 0 && <span className="nav-badge message-unread-badge" aria-hidden="true">{unreadMessageLabel}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          {!isAdmin && <>
            <button className="nav-item" onClick={() => setActiveNav('Settings')}><Settings size={20} /><span>Settings</span></button>
            <button className="nav-item" onClick={() => setActiveNav('Profile')}><UserRound size={20} /><span>Profile</span></button>
            <button className="nav-item" onClick={() => setActiveNav('Help & Support')}><CircleHelp size={20} /><span>Help & Support</span></button>
          </>}
          {user && <button className="nav-item logout-nav-item" aria-label="Sign out" disabled={signOutBusy} onClick={() => void handleSignOut()}><LogOut size={20} /><span>{signOutBusy ? 'Signing out…' : 'Sign out'}</span></button>}
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          {isAdmin ? <div className="admin-console-label"><ShieldCheck size={18} /><span><small>RESTRICTED WORKSPACE</small><strong>Administration</strong></span></div> : <label className="search-box">
            <Search size={19} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courses, skills, people..."
            />
            <kbd>⌘ K</kbd>
            {searchResults.length > 0 && (
              <div className="search-results">
                {searchResults.map((result) => (
                  <button key={`${result.type}-${result.title}`} onClick={() => {
                    if (result.type === 'Person' && result.username) {
                      openPublicProfile(result.username)
                      setSearch('')
                      return
                    }
                    if (result.type === 'Course') {
                      setExploreSection('Courses')
                      setActiveNav('Explore')
                    }
                    if (result.type === 'Community') setActiveNav('Communities')
                    if (result.type === 'Project') setActiveNav('Projects')
                    setSearch(result.title)
                  }}>
                    <span className="search-result-icon"><Search size={14} /></span>
                    <span><strong>{result.title}</strong><small>{result.type} · {result.meta}</small></span>
                  </button>
                ))}
              </div>
            )}
          </label>}
          <div className="top-actions">
            {!isAdmin && <Suspense fallback={<span className="realtime-status">Notifications</span>}>
              <NotificationsButton user={user} />
            </Suspense>}
            {!isAdmin && <button className="top-avatar" onClick={() => {
              if (user?.avatar_url) {
                setProfilePhotoPreview({ src: user.avatar_url, alt: `${user.full_name}'s profile picture` })
              } else if (user) setActiveNav('Profile')
              else {
                setAuthOpen(true)
                setAuthError('')
              }
            }} aria-label={user?.avatar_url ? `View ${user.full_name}'s profile picture` : user ? 'Your profile' : 'Sign in'}>
              {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : <span className="avatar-placeholder">{user?.full_name.slice(0, 1).toUpperCase() ?? '?'}</span>}
            </button>}
            {profilePhotoPreview && <ProfilePictureViewer {...profilePhotoPreview} onClose={() => setProfilePhotoPreview(null)} />}
          </div>
        </header>

        <div className="content">
          <Suspense fallback={<p className="catalog-state" role="status">Loading…</p>}>
          {activeNav !== 'Home' ? (
            <section className={activeNav === 'Explore' && exploreSection === 'Roadmaps' ? 'standalone-page roadmap-page' : 'standalone-page'}>
              <div className="standalone-heading">
                <p className="eyebrow">SKILLSHARE</p>
                <h1>{standaloneCopy[activeNav]?.title}</h1>
                <p>{standaloneCopy[activeNav]?.description}</p>
              </div>
              {activeNav === 'Explore' && (
                <div className="filter-row explore-section-tabs" role="tablist" aria-label="Explore categories">
                  {(['Courses', 'Tutorials', 'Roadmaps'] as const).map((section) => (
                    <button
                      key={section}
                      type="button"
                      role="tab"
                      aria-selected={exploreSection === section}
                      className={exploreSection === section ? 'active' : ''}
                      onClick={() => setExploreSection(section)}
                    >
                      {section}
                    </button>
                  ))}
                </div>
              )}
              {activeNav === 'Admin' && user?.role === 'admin' ? (
                <AdminDashboardScreen />
              ) : activeNav === 'Public Profile' ? (
                <PublicProfileScreen
                  username={profileUsername}
                  viewer={user}
                  onMessage={(profile) => void messageMember(profile)}
                  onBack={() => setActiveNav(profileReturnNav)}
                  onEditProfile={() => setActiveNav('Profile')}
                  onViewProfile={(username) => openPublicProfile(username)}
                  onNeedSignIn={() => {
                    setAuthMode('sign-in')
                    setAuthError('Sign in to contact this learner.')
                    setAuthOpen(true)
                  }}
                />
              ) : activeNav === 'Messages' ? (
                <MessagesScreen
                  user={user}
                  initialConversationId={pendingConversationId}
                  onViewProfile={openPublicProfile}
                  onMobileChatChange={setMobileChatOpen}
                  callController={directCall}
                />
              ) : activeNav === 'Communities' ? (
                <CommunitiesScreen
                  user={user}
                  onViewProfile={openPublicProfile}
                  onNeedSignIn={() => {
                    setAuthMode('sign-in')
                    setAuthError('Sign in to create or join a community.')
                    setAuthOpen(true)
                  }}
                />
              ) : activeNav === 'My Learning' ? (
                enrollmentsQuery.isLoading ? (
                  <p className="catalog-state" role="status">Loading your enrollments…</p>
                ) : enrollmentsQuery.error ? (
                  <div className="catalog-state error" role="alert">
                    <p>{enrollmentsQuery.error.message}</p>
                    <button className="inline-action" onClick={() => {
                      setAuthMode('sign-in')
                      setAuthError('')
                      setAuthOpen(true)
                    }}>Sign in to view your courses</button>
                  </div>
                ) : enrollmentsQuery.data?.length ? (
                  <div className="standalone-grid catalog-grid">
                    {enrollmentsQuery.data.map((enrollment) => (
                      <article className="catalog-card" key={enrollment.id}>
                        <div className="catalog-image">
                          {enrollment.cover_url ? <img src={enrollment.cover_url} alt="" /> : <CourseCover title={enrollment.title} category={enrollment.category} />}
                          <span>{enrollment.category}</span>
                        </div>
                        <div className="catalog-body">
                          <h3>{enrollment.title}</h3>
                          <p>by {enrollment.creator_name} · {enrollment.completed_at ? 'Completed' : `${enrollment.level} · ${enrollment.estimated_minutes} min`}</p>
                          <div className="progress-row">
                            <div className="progress"><i style={{ width: `${enrollment.progress_percent}%` }} /></div>
                            <strong>{enrollment.progress_percent}%</strong>
                          </div>
                          <button className="feature-secondary" onClick={() => setOpenCourseSlug(enrollment.slug)}>Open course</button>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="catalog-state">
                    <p>You have not enrolled in a course yet.</p>
                    <button className="inline-action" onClick={() => {
                      setExploreSection('Courses')
                      setActiveNav('Explore')
                    }}>Explore courses</button>
                  </div>
                )
              ) : activeNav === 'Explore' ? (
                exploreSection === 'Tutorials' ? (
                  <TutorialsScreen onOpenCourse={(slug) => void openCourse(slug)} />
                ) : exploreSection === 'Roadmaps' ? (
                  <RoadmapsScreen onOpenCourse={(slug) => void openCourse(slug)} />
                ) : (
                <>
                  <CourseStudio
                    user={user}
                    onOpenCourse={setOpenCourseSlug}
                    createFormOpen={courseCreatorOpen}
                    onCreateFormOpenChange={setCourseCreatorOpen}
                  />
                  <div className="filter-row" aria-label="Course filters">
                    {['Popular', 'Beginner', 'Free', 'Premium', 'New'].map((filter) => (
                      <button className={courseFilter === filter ? 'active' : ''} key={filter} onClick={() => setCourseFilter(filter)}>{filter}</button>
                    ))}
                  </div>
                  {purchaseError && <p className="catalog-state error" role="alert">{purchaseError}</p>}
                  {catalogQuery.isLoading ? (
                    <p className="catalog-state" role="status">Loading courses from PostgreSQL…</p>
                  ) : catalogQuery.error ? (
                    <p className="catalog-state error" role="alert">Could not load courses: {catalogQuery.error.message}</p>
                  ) : filteredCatalogCourses.length === 0 ? (
                    <p className="catalog-state">No published courses match this filter yet.</p>
                  ) : (
                    <div className="standalone-grid catalog-grid">
                      {filteredCatalogCourses.map((course) => (
                        <article className="catalog-card" key={course.id}>
                          <div className="catalog-image">
                            {course.cover_url ? <img src={course.cover_url} alt="" /> : <CourseCover title={course.title} category={course.category} />}
                            <span>{course.category}</span>
                          </div>
                          <div className="catalog-body">
                            <h3>{course.title}</h3>
                            <p>by {course.creator_name}</p>
                            <div className="catalog-meta"><span>{course.lesson_count} lessons · {course.level}</span><strong>{course.enrollment_count.toLocaleString()} enrolled</strong></div>
                            <button disabled={enrollingCourse === course.id || checkoutCourse === course.id} onClick={() => {
                              const enrolled = enrollmentsQuery.data?.some((enrollment) => enrollment.slug === course.slug)
                              if (enrolled) setOpenCourseSlug(course.slug)
                              else if (course.is_free) void handleEnroll(course.id)
                              else void handlePaidCoursePurchase(course.id)
                            }}>
                              {enrollingCourse === course.id ? 'Enrolling…' : checkoutCourse === course.id ? 'Opening checkout…'
                                : enrollmentsQuery.data?.some((enrollment) => enrollment.slug === course.slug) ? 'Open course'
                                  : course.is_free ? user ? 'Enroll' : 'Sign in to enroll'
                                    : `Buy · ${(course.price_cents / 100).toFixed(2)} SLE`} <ChevronRight size={15} />
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </>
                )
              ) : activeNav === 'Projects' ? (
                <ProjectsScreen user={user} onViewProfile={openPublicProfile} />
              ) : activeNav === 'Books' ? (
                <BooksScreen user={user} onNeedSignIn={() => {
                  setAuthMode('sign-in')
                  setAuthError('Sign in to buy or sell developer books.')
                  setAuthOpen(true)
                }} onCheckout={(orderId, mode) => {
                  openMarketplaceCheckout(orderId, mode)
                }} onCreateCourse={() => {
                  setExploreSection('Courses')
                  setCourseCreatorOpen(true)
                  setActiveNav('Explore')
                }} />
              ) : activeNav === 'Profile' ? (
                user ? <ProfileScreen
                  user={user}
                  onUpdated={(updatedUser) => setUser((current) => current ? { ...current, ...updatedUser } : current)}
                  onOpenPortfolio={() => setActiveNav('Projects')}
                />
                  : <p className="catalog-state">Sign in to create and manage your public profile.</p>
              ) : activeNav === 'Settings' ? (
                user ? <AccountSettings user={user} dark={dark} onThemeChange={updateTheme} />
                  : <p className="catalog-state">Sign in to manage account settings.</p>
              ) : activeNav === 'Help & Support' ? (
                <HelpSupportScreen onNavigate={setActiveNav} />
              ) : (
                <p className="catalog-state">This section is not available yet.</p>
              )}
            </section>
          ) : (
          <>
          <section className="feed-column">
            <motion.section
              className="welcome"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div>
                <p className="eyebrow">{todayLabel}</p>
                <h1>{user ? `Welcome back, ${user.full_name}` : 'Welcome to SkillShare'} <span>👋</span></h1>
                <p className="welcome-copy">{user ? 'Your learning activity, updated from your account.' : 'Sign in to see your learning activity.'}</p>
              </div>
              <div className="streak-card">
                <span className="streak-icon"><Flame size={21} fill="currentColor" /></span>
                <div><strong>{dashboardQuery.data?.dashboard?.streak ?? 0} days</strong><small>Learning streak</small></div>
              </div>
            </motion.section>

            <section className="section-block">
              <div className="section-heading">
                <div><h2>Continue learning</h2><p>Pick up exactly where you left off</p></div>
                <button onClick={() => setActiveNav('My Learning')}>View all <ChevronRight size={16} /></button>
              </div>
              {!user ? (
                <p className="catalog-state">Sign in to see courses you are enrolled in.</p>
              ) : enrollmentsQuery.isLoading ? (
                <p className="catalog-state" role="status">Loading your learning…</p>
              ) : enrollmentsQuery.error ? (
                <p className="catalog-state error" role="alert">{enrollmentsQuery.error.message}</p>
              ) : enrollmentsQuery.data?.length ? (
                <div className="continue-grid">
                {enrollmentsQuery.data.slice(0, 3).map((course, index) => (
                  <motion.article
                    className="course-card"
                    key={course.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.08 }}
                  >
                    <div className="course-image">
                      {course.cover_url && <img src={course.cover_url} alt="" />}
                      <span>{course.category}</span>
                    </div>
                    <div className="course-body">
                      <h3>{course.title}</h3>
                      <p>by {course.creator_name}</p>
                      <div className="progress-row"><div className="progress"><i style={{ width: `${course.progress_percent}%` }} /></div><strong>{course.progress_percent}%</strong></div>
                      <div className="course-footer"><span>{course.lesson_count} lessons</span><button onClick={() => setOpenCourseSlug(course.slug)}>Continue <ChevronRight size={15} /></button></div>
                    </div>
                  </motion.article>
                ))}
              </div>
              ) : (
                <p className="catalog-state">You haven’t enrolled in any courses yet. Explore the catalog to get started.</p>
              )}
            </section>

            {/* <section className="section-block">
              <div className="section-heading">
                <div><h2>Explore courses</h2><p>Published courses from the learning catalog</p></div>
                <button onClick={() => {
                  setExploreSection('Courses')
                  setActiveNav('Explore')
                }}>View catalog <ChevronRight size={16} /></button>
              </div>
              {catalogQuery.isLoading ? (
                <p className="catalog-state" role="status">Loading courses…</p>
              ) : catalogQuery.error ? (
                <p className="catalog-state error" role="alert">{catalogQuery.error.message}</p>
              ) : (catalogQuery.data ?? []).filter((course) => !enrollmentsQuery.data?.some((enrollment) => enrollment.id === course.id)).slice(0, 3).length ? (
                <div className="recommend-grid">
                {(catalogQuery.data ?? []).filter((course) => !enrollmentsQuery.data?.some((enrollment) => enrollment.id === course.id)).slice(0, 3).map((course) => (
                  <article className="recommend-card" key={course.id}>
                    {course.cover_url && <img src={course.cover_url} alt="" />}
                    <div>
                      <span>{course.category}</span>
                      <h3>{course.title}</h3>
                      <p>{course.level} · {course.lesson_count} lessons</p>
                    </div>
                  </article>
                ))}
              </div>
              ) : (
                <p className="catalog-state">No other published courses are available yet.</p>
              )}
            </section> */}

            <section className="section-block feed-section">
              <div className="section-heading"><div><h2>Community feed</h2><p>Recent posts from learners</p></div></div>
              {user ? (
                <form className="post-composer" onSubmit={submitPost}>
                  <textarea value={postDraft} onChange={(event) => setPostDraft(event.target.value)} maxLength={10000} placeholder="Share something you’re learning…" aria-label="Write a post" />
                  <div><span>{postError}</span><button type="submit" disabled={postBusy || !postDraft.trim()}>{postBusy ? 'Publishing…' : 'Publish post'}</button></div>
                </form>
              ) : (
                <p className="catalog-state">Sign in to share with the community.</p>
              )}
              {postsQuery.isLoading ? (
                <p className="catalog-state" role="status">Loading community posts…</p>
              ) : postsQuery.error ? (
                <p className="catalog-state error" role="alert">{postsQuery.error.message}</p>
              ) : postsQuery.data?.length ? (
                postsQuery.data.map((post) => <PostCard key={post.id} post={post} user={user} onViewProfile={openPublicProfile} />)
              ) : (
                <p className="catalog-state">No posts yet. Be the first to share something you’re learning.</p>
              )}
            </section>
          </section>

          <aside className="right-rail">
            <section className="stats-card">
              <div className="stats-heading"><h3>Learning this week</h3></div>
              {dashboardQuery.data ? (
                <>
                  <div className="week-chart" aria-label="Weekly learning time">
                    {dashboardQuery.data.weeklyActivity.map((day) => {
                      const maxMinutes = Math.max(1, ...dashboardQuery.data.weeklyActivity.map((item) => item.minutes))
                      return <div key={day.label}><span style={{ height: `${Math.max(4, day.minutes / maxMinutes * 100)}%` }} className={day.minutes > 0 ? 'highlight' : ''} /><small>{day.label}</small></div>
                    })}
                  </div>
                  <div className="week-total"><strong>{dashboardQuery.data.dashboard?.minutes_this_week ?? 0} min</strong></div>
                </>
              ) : <p className="rail-empty">{user ? 'Learning stats will appear when you complete lessons.' : 'Sign in to track your learning.'}</p>}
            </section>

            <section className="goals-card">
              <div className="stats-heading"><h3>Daily goal</h3></div>
              {dashboardQuery.data?.dashboard ? (() => {
                const goal = dashboardQuery.data.dashboard.daily_goal_minutes
                const minutes = dashboardQuery.data.dashboard.minutes_today
                const progress = Math.min(100, Math.round(minutes / goal * 100))
                return <div className="goal-ring">
                  <div className="ring" style={{ background: `conic-gradient(var(--primary) 0 ${progress}%,var(--line) ${progress}% 100%)` }}><span>{progress}<small>%</small></span></div>
                  <div><strong>{minutes} of {goal} min</strong><p>{Math.max(0, goal - minutes)} minutes remaining today</p></div>
                </div>
              })() : <p className="rail-empty">{user ? 'No learning activity today.' : 'Sign in to set a learning goal.'}</p>}
            </section>

            <section className="achievement-card">
              <div className="stats-heading"><h3>Achievements</h3></div>
              {dashboardQuery.data?.badges.length ? dashboardQuery.data.badges.map((badge) => (
                <div className="achievement-row" key={badge.id}>
                  <span className="achievement-icon purple"><Trophy size={20} /></span>
                  <div><strong>{badge.name}</strong><p>{badge.description}</p></div>
                </div>
              )) : <p className="rail-empty">Earned badges will appear here.</p>}
            </section>

            <section className="people-card">
              <div className="stats-heading"><h3>People to follow</h3></div>
              {peopleQuery.isLoading ? <p className="rail-empty">Loading profiles…</p> : peopleQuery.error ? <p className="rail-empty">{user ? 'Could not load profiles.' : 'Sign in to discover people.'}</p> : peopleQuery.data?.length ? peopleQuery.data.map((person) => (
                <div className="person-row" key={person.id}>
                  {person.avatar_url
                    ? <ProfilePicture src={person.avatar_url} alt={`${person.full_name}'s profile picture`} className="person-row-avatar" />
                    : <span className="avatar-placeholder">{person.full_name.slice(0, 1).toUpperCase()}</span>}
                  <div><button className="person-profile-link" onClick={() => openPublicProfile(person.username)}><strong>{person.full_name}</strong></button><p>{person.headline ?? `@${person.username}`}</p></div>
                  <button aria-label={`Follow ${person.full_name}`} disabled={pendingFollowIds.includes(person.id)} onClick={() => void toggleFollow(person.id, false)}><UserRound size={16} /></button>
                </div>
              )) : <p className="rail-empty">{user ? 'No other profiles to suggest yet.' : 'Sign in to discover learners.'}</p>}
            </section>
          </aside>
          </>
          )}
          </Suspense>
        </div>
      </main>

      <nav className="mobile-nav" aria-label={isAdmin ? 'Administrator navigation' : 'Mobile navigation'}>
        {isAdmin ? <>
          <button className={activeNav === 'Admin' ? 'active' : ''} onClick={() => setActiveNav('Admin')}><ShieldCheck size={20} /><span>Admin</span></button>
          <button className={mobileMoreOpen ? 'active' : ''} aria-expanded={mobileMoreOpen} onClick={() => setMobileMoreOpen((open) => !open)}><LayoutList size={20} /><span>More</span></button>
        </> : <>
        <button className={activeNav === 'Home' ? 'active' : ''} onClick={() => setActiveNav('Home')}><Home size={20} /><span>Home</span></button>
        <button className={activeNav === 'Explore' ? 'active' : ''} onClick={() => setActiveNav('Explore')}><Compass size={20} /><span>Explore</span></button>
        <button className={activeNav === 'My Learning' ? 'active' : ''} onClick={() => setActiveNav('My Learning')}><GraduationCap size={20} /><span>Learn</span></button>
        <button className={activeNav === 'Messages' ? 'active' : ''} aria-label={unreadMessageCount > 0 ? `Messages, ${unreadMessageCount} unread` : 'Messages'} onClick={() => setActiveNav('Messages')}><MessageCircle size={20} /><span>Messages</span>{unreadMessageCount > 0 && <i className="mobile-unread-badge" aria-hidden="true">{unreadMessageLabel}</i>}</button>
        <button className={mobileMoreOpen ? 'active' : ''} aria-expanded={mobileMoreOpen} onClick={() => setMobileMoreOpen((open) => !open)}><LayoutList size={20} /><span>More</span></button>
        </>}
      </nav>
      {mobileMoreOpen && <Suspense fallback={null}><MobileMoreMenu user={Boolean(user)} admin={user?.role === 'admin'} onSignOut={() => {
        setMobileMoreOpen(false)
        void handleSignOut()
      }} onClose={() => setMobileMoreOpen(false)} onNavigate={(label) => {
        setActiveNav(label)
        setMobileMoreOpen(false)
      }} /></Suspense>}
      {checkoutPage && <Suspense fallback={<div className="marketplace-checkout-page"><section className="marketplace-checkout-panel"><p className="marketplace-checkout-state">Opening checkout…</p></section></div>}>
        <MarketplaceCheckoutPage
          orderId={checkoutPage.orderId}
          mode={checkoutPage.mode}
          user={user}
          onClose={closeMarketplaceCheckout}
          onNeedSignIn={() => {
            setAuthMode('sign-in')
            setAuthError('Sign in to continue checkout.')
            setAuthOpen(true)
          }}
        />
      </Suspense>}
      {openCourseSlug && <Suspense fallback={null}><LearningPlayer slug={openCourseSlug} user={user} onClose={() => setOpenCourseSlug('')} /></Suspense>}
      {authOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setAuthOpen(false)
        }}>
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close dialog"><X size={18} /></button>
            {user ? (
              <>
                <p className="eyebrow">YOUR ACCOUNT</p>
                <h2 id="auth-title">{user.full_name}</h2>
                <p className="auth-subtitle">{user.email}</p>
                <button className="auth-switch" onClick={() => {
                  setAuthOpen(false)
                  setActiveNav('Settings')
                }}>Manage account settings</button>
                <button className="auth-submit logout-button" disabled={signOutBusy} onClick={() => void handleSignOut()}>{signOutBusy ? 'Signing out…' : 'Sign out'}</button>
              </>
            ) : (
              <>
                <p className="eyebrow">SKILLSHARE ACCOUNT</p>
                <h2 id="auth-title">{authMode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h2>
                <p className="auth-subtitle">Your account is securely stored in PostgreSQL.</p>
                <form className="auth-form" onSubmit={submitAuth}>
                  {authMode === 'register' && (
                    <>
                      <label>Full name<input required minLength={2} maxLength={100} value={authForm.fullName} onChange={(event) => setAuthForm({ ...authForm, fullName: event.target.value })} autoComplete="name" /></label>
                      <label>Username<input required minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" value={authForm.username} onChange={(event) => setAuthForm({ ...authForm, username: event.target.value })} autoComplete="username" /></label>
                    </>
                  )}
                  <label>Email<input required type="email" maxLength={254} value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} autoComplete="email" /></label>
                  <label>Password<input required type="password" minLength={authMode === 'register' ? 10 : 1} maxLength={128} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} /></label>
                  {authError && <p className="auth-error" role="alert">{authError}</p>}
                  <button className="auth-submit" type="submit" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'sign-in' ? 'Sign in' : 'Create account'}</button>
                </form>
                <button className="auth-switch" onClick={() => {
                  setAuthMode(authMode === 'sign-in' ? 'register' : 'sign-in')
                  setAuthError('')
                }}>
                  {authMode === 'sign-in' ? 'New to SkillShare? Create an account' : 'Already registered? Sign in'}
                </button>
              </>
            )}
          </section>
        </div>
      )}
      {directCall.call && <CallDialog
        call={directCall.call}
        localStream={directCall.localStream}
        remoteStream={directCall.remoteStream}
        callError={directCall.callError}
        muted={directCall.muted}
        cameraEnabled={directCall.cameraEnabled}
        onAnswer={() => void directCall.answerCall()}
        onEnd={directCall.endCall}
        onToggleMicrophone={directCall.toggleMicrophone}
        onToggleCamera={directCall.toggleCamera}
      />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

export default App
