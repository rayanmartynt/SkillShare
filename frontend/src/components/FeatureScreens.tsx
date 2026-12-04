import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, BadgeCheck, Bell, BookOpen, Bookmark, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, Compass, CornerUpLeft, FileText, GraduationCap, MessageCircle, MessageSquare, MoreHorizontal, Pencil, Phone, PhoneMissed, Plus, Search, Send, Settings, Trash2, Users, Video, X } from 'lucide-react'
import type { AuthUser } from '../services/auth'
import {
  createPost, createCommunity, deleteCommunity, joinCommunity, leaveCommunity, listCommunities,
  listCommunityMembers, listCommunityPosts, listPendingCommunityPosts, moderatePost, setFollowed, setPostLiked,
  updateCommunity, updateCommunityMemberRole, type Community, type Post,
} from '../services/community'
import {
  addPostComment, addProjectComment, changePassword, completeLesson, completeLocalTestCheckout, createCourse, createMarketplaceBook, deleteMessage, deleteNotification, deleteProfilePicture, deleteProject,
  editMessage,
  findPeople, getAdminBookFileUrl, getAdminCourseReview, getAdminKycDocumentUrl, getCourseDetails, getDigitalBookDownloadUrl, getLessonDetails, getMarketplaceOrder, getMyKycVerification, getSellerPayoutProfile, getProjectComments, getPostComments,
  hideMarketplaceOrder, listAdminBookReviews, listAdminCourseReviews, listAdminKycSubmissions, listAdminUsers, listConversations, listCreatedCourses, listMessages, listNotifications, listProjects, listMarketplaceBooks, listMarketplaceOrders, listMyBooks,
  getPublicProfile, listProfileConnections, markNotificationsRead, publishCourse, saveProfile, saveProject, saveSellerPayoutProfile, sendMessage, startMarketplaceCheckout,
  reviewKycDocument, reviewMarketplaceContent, startConversation, startMarketplacePayment, submitLessonExercises, uploadDigitalBook, uploadCourseVideo, uploadImage, uploadKycDocument, uploadMessageAttachment,
  type AdminBookReview, type AdminCourseReview, type AdminKycSubmission, type AdminUser, type ChatMessage, type Comment, type Conversation, type KycDocumentType, type MarketplaceBook, type Notification, type Project, type PublicProfile,
} from '../services/features'
import { listCourses, listRoadmaps, type LearningRoadmap } from '../services/learning'
import { CourseCover } from './CourseCover'
import { ProfilePicture } from './ProfilePicture'
import type { DirectCallController } from '../hooks/useDirectCall'
import './FeatureScreens.css'

type Props = { user: AuthUser | null }

type CommunityProfileDraft = {
  id: string
  name: string
  description: string
  logoUrl: string
  coverUrl: string
  privacy: 'public' | 'private'
  postsRequireApproval: boolean
}

type CourseModuleDraft = {
  title: string
  lessons: { title: string; contentType: string; videoUrl?: string; notes: string; durationMinutes: number }[]
}

export function ImageUpload({ value, onChange, label = 'Cover image' }: { value: string; onChange: (value: string) => void; label?: string }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function handleUpload(file?: File) {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const result = await uploadImage(file)
      onChange(result.url)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload image')
    } finally {
      setUploading(false)
    }
  }

  return (
    <label className="feature-field">
      {label}
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder="Paste an image URL or upload one" type="text" />
      <span className="upload-row">
        <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={uploading} onChange={(event) => void handleUpload(event.target.files?.[0])} />
        <small>{uploading ? 'Uploading…' : 'JPEG, PNG, GIF or WebP · 5 MB max · stored on this server'}</small>
      </span>
      {error && <small className="feature-error">{error}</small>}
    </label>
  )
}

function CourseVideoUpload({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function handleUpload(file?: File) {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const result = await uploadCourseVideo(file)
      onChange(result.url)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload video')
    } finally {
      setUploading(false)
    }
  }

  return <div className="feature-field">
    Lesson video (optional)
    <input type="text" inputMode="url" value={value} onChange={(event) => onChange(event.target.value)} placeholder="Paste an MP4/WebM or hosted video URL" />
    <span className="upload-row">
      <input type="file" accept="video/mp4,video/webm" disabled={uploading} onChange={(event) => void handleUpload(event.target.files?.[0])} />
      <small>{uploading ? 'Uploading…' : 'Upload MP4 or WebM · 100 MB max · private to enrolled learners'}</small>
    </span>
    {error && <small className="feature-error">{error}</small>}
  </div>
}

function SellerPayoutSettings({ user }: Props) {
  const payoutQuery = useQuery({
    queryKey: ['seller-payout-profile', user?.id],
    queryFn: getSellerPayoutProfile,
    enabled: Boolean(user),
    retry: false,
  })
  const [walletPhone, setWalletPhone] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function savePayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await saveSellerPayoutProfile(walletPhone ?? payoutQuery.data?.wallet_phone ?? '')
      await payoutQuery.refetch()
      setNotice('Seller payout details saved securely.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save payout details')
    } finally {
      setBusy(false)
    }
  }

  return <form className="feature-panel feature-form" onSubmit={(event) => void savePayout(event)}>
    <div><h2>Seller payouts</h2><p>Set the Sierra Leone mobile wallet where your seller earnings should be sent through Monime. Enter +232 followed by your number, or use a local number starting with 0.</p></div>
    {payoutQuery.error && <p className="feature-error" role="alert">{payoutQuery.error.message}</p>}
    <label className="feature-field">Mobile wallet number
      <input required type="tel" inputMode="tel" autoComplete="tel" placeholder="+232761234567 or 0761234567" value={walletPhone ?? payoutQuery.data?.wallet_phone ?? ''} onChange={(event) => setWalletPhone(event.target.value)} />
    </label>
    {notice && <p className="feature-success" role="status"><Check size={16} />{notice}</p>}
    {error && <p className="feature-error" role="alert">{error}</p>}
    <button className="feature-primary" disabled={busy || payoutQuery.isLoading}>{busy ? 'Saving…' : 'Save payout details'}</button>
  </form>
}

function MarketplaceDevelopmentNotice() {
  return <section className="feature-panel marketplace-development-notice">
    <div><h2>Development checkout</h2><p>Purchases are local test orders. No payment is collected and no seller payout is sent. Buyers review the order and confirm it on the checkout screen.</p></div>
  </section>
}

export function CourseStudio({ user, onOpenCourse, createFormOpen, onCreateFormOpenChange }: Props & {
  onOpenCourse: (slug: string) => void
  createFormOpen: boolean
  onCreateFormOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const coursesQuery = useQuery({
    queryKey: ['created-courses', user?.id],
    queryFn: listCreatedCourses,
    enabled: Boolean(user),
    retry: false,
  })
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [level, setLevel] = useState('beginner')
  const [coverUrl, setCoverUrl] = useState('')
  const [isFree, setIsFree] = useState(true)
  const [price, setPrice] = useState('')
  const [modules, setModules] = useState<CourseModuleDraft[]>([
    { title: 'Getting started', lessons: [{ title: 'Introduction', contentType: 'article', videoUrl: '', notes: '', durationMinutes: 10 }] },
  ])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!coverUrl.trim()) throw new Error('Add a course cover image that represents your course before saving.')
      if (!isFree && (!Number.isFinite(Number(price)) || Number(price) <= 0)) throw new Error('Enter a course price greater than zero.')
      await createCourse({
        title, description, category, level, coverUrl, isFree,
        priceCents: isFree ? 0 : Math.round(Number(price) * 100),
        modules,
      })
      setTitle('')
      setDescription('')
      setCategory('')
      setCoverUrl('')
      setIsFree(true)
      setPrice('')
      await queryClient.invalidateQueries({ queryKey: ['created-courses'] })
      setNotice('Draft saved. It will appear in the catalog after publishing.')
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not create course')
    } finally {
      setBusy(false)
    }
  }

  async function handlePublish(courseId: string) {
    setError('')
    try {
      await publishCourse(courseId)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['created-courses'] }),
        queryClient.invalidateQueries({ queryKey: ['courses'] }),
      ])
      setNotice('Submitted for admin review. The course will appear in the catalog after approval.')
    } catch (publishError) {
      setError(publishError instanceof Error ? publishError.message : 'Could not publish course')
    }
  }

  if (!user) return <p className="catalog-state">Sign in to create and teach a course.</p>

  return (
    <div className="feature-stack">
      {import.meta.env.DEV ? <MarketplaceDevelopmentNotice /> : <SellerPayoutSettings user={user} />}
      <button
        type="button"
        className="feature-primary seller-form-toggle"
        aria-expanded={createFormOpen}
        aria-controls={createFormOpen ? 'course-creation-form' : undefined}
        onClick={() => onCreateFormOpenChange(!createFormOpen)}
      >{createFormOpen ? 'Close course form' : 'Create a course'}</button>
      {createFormOpen && <form id="course-creation-form" className="feature-panel feature-form" onSubmit={(event) => void submit(event)}>
        <div><h2>Create a course</h2><p>Add a course-specific cover, upload lesson videos, and choose free or paid access. Courses are saved as drafts before you publish them.</p></div>
        <label className="feature-field">Course title<input required minLength={3} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="feature-field">Description<textarea maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        <div className="feature-form-grid">
          <label className="feature-field">Category<input required minLength={2} maxLength={80} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
          <label className="feature-field">Level<select value={level} onChange={(event) => setLevel(event.target.value)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
        </div>
        <label className="feature-checkbox"><input type="checkbox" checked={!isFree} onChange={(event) => setIsFree(!event.target.checked)} /> Sell this course</label>
        {!isFree && <label className="feature-field">Price (SLE)<input type="number" min="0.01" max="1000000" step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} /></label>}
        <ImageUpload value={coverUrl} onChange={setCoverUrl} label="Course cover image (required)" />
        {modules.map((module, moduleIndex) => (
          <fieldset className="feature-fieldset" key={moduleIndex}>
            <legend>Module {moduleIndex + 1}</legend>
            <label className="feature-field">Module title<input required value={module.title} onChange={(event) => setModules((current) => current.map((item, index) => index === moduleIndex ? { ...item, title: event.target.value } : item))} /></label>
            {module.lessons.map((lesson, lessonIndex) => (
              <div className="feature-lesson-draft" key={lessonIndex}>
                <label className="feature-field">Lesson title<input required value={lesson.title} onChange={(event) => setModules((current) => current.map((item, index) => index === moduleIndex ? {
                  ...item, lessons: item.lessons.map((entry, entryIndex) => entryIndex === lessonIndex ? { ...entry, title: event.target.value } : entry),
                } : item))} /></label>
                <label className="feature-field">Lesson text<textarea required value={lesson.notes} onChange={(event) => setModules((current) => current.map((item, index) => index === moduleIndex ? {
                  ...item, lessons: item.lessons.map((entry, entryIndex) => entryIndex === lessonIndex ? { ...entry, notes: event.target.value } : entry),
                } : item))} /></label>
                <label className="feature-field">Lesson type
                  <select value={lesson.contentType} onChange={(event) => setModules((current) => current.map((item, index) => index === moduleIndex ? {
                    ...item, lessons: item.lessons.map((entry, entryIndex) => entryIndex === lessonIndex ? { ...entry, contentType: event.target.value } : entry),
                  } : item))}>
                    <option value="article">Article</option><option value="video">Video</option><option value="assignment">Assignment</option><option value="project">Project</option>
                  </select>
                </label>
                <CourseVideoUpload value={lesson.videoUrl ?? ''} onChange={(videoUrl) => setModules((current) => current.map((item, index) => index === moduleIndex ? {
                  ...item, lessons: item.lessons.map((entry, entryIndex) => entryIndex === lessonIndex ? { ...entry, videoUrl } : entry),
                } : item))} />
              </div>
            ))}
            <button type="button" className="feature-secondary" onClick={() => setModules((current) => current.map((item, index) => index === moduleIndex ? {
              ...item, lessons: [...item.lessons, { title: '', contentType: 'article', videoUrl: '', notes: '', durationMinutes: 10 }],
            } : item))}>Add lesson</button>
          </fieldset>
        ))}
        <button type="button" className="feature-secondary" onClick={() => setModules((current) => [...current, {
          title: '', lessons: [{ title: '', contentType: 'article', videoUrl: '', notes: '', durationMinutes: 10 }],
        }])}>Add module</button>
        {notice && <p className="feature-success" role="status"><Check size={16} />{notice}</p>}
        {error && <p className="feature-error" role="alert">{error}</p>}
        <button className="feature-primary" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
      </form>}

      <section className="feature-panel">
        <div><h2>Your courses</h2><p>Manage your drafts and published courses.</p></div>
        {coursesQuery.isLoading ? <p className="rail-empty">Loading your courses…</p> : coursesQuery.error
          ? <p className="feature-error">{coursesQuery.error.message}</p>
          : coursesQuery.data?.length ? <div className="feature-list">
            {coursesQuery.data.map((course) => (
              <article className="feature-list-row" key={course.id}>
                  <div><strong>{course.title}</strong><small>{course.category} · {course.lesson_count} lessons · {course.status} · {course.is_free ? 'Free' : `${(course.price_cents / 100).toFixed(2)} SLE`}</small></div>
                <div className="feature-actions">
                  {(course.status === 'draft' || course.status === 'rejected') && <button className="feature-secondary" onClick={() => void handlePublish(course.id)}>{course.status === 'rejected' ? 'Resubmit for review' : 'Submit for review'}</button>}
                  {course.status === 'published' && <button className="feature-secondary" onClick={() => onOpenCourse(course.slug)}>Preview</button>}
                </div>
                {course.review_feedback && <small className="feature-error">{course.review_feedback}</small>}
              </article>
            ))}
          </div> : <p className="rail-empty">You have not created a course yet.</p>}
      </section>
    </div>
  )
}

export function TutorialsScreen({ onOpenCourse }: { onOpenCourse: (slug: string) => void }) {
  const coursesQuery = useQuery({ queryKey: ['courses'], queryFn: () => listCourses(), retry: false })
  const tutorials = (coursesQuery.data ?? []).filter((course) => course.is_free && ['Web Development', 'Programming', 'Databases'].includes(course.category))
  return <section className="tutorial-library">
    <div className="tutorial-intro">
      <p className="eyebrow">FREE, STEP-BY-STEP LEARNING</p>
      <h2>Choose a tutorial</h2>
      <p>Learn a topic, see a code example, try practice questions, and earn XP as you complete lessons.</p>
    </div>
    {coursesQuery.isLoading ? <p className="catalog-state">Loading tutorials…</p>
      : coursesQuery.error ? <p className="feature-error">{coursesQuery.error.message}</p>
        : tutorials.length ? <div className="standalone-grid catalog-grid">
          {tutorials.map((course) => <article className="catalog-card tutorial-card" key={course.id}>
            <div className="catalog-image"><CourseCover title={course.title} category={course.category} /><span>{course.category}</span></div>
            <div className="catalog-body">
              <span className="tutorial-level">{course.level} · Free</span>
              <h3>{course.title}</h3>
              <p>{course.description}</p>
              <div className="catalog-meta"><span>{course.lesson_count} lessons</span><span>{course.estimated_minutes} min</span></div>
              <button onClick={() => onOpenCourse(course.slug)}>Start tutorial <ChevronRight size={15} /></button>
            </div>
          </article>)}
        </div> : <p className="catalog-state">Tutorials are not available yet. Apply the database migrations to load them.</p>}
  </section>
}

export function BooksScreen({ user, onNeedSignIn, onCheckout, onCreateCourse }: Props & {
  onNeedSignIn: () => void
  onCheckout: (orderId: string, mode: 'test' | 'payment') => void
  onCreateCourse: () => void
}) {
  const queryClient = useQueryClient()
  const booksQuery = useQuery({ queryKey: ['marketplace-books'], queryFn: listMarketplaceBooks, retry: false })
  const myBooksQuery = useQuery({ queryKey: ['my-books', user?.id], queryFn: listMyBooks, enabled: Boolean(user), retry: false })
  const ordersQuery = useQuery({ queryKey: ['marketplace-orders', user?.id], queryFn: listMarketplaceOrders, enabled: Boolean(user), retry: false })
  const [bookFormOpen, setBookFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [authorName, setAuthorName] = useState(user?.full_name ?? '')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('Programming')
  const [format, setFormat] = useState<'digital' | 'print'>('digital')
  const [coverUrl, setCoverUrl] = useState('')
  const [digitalFileId, setDigitalFileId] = useState('')
  const [digitalFileName, setDigitalFileName] = useState('')
  const [price, setPrice] = useState('')
  const [uploadingBook, setUploadingBook] = useState(false)
  const [creatingBook, setCreatingBook] = useState(false)
  const [buyingBook, setBuyingBook] = useState('')
  const [checkoutError, setCheckoutError] = useState('')
  const [shippingBookId, setShippingBookId] = useState('')
  const [shipping, setShipping] = useState({ fullName: user?.full_name ?? '', phone: '', address: '', city: '', region: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [hidingOrderId, setHidingOrderId] = useState('')
  const [orderError, setOrderError] = useState('')

  async function handleBookFile(file?: File) {
    if (!file) return
    setUploadingBook(true)
    setError('')
    try {
      const upload = await uploadDigitalBook(file)
      setDigitalFileId(upload.id)
      setDigitalFileName(upload.fileName)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload the book file')
    } finally {
      setUploadingBook(false)
    }
  }

  async function submitBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) {
      onNeedSignIn()
      return
    }
    setCreatingBook(true)
    setError('')
    setNotice('')
    try {
      if (!coverUrl.trim()) throw new Error('Add a cover image for your book.')
      if (format === 'digital' && !digitalFileId) throw new Error('Upload the PDF or EPUB file before listing a digital book.')
      const result = await createMarketplaceBook({
        title, authorName, description, category, format, coverUrl,
        digitalFileId: format === 'digital' ? digitalFileId : null,
        priceCents: Math.round(Number(price) * 100),
      })
      setTitle('')
      setDescription('')
      setCoverUrl('')
      setDigitalFileId('')
      setDigitalFileName('')
      setPrice('')
      setNotice(`${result.book.title} was submitted for admin review. It will appear in the bookshop after approval.`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['marketplace-books'] }),
        queryClient.invalidateQueries({ queryKey: ['my-books'] }),
      ])
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not list your book')
    } finally {
      setCreatingBook(false)
    }
  }

  async function buyBook(book: MarketplaceBook, shippingAddress?: typeof shipping | null) {
    setCheckoutError('')
    if (!user) {
      onNeedSignIn()
      return
    }
    setBuyingBook(book.id)
    setError('')
    try {
      const checkout = await startMarketplaceCheckout('book', book.id, shippingAddress)
      setBuyingBook('')
      onCheckout(checkout.orderId, checkout.testMode ? 'test' : 'payment')
    } catch (checkoutError) {
      setCheckoutError(checkoutError instanceof Error ? checkoutError.message : 'Could not start book checkout')
      setBuyingBook('')
    }
  }

  async function hideOrder(orderId: string) {
    setHidingOrderId(orderId)
    setOrderError('')
    try {
      await hideMarketplaceOrder(orderId)
      await queryClient.invalidateQueries({ queryKey: ['marketplace-orders', user?.id] })
    } catch (hideError) {
      setOrderError(hideError instanceof Error ? hideError.message : 'Could not hide this order')
    } finally {
      setHidingOrderId('')
    }
  }

  const myBookOrders = ordersQuery.data?.filter((order) => order.product_type === 'book' && order.buyer_id === user?.id) ?? []
  const sales = ordersQuery.data?.filter((order) => order.product_type === 'book' && order.seller_id === user?.id) ?? []

  return <div className="feature-stack">
    {user && (import.meta.env.DEV ? <MarketplaceDevelopmentNotice /> : <SellerPayoutSettings user={user} />)}
    {user && <div className="seller-form-actions">
      <button
        type="button"
        className="feature-primary seller-form-toggle"
        aria-expanded={bookFormOpen}
        aria-controls={bookFormOpen ? 'book-listing-form' : undefined}
        onClick={() => setBookFormOpen((open) => !open)}
      >{bookFormOpen ? 'Close book form' : 'Sell a book'}</button>
      <button type="button" className="feature-secondary seller-form-toggle" onClick={onCreateCourse}>Create a course</button>
    </div>}
    {user && bookFormOpen && <form id="book-listing-form" className="feature-panel feature-form" onSubmit={(event) => void submitBook(event)}>
      <div><h2>Sell a developer book</h2><p>List your programming book for digital delivery or print delivery. Digital files are available to sellers and buyers after checkout is completed.</p></div>
      <label className="feature-field">Book title<input required minLength={3} maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="feature-field">Author name<input required minLength={2} maxLength={120} value={authorName} onChange={(event) => setAuthorName(event.target.value)} /></label>
      <label className="feature-field">Description<textarea maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className="feature-form-grid">
        <label className="feature-field">Category<input required minLength={2} maxLength={80} value={category} onChange={(event) => setCategory(event.target.value)} /></label>
        <label className="feature-field">Book format<select value={format} onChange={(event) => setFormat(event.target.value as 'digital' | 'print')}><option value="digital">Digital PDF / EPUB</option><option value="print">Printed book</option></select></label>
      </div>
      <label className="feature-field">Price (SLE)<input required type="number" min="0.01" max="1000000" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
      <ImageUpload value={coverUrl} onChange={setCoverUrl} label="Book cover image (required)" />
      {format === 'digital' && <label className="feature-field">Digital book file (PDF or EPUB, 25 MB max)
        <input required type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" disabled={uploadingBook} onChange={(event) => void handleBookFile(event.target.files?.[0])} />
        <small>{uploadingBook ? 'Uploading private book file…' : digitalFileName || 'Only buyers who complete checkout can download this file.'}</small>
      </label>}
      {notice && <p className="feature-success" role="status"><Check size={16} />{notice}</p>}
      {error && <p className="feature-error" role="alert">{error}</p>}
      <button className="feature-primary" disabled={creatingBook || uploadingBook}>{creatingBook ? 'Publishing…' : 'Publish book listing'}</button>
    </form>}

    {error && !user && <p className="feature-error" role="alert">{error}</p>}
    <section className="feature-panel">
      <div><h2>Developer bookshop</h2><p>Books on programming, design, data, and software engineering, sold by SkillShare creators.</p></div>
    {checkoutError && <p className="feature-error" role="alert">{checkoutError}</p>}
      {booksQuery.isLoading ? <p className="catalog-state">Loading books…</p>
        : booksQuery.error ? <p className="feature-error" role="alert">{booksQuery.error.message}</p>
          : booksQuery.data?.length ? <div className="book-market-grid">
            {booksQuery.data.map((book) => <article className="book-market-card" key={book.id}>
              <img src={book.cover_url} alt={`${book.title} cover`} />
              <div className="book-market-details">
                <span className="book-format-badge">{book.format === 'digital' ? 'PDF / EPUB' : 'PRINT'}</span>
                <h3>{book.title}</h3>
                <p>by {book.author_name}</p>
                <p className="book-market-description">{book.description}</p>
                <small>Sold by {book.seller_name} · {book.category}</small>
                <strong className="book-price">{(book.price_cents / 100).toFixed(2)} {book.currency_code}</strong>
                {book.format === 'print' && shippingBookId === book.id ? <form className="shipping-form" onSubmit={(event) => {
                  event.preventDefault()
                  void buyBook(book, shipping)
                }}>
                  <label className="feature-field">Recipient<input required value={shipping.fullName} onChange={(event) => setShipping({ ...shipping, fullName: event.target.value })} /></label>
                  <label className="feature-field">Phone<input required type="tel" value={shipping.phone} onChange={(event) => setShipping({ ...shipping, phone: event.target.value })} /></label>
                  <label className="feature-field">Street address<textarea required value={shipping.address} onChange={(event) => setShipping({ ...shipping, address: event.target.value })} /></label>
                  <div className="feature-form-grid">
                    <label className="feature-field">City<input required value={shipping.city} onChange={(event) => setShipping({ ...shipping, city: event.target.value })} /></label>
                    <label className="feature-field">Region<input required value={shipping.region} onChange={(event) => setShipping({ ...shipping, region: event.target.value })} /></label>
                  </div>
                  <div className="feature-actions"><button className="feature-primary" disabled={buyingBook === book.id}>{buyingBook === book.id ? 'Opening checkout…' : 'Continue'}</button><button type="button" className="feature-secondary" onClick={() => setShippingBookId('')}>Cancel</button></div>
                </form> : <button className="feature-primary" disabled={buyingBook === book.id || book.seller_username === user?.username} onClick={() => {
                  if (book.format === 'print') {
                    setShipping({ ...shipping, fullName: user?.full_name ?? '' })
                    setShippingBookId(book.id)
                  } else {
                    void buyBook(book)
                  }
                }}>
                  {buyingBook === book.id ? 'Opening checkout…' : book.seller_username === user?.username ? 'Your listing' : book.format === 'digital' ? 'Buy now' : 'Buy printed book'}
                </button>}
              </div>
            </article>)}
          </div> : <p className="catalog-state">No developer books have been listed yet. Be the first to publish one.</p>}
    </section>

    {user && <section className="feature-panel">
      <div><h2>Your book orders</h2><p>{import.meta.env.DEV ? 'Development orders are simulated; no money or payouts are processed.' : 'Review your purchases and creator sales.'} Hiding an order only removes it from your list; it does not affect the other person’s record or your purchase access.</p></div>
      {orderError && <p className="feature-error" role="alert">{orderError}</p>}
      {myBooksQuery.isLoading || ordersQuery.isLoading ? <p className="rail-empty">Loading your books and sales…</p>
        : myBooksQuery.error || ordersQuery.error ? <p className="feature-error" role="alert">{myBooksQuery.error?.message ?? ordersQuery.error?.message}</p>
          : <div className="book-order-list">
            {myBookOrders.map((order) => <article className="feature-list-row" key={`purchase-${order.id}`}>
              <div><strong>{order.product_title}</strong><small>Purchase · {order.status} · {order.created_at ? new Date(order.created_at).toLocaleDateString() : ''}</small></div>
              <div className="feature-actions">
                {order.status === 'paid' && order.book_id && order.book_format === 'digital' && <a className="feature-secondary" href={getDigitalBookDownloadUrl(order.book_id)}>Download</a>}
                <button type="button" className="feature-secondary danger-text" disabled={Boolean(hidingOrderId)} onClick={() => void hideOrder(order.id)}>{hidingOrderId === order.id ? 'Hiding…' : 'Hide'}</button>
              </div>
            </article>)}
            {sales.map((order) => <article className="feature-list-row" key={`sale-${order.id}`}>
              <div><strong>{order.product_title}</strong><small>Sale · {order.status} · seller share {(order.seller_amount_cents / 100).toFixed(2)} {order.currency_code}{!import.meta.env.DEV && ` · payout ${order.payout_status}`}</small>
                {order.shipping_address && <small>Ship to {order.shipping_address.fullName}, {order.shipping_address.address}, {order.shipping_address.city}, {order.shipping_address.region} · {order.shipping_address.phone}</small>}
              </div>
              <button type="button" className="feature-secondary danger-text" disabled={Boolean(hidingOrderId)} onClick={() => void hideOrder(order.id)}>{hidingOrderId === order.id ? 'Hiding…' : 'Hide'}</button>
            </article>)}
            {myBooksQuery.data?.map((book) => <article className="feature-list-row" key={`listing-${book.id}`}>
              <div><strong>{book.title}</strong><small>{book.status?.replace('_', ' ')} · {book.sales_count ?? 0} sales · {(book.price_cents / 100).toFixed(2)} {book.currency_code}</small>
                {book.review_feedback && <small className="feature-error">{book.review_feedback}</small>}
              </div>
            </article>)}
            {!myBookOrders.length && !sales.length && !myBooksQuery.data?.length && <p className="rail-empty">Your purchases, listings, and sales will appear here.</p>}
          </div>}
    </section>}
  </div>
}

export function MarketplaceCheckoutPage({ orderId, mode, user, onClose, onNeedSignIn }: {
  orderId: string
  mode: 'test' | 'payment'
  user: AuthUser | null
  onClose: () => void
  onNeedSignIn: () => void
}) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'mobile'>('mobile')
  const [mobileProvider, setMobileProvider] = useState<'orange_money' | 'afrimoney'>('orange_money')
  const [payerPhone, setPayerPhone] = useState('')
  const [paymentCode, setPaymentCode] = useState<{ code: string; provider: string; phone: string } | null>(null)
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])
  const orderQuery = useQuery({
    queryKey: ['marketplace-order', orderId, user?.id],
    queryFn: () => getMarketplaceOrder(orderId),
    enabled: Boolean(user && orderId),
    retry: false,
    refetchInterval: (query) => mode === 'payment' && query.state.data?.status === 'pending' ? 2500 : false,
  })

  useEffect(() => {
    if (orderQuery.data?.status !== 'paid') return
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['my-enrollments'] }),
      queryClient.invalidateQueries({ queryKey: ['marketplace-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['marketplace-books'] }),
      queryClient.invalidateQueries({ queryKey: ['my-books'] }),
    ])
  }, [orderQuery.data?.status, queryClient])

  async function completeCheckout() {
    setBusy(true)
    setError('')
    try {
      await completeLocalTestCheckout(orderId)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-enrollments'] }),
        queryClient.invalidateQueries({ queryKey: ['marketplace-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['marketplace-books'] }),
        queryClient.invalidateQueries({ queryKey: ['my-books'] }),
      ])
      const { data: updatedOrder } = await orderQuery.refetch()
      if (updatedOrder?.status !== 'paid') throw new Error('Payment could not be confirmed yet. Please check the order status again.')
    } catch (completeError) {
      setError(completeError instanceof Error ? completeError.message : 'Could not complete test checkout')
    } finally {
      setBusy(false)
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode === 'test') {
      await completeCheckout()
      return
    }
    setBusy(true)
    setError('')
    try {
      const payment = await startMarketplacePayment(orderId, paymentMethod === 'card'
        ? { method: 'card' }
        : { method: mobileProvider, payerPhone })
      if (paymentMethod === 'card') {
        if (!payment.checkoutUrl || !/^https:\/\//i.test(payment.checkoutUrl)) {
          throw new Error('The secure card checkout link was not returned.')
        }
        window.location.assign(payment.checkoutUrl)
        return
      }
      if (!payment.paymentCode || !payment.provider || !payment.payerPhone) {
        throw new Error('The mobile-money payment instructions were incomplete.')
      }
      setPaymentCode({ code: payment.paymentCode, provider: payment.provider, phone: payment.payerPhone })
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : 'Could not start payment')
    } finally {
      setBusy(false)
    }
  }

  const order = orderQuery.data
  const checkoutNotice = mode === 'test'
    ? 'Test checkout only. No payment will be collected and no payout will be sent.'
    : orderQuery.error
      ? 'We could not retrieve this order.'
      : order?.status === 'paid'
        ? 'Payment confirmed. Your purchase details are below.'
        : order && order.status !== 'pending'
          ? 'Payment was not completed. Return to SkillShare to try again.'
          : 'Choose a payment method to continue. Payment is securely processed by Monime.'
  return <div className="marketplace-checkout-page">
    <header className="marketplace-checkout-page-header">
      <strong>SkillShare</strong>
      <button type="button" className="feature-secondary" onClick={onClose}>Back to SkillShare</button>
    </header>
    <section className="marketplace-checkout-panel" role="dialog" aria-modal="true" aria-labelledby="marketplace-checkout-title">
      <p className="eyebrow">{mode === 'test' ? 'DEVELOPMENT CHECKOUT' : 'SECURE CHECKOUT'}</p>
      <h2 id="marketplace-checkout-title">{order?.status === 'paid' ? 'Order confirmed' : 'Review your order'}</h2>
      <p className="marketplace-test-notice">{checkoutNotice}</p>
      {!user ? <div className="marketplace-checkout-state">
        <p>Sign in again to continue checkout.</p>
        <button className="feature-primary" onClick={onNeedSignIn}>Sign in</button>
      </div> : orderQuery.isLoading ? <p className="marketplace-checkout-state">Loading order…</p>
        : orderQuery.error ? <p className="feature-error" role="alert">{orderQuery.error.message}</p>
          : order ? <>
            <div className="marketplace-order-summary">
              <div><small>{order.product_type === 'course' ? 'Course' : `Book · ${order.book_format ?? 'digital'}`}</small><strong>{order.product_title}</strong><small>Creator: {order.seller_name}</small></div>
              <strong>{(order.amount_cents / 100).toFixed(2)} {order.currency_code}</strong>
            </div>
            <div className="marketplace-seller-details" aria-label="Seller payout details">
              <p>Seller payout details <small>Read-only</small></p>
              <label>Seller name<input value={order.seller_name} readOnly /></label>
              <label>Seller mobile number<input value={order.seller_phone ?? 'Not provided'} readOnly /></label>
              <small>Payment is collected securely by Monime. The seller is paid after payment is confirmed.</small>
            </div>
            {order.status === 'paid' ? <div className="marketplace-confirmation" role="status">
              <p className="feature-success"><Check size={17} />{mode === 'test' ? 'Test purchase complete.' : 'Payment successful.'}</p>
              <p>{order.product_type === 'course'
                ? `${order.product_title} is confirmed and available in My Learning.`
                : order.book_format === 'digital'
                  ? `Your purchase of ${order.product_title} is confirmed. Your digital book is ready.`
                  : `Your printed book order for ${order.product_title} is confirmed.`}</p>
              {order.product_type === 'book' && order.book_format === 'digital' && order.book_id && <a className="feature-primary marketplace-download-button" href={getDigitalBookDownloadUrl(order.book_id)}>Download your book</a>}
            </div> : order.status === 'pending' && paymentCode ? <div className="marketplace-payment-code" role="status">
              <h3>Complete mobile payment</h3>
              <p>On the phone using <strong>{paymentCode.phone}</strong>, choose {paymentCode.provider} and dial:</p>
              <strong className="marketplace-ussd-code">{paymentCode.code}</strong>
              <p>Approve the payment on your phone. This page updates when Monime confirms it.</p>
              <button type="button" className="feature-secondary" onClick={() => void orderQuery.refetch()}>Check payment status</button>
            </div> : order.status === 'pending' ? <form className="marketplace-payment-form" onSubmit={(event) => void submitPayment(event)}>
              <fieldset>
                <legend>Choose payment method</legend>
                <label className="marketplace-payment-option">
                  <input type="radio" name="payment-method" checked={paymentMethod === 'mobile'} onChange={() => setPaymentMethod('mobile')} />
                  <span><strong>Mobile payment</strong><small>Orange Money or Afrimoney</small></span>
                </label>
                <label className="marketplace-payment-option">
                  <input type="radio" name="payment-method" checked={paymentMethod === 'card'} onChange={() => setPaymentMethod('card')} />
                  <span><strong>Card</strong><small>Continue to secure card checkout</small></span>
                </label>
              </fieldset>
              {paymentMethod === 'mobile' && <>
                <fieldset>
                  <legend>Mobile money provider</legend>
                  <label className="marketplace-payment-option">
                    <input type="radio" name="mobile-provider" checked={mobileProvider === 'orange_money'} onChange={() => setMobileProvider('orange_money')} />
                    <span><strong>Orange Money</strong></span>
                  </label>
                  <label className="marketplace-payment-option">
                    <input type="radio" name="mobile-provider" checked={mobileProvider === 'afrimoney'} onChange={() => setMobileProvider('afrimoney')} />
                    <span><strong>Afrimoney</strong></span>
                  </label>
                </fieldset>
                <label className="marketplace-payer-phone">Number to pay from
                  <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0761234567" value={payerPhone} onChange={(event) => setPayerPhone(event.target.value)} required={mode === 'payment'} />
                  <small>Use the phone number for the selected mobile wallet.</small>
                </label>
              </>}
              <button className="feature-primary marketplace-complete-button" type="submit" disabled={busy}>
                {busy ? mode === 'test' ? 'Completing test checkout…' : 'Preparing secure checkout…'
                  : mode === 'test' ? 'Complete test checkout' : paymentMethod === 'card' ? 'Continue to card payment' : 'Get mobile payment instructions'}
              </button>
            </form> : <p className="feature-error" role="status">Payment was not completed. You have not received this purchase.</p>}
          </> : null}
      {error && <p className="feature-error" role="alert">{error}</p>}
    </section>
  </div>
}

export function RoadmapsScreen({ onOpenCourse }: { onOpenCourse: (slug: string) => void }) {
  const [activeTab, setActiveTab] = useState<'Roadmaps' | 'Courses' | 'Project Ideas'>('Roadmaps')
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const roadmapsQuery = useQuery({ queryKey: ['roadmaps'], queryFn: listRoadmaps, retry: false })
  const coursesQuery = useQuery({
    queryKey: ['courses'],
    queryFn: () => listCourses(),
    enabled: activeTab === 'Courses',
    retry: false,
  })
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: activeTab === 'Project Ideas',
    retry: false,
  })
  const roadmaps = roadmapsQuery.data ?? []
  const selectedRoadmap = roadmaps.find((roadmap) => roadmap.id === selectedRoadmapId)
  const matchesSearch = (title: string, description = '') =>
    `${title} ${description}`.toLowerCase().includes(search.trim().toLowerCase())
  const filteredRoadmaps = roadmaps.filter((roadmap) => matchesSearch(roadmap.title, roadmap.description))
  const roleBased = filteredRoadmaps.filter((roadmap) => roadmap.roadmap_type === 'role_based')
  const skillBased = filteredRoadmaps.filter((roadmap) => roadmap.roadmap_type === 'skill_based')
  const filteredCourses = (coursesQuery.data ?? []).filter((course) =>
    matchesSearch(course.title, `${course.description} ${course.category}`))
  const filteredProjects = (projectsQuery.data ?? []).filter((project) =>
    matchesSearch(project.title, project.description))
  function groupRoadmapCourses(roadmap: LearningRoadmap) {
    const groups = new Map<string, LearningRoadmap['courses']>()
    for (const course of roadmap.courses) {
      const title = course.track_title || 'Learning path'
      const group = groups.get(title)
      if (group) group.push(course)
      else groups.set(title, [course])
    }
    return Array.from(groups.entries())
  }

  function roadmapGrid(items: typeof roadmaps) {
    return items.length ? <div className="roadmap-tile-grid">{items.map((roadmap) =>
      <button className="roadmap-tile" key={roadmap.id} onClick={() => setSelectedRoadmapId(roadmap.id)}>
        <span>{roadmap.title}</span>
        <Bookmark size={14} aria-hidden="true" />
      </button>)}</div> : <p className="roadmap-empty">No roadmaps match your search.</p>
  }

  return <section className="roadmap-experience">
    <nav className="roadmap-tabs" aria-label="Developer roadmap sections">
      {(['Roadmaps', 'Courses', 'Project Ideas'] as const).map((tab) =>
        <button key={tab} className={activeTab === tab ? 'active' : ''} onClick={() => {
          setActiveTab(tab)
          setSelectedRoadmapId(null)
        }}>{tab}{tab === 'Courses' && <span className="roadmap-new-badge">NEW</span>}</button>)}
    </nav>
    <div className="roadmap-search">
      <input aria-label="Search roadmaps and courses" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search roadmaps, courses, and projects…" />
    </div>
    {activeTab === 'Roadmaps' ? roadmapsQuery.isLoading
      ? <p className="roadmap-state">Loading roadmaps…</p>
      : roadmapsQuery.error ? <p className="roadmap-state roadmap-error">{roadmapsQuery.error.message}</p>
        : selectedRoadmap ? <article className="roadmap-detail">
          <button className="roadmap-back" onClick={() => setSelectedRoadmapId(null)}><ChevronLeft size={16} /> All roadmaps</button>
          <p className="roadmap-category-label">LEARNING PATH</p>
          <h2>{selectedRoadmap.title}</h2>
          <p className="roadmap-detail-description">{selectedRoadmap.description}</p>
          {groupRoadmapCourses(selectedRoadmap).map(([trackTitle, courses]) =>
            <section className="roadmap-track" key={trackTitle}>
              <h3>{trackTitle}</h3>
              <ol>{courses.map((course, index) => <li key={course.id}>
                <span className="roadmap-detail-number">{index + 1}</span>
                <div><strong>{course.title}</strong><small>{course.level} · {course.lesson_count} lessons · {course.estimated_minutes} min</small><p>{course.description}</p></div>
                <button onClick={() => onOpenCourse(course.slug)}>Start <ChevronRight size={14} /></button>
              </li>)}</ol>
            </section>)}
        </article> : <>
          <section className="roadmap-category">
            <header><h2>Role-based</h2><span>{roleBased.length}</span></header>
            {roadmapGrid(roleBased)}
          </section>
          <section className="roadmap-category">
            <header><h2>Skill-based</h2><span>{skillBased.length}</span></header>
            {roadmapGrid(skillBased)}
          </section>
        </>
      : activeTab === 'Courses' ? coursesQuery.isLoading
        ? <p className="roadmap-state">Loading courses…</p>
        : coursesQuery.error ? <p className="roadmap-state roadmap-error">{coursesQuery.error.message}</p>
          : <section className="roadmap-category">
            <header><h2>Learning courses</h2><span>{filteredCourses.length}</span></header>
            <div className="roadmap-tile-grid">{filteredCourses.map((course) =>
              <button className="roadmap-tile" key={course.id} onClick={() => onOpenCourse(course.slug)}>
                <span>{course.title}</span><Bookmark size={14} aria-hidden="true" />
              </button>)}</div>
          </section>
        : projectsQuery.isLoading ? <p className="roadmap-state">Loading community projects…</p>
          : projectsQuery.error ? <p className="roadmap-state roadmap-error">{projectsQuery.error.message}</p>
            : <section className="roadmap-category">
              <header><h2>Community projects for inspiration</h2><span>{filteredProjects.length}</span></header>
              {filteredProjects.length ? <div className="roadmap-project-grid">{filteredProjects.map((project) =>
                <article className="roadmap-project" key={project.id}>
                  <strong>{project.title}</strong>
                  <p>{project.description}</p>
                  {project.live_url && <a href={project.live_url} target="_blank" rel="noreferrer">View project</a>}
                </article>)}</div> : <p className="roadmap-empty">No community projects match your search yet.</p>}
            </section>}
  </section>
}

export function LearningPlayer({ slug, onClose, user }: { slug: string; onClose: () => void; user: AuthUser | null }) {
  const queryClient = useQueryClient()
  const courseQuery = useQuery({ queryKey: ['course-details', slug], queryFn: () => getCourseDetails(slug), retry: false })
  const lessons = courseQuery.data?.modules.flatMap((module) => module.lessons) ?? []
  const [selectedId, setSelectedId] = useState('')
  const currentId = selectedId || lessons[0]?.id || ''
  const lessonQuery = useQuery({
    queryKey: ['lesson', currentId],
    queryFn: () => getLessonDetails(currentId),
    enabled: Boolean(currentId),
    retry: false,
  })
  type LessonUiState = {
    lessonId: string
    exampleCode: string
    answers: number[]
    exerciseIndex: number
    exerciseResult: { passed: boolean; score: number; total: number; results: { correct: boolean; explanation: string }[] } | null
    error: string
  }
  const [lessonUiState, setLessonUiState] = useState<LessonUiState>({
    lessonId: '',
    exampleCode: '',
    answers: [],
    exerciseIndex: 0,
    exerciseResult: null,
    error: '',
  })
  const lesson = lessonQuery.data
  const activeLessonState: LessonUiState = lesson && lessonUiState.lessonId === lesson.id
    ? lessonUiState
    : {
      lessonId: lesson?.id ?? '',
      exampleCode: lesson?.example_code ?? '',
      answers: lesson?.exercises.map(() => -1) ?? [],
      exerciseIndex: 0,
      exerciseResult: null,
      error: '',
    }
  function updateLessonState(updates: Partial<LessonUiState>) {
    if (!lesson) return
    setLessonUiState((current) => current.lessonId === lesson.id
      ? { ...current, ...updates }
      : { ...activeLessonState, ...updates })
  }
  const [busy, setBusy] = useState(false)
  const { answers, error, exampleCode, exerciseIndex, exerciseResult } = activeLessonState

  const exampleLanguage = lessonQuery.data?.example_language ?? 'html'
  const exampleDocument = exampleLanguage === 'html'
    ? exampleCode
    : exampleLanguage === 'css'
      ? `<style>${exampleCode}</style><main class="lesson"><h1>CSS lesson preview</h1><p>${lessonQuery.data?.title ?? ''}</p><p>Change the CSS example to see the browser preview update.</p></main>`
      : exampleLanguage === 'javascript'
        ? `<main id="output"></main><script>const output = document.querySelector('#output'); const log = console.log.bind(console); console.log = (...values) => { const line = document.createElement('p'); line.textContent = values.join(' '); output.append(line); }; try { ${exampleCode} } catch (error) { output.textContent = error.message; }</script>`
        : `<main><h1>Example output</h1><pre>${lessonQuery.data?.example_output ?? ''}</pre><p>This language requires its own runtime or database. The example output is shown here without executing code on the server.</p></main>`

  async function markComplete() {
    if (!currentId) return
    setBusy(true)
    updateLessonState({ error: '' })
    try {
      await completeLesson(currentId)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lesson', currentId] }),
        queryClient.invalidateQueries({ queryKey: ['my-enrollments'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
    } catch (completionError) {
      updateLessonState({ error: completionError instanceof Error ? completionError.message : 'Could not complete lesson' })
    } finally {
      setBusy(false)
    }
  }

  async function submitExercises(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!currentId || !user || answers[exerciseIndex] < 0) return
    setBusy(true)
    updateLessonState({ error: '' })
    try {
      const result = await submitLessonExercises(currentId, answers.slice(0, exerciseIndex + 1))
      updateLessonState({ exerciseResult: result })
      if (result.passed) {
        await markComplete()
      }
    } catch (exerciseError) {
      updateLessonState({ error: exerciseError instanceof Error ? exerciseError.message : 'Could not submit exercises' })
    } finally {
      setBusy(false)
    }
  }

  function nextExercise() {
    updateLessonState({ exerciseIndex: exerciseIndex + 1, exerciseResult: null })
  }

  return (
    <div className="feature-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="feature-modal" role="dialog" aria-modal="true" aria-labelledby="course-player-title">
        <button className="modal-close" onClick={onClose} aria-label="Close course"><X size={18} /></button>
        {courseQuery.isLoading ? <p>Loading course…</p> : courseQuery.error
          ? <p className="feature-error">{courseQuery.error.message}</p>
          : <>
            <p className="eyebrow">COURSE PLAYER</p>
            <h2 id="course-player-title">{courseQuery.data?.title}</h2>
            <div className="learning-layout">
              <nav className="lesson-list" aria-label="Course lessons">
                {courseQuery.data?.modules.map((module) => (
                  <section key={module.id}>
                    <strong>{module.title}</strong>
                    {module.lessons.map((lesson) => <button key={lesson.id} className={currentId === lesson.id ? 'selected' : ''} onClick={() => setSelectedId(lesson.id)}>{lesson.title}</button>)}
                  </section>
                ))}
              </nav>
              <div className="lesson-content">
                {lessonQuery.isLoading ? <p>Loading lesson…</p> : lessonQuery.error
                  ? <p className="feature-error">{lessonQuery.error.message}</p>
                  : lessonQuery.data && <>
                    <p className="eyebrow">{lessonQuery.data.content_type.toUpperCase()} · {lessonQuery.data.duration_minutes} MIN</p>
                    <h3>{lessonQuery.data.title}</h3>
                    {lessonQuery.data.video_url && (/^\/api\/videos\//.test(lessonQuery.data.video_url) || /\.(?:mp4|webm)(?:[?#]|$)/i.test(lessonQuery.data.video_url))
                      ? <video className="lesson-video" controls preload="metadata" src={lessonQuery.data.video_url}>Your browser does not support embedded videos.</video>
                      : lessonQuery.data.video_url && <a href={lessonQuery.data.video_url} target="_blank" rel="noreferrer">Open lesson video</a>}
                    <p className="lesson-notes">{lessonQuery.data.notes || 'This lesson has no written notes.'}</p>
                    {lessonQuery.data.example_code && <>
                      <h4>Try the example</h4>
                      <textarea className="tutorial-code-editor" aria-label="Code example" spellCheck={false} value={exampleCode} onChange={(event) => updateLessonState({ exampleCode: event.target.value })} />
                      <div className="tutorial-preview-heading"><strong>Browser preview</strong><small>{exampleLanguage === 'html' || exampleLanguage === 'css' || exampleLanguage === 'javascript' ? 'Sandboxed preview' : 'Sample output'}</small></div>
                      <iframe className="tutorial-preview" title={`${lessonQuery.data.title} example output`} sandbox="allow-scripts" srcDoc={exampleDocument} />
                    </>}
                    {lessonQuery.data.completed
                      ? <p className="feature-success"><Check size={16} /> Tutorial complete · XP earned</p>
                      : lessonQuery.data.exercises.length ? (() => {
                        const exercise = lessonQuery.data.exercises[exerciseIndex]
                        const answerResult = exerciseResult?.results[exerciseIndex]
                        const isCorrect = answerResult?.correct === true
                        const progress = ((exerciseIndex + (isCorrect ? 1 : 0)) / lessonQuery.data.exercises.length) * 100
                        return <form className="tutorial-exercises" onSubmit={(event) => void submitExercises(event)}>
                          <h4>Exercise: {lessonQuery.data.title}</h4>
                          <div className="exercise-progress" role="progressbar" aria-label="Topic exercise progress" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
                            <span style={{ width: `${progress}%` }} />
                          </div>
                          {isCorrect ? <section className="exercise-feedback exercise-feedback-correct" role="status">
                            <div><h5>Correct Answer!</h5>
                              {exerciseIndex + 1 < lessonQuery.data.exercises.length
                                ? <button type="button" className="exercise-next-button" onClick={nextExercise}>Next Question »</button>
                                : <button type="button" className="exercise-next-button" disabled={busy} onClick={() => void markComplete()}>{busy ? 'Saving…' : 'Complete Topic »'}</button>}
                            </div>
                          </section> : <section className="exercise-question-panel">
                            <p className="exercise-question-type">{exercise.options.length === 2 ? 'True or False:' : `Question ${exerciseIndex + 1} of ${lessonQuery.data.exercises.length}:`}</p>
                            <p className="exercise-prompt">{exercise.prompt}</p>
                            <fieldset className="tutorial-question">
                              <legend className="sr-only">Choose your answer</legend>
                              {exercise.options.map((option, optionIndex) => <label className={answers[exerciseIndex] === optionIndex ? 'selected' : ''} key={optionIndex}>
                                <input type="radio" name={`exercise-${currentId}-${exerciseIndex}`} checked={answers[exerciseIndex] === optionIndex} onChange={() => updateLessonState({
                                  answers: answers.map((answer, index) => index === exerciseIndex ? optionIndex : answer),
                                  exerciseResult: null,
                                })} />
                                {option}
                              </label>)}
                            </fieldset>
                            {answerResult && <p className="exercise-feedback-incorrect" role="alert">Incorrect answer. Try again.</p>}
                            {!user && <p className="catalog-state">Sign in and enroll to submit exercises and earn XP.</p>}
                            {lessonQuery.data.exercises_passed
                              ? <button type="button" className="feature-primary" disabled={busy || !user} onClick={() => void markComplete()}>{busy ? 'Saving…' : 'Complete tutorial and earn XP'}</button>
                              : <button className="exercise-submit-button" disabled={busy || !user || answers[exerciseIndex] < 0}>{busy ? 'Checking…' : 'Submit Answer »'}</button>}
                          </section>}
                        </form>
                      })() : <button className="feature-primary" disabled={busy || !user} onClick={() => void markComplete()}>{busy ? 'Saving…' : 'Mark tutorial complete'}</button>}
                    {error && <p className="feature-error" role="alert">{error}</p>}
                  </>}
              </div>
            </div>
          </>}
      </section>
    </div>
  )
}

export function CommunitiesScreen({ user, onViewProfile, onNeedSignIn }: Props & {
  onViewProfile?: (username: string) => void
  onNeedSignIn?: () => void
}) {
  const queryClient = useQueryClient()
  const communitiesQuery = useQuery({ queryKey: ['communities', user?.id], queryFn: listCommunities, retry: false })
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [coverUrl, setCoverUrl] = useState('')
  const [privacy, setPrivacy] = useState<'public' | 'private'>('public')
  const [postsRequireApproval, setPostsRequireApproval] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [profileCommunityId, setProfileCommunityId] = useState('')
  const [membershipBusyId, setMembershipBusyId] = useState('')
  const [membershipError, setMembershipError] = useState('')
  const [communityDraft, setCommunityDraft] = useState<CommunityProfileDraft | null>(null)
  const [communitySaving, setCommunitySaving] = useState(false)
  const [communityEditError, setCommunityEditError] = useState('')
  const [error, setError] = useState('')
  const [createFormOpen, setCreateFormOpen] = useState(false)
  const selectedCommunity = communitiesQuery.data?.find((community) => community.id === selectedId)
  const canViewSelectedPosts = selectedCommunity?.privacy === 'public' || selectedCommunity?.is_member === true
  const postsQuery = useQuery({
    queryKey: ['community-posts', selectedId, user?.id],
    queryFn: () => listCommunityPosts(selectedId),
    enabled: Boolean(selectedId && canViewSelectedPosts),
    retry: false,
  })
  const profileCommunity = communitiesQuery.data?.find((community) => community.id === profileCommunityId)
  const moderationQuery = useQuery({
    queryKey: ['community-moderation', selectedId, user?.id],
    queryFn: () => listPendingCommunityPosts(selectedId),
    enabled: Boolean(selectedId && selectedCommunity?.can_moderate),
    retry: false,
  })
  const membersQuery = useQuery({
    queryKey: ['community-members', selectedId, user?.id],
    queryFn: () => listCommunityMembers(selectedId),
    enabled: Boolean(selectedId && selectedCommunity?.can_moderate),
    retry: false,
  })

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await createCommunity({ name, description, logoUrl: logoUrl || null, coverUrl: coverUrl || null, privacy, postsRequireApproval })
      setName('')
      setDescription('')
      setLogoUrl('')
      setCoverUrl('')
      setPrivacy('public')
      setPostsRequireApproval(false)
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not create community')
    }
  }

  function beginCommunityEdit(community: Community) {
    setCommunityDraft({
      id: community.id,
      name: community.name,
      description: community.description,
      logoUrl: community.logo_url ?? '',
      coverUrl: community.cover_url ?? '',
      privacy: community.privacy,
      postsRequireApproval: community.posts_require_approval ?? false,
    })
    setCommunityEditError('')
  }

  function updateCommunityDraft<K extends keyof CommunityProfileDraft>(key: K, value: CommunityProfileDraft[K]) {
    setCommunityDraft((current) => current ? { ...current, [key]: value } : current)
  }

  async function saveCommunityProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!communityDraft) return
    setCommunitySaving(true)
    setCommunityEditError('')
    try {
      await updateCommunity(communityDraft.id, {
        name: communityDraft.name,
        description: communityDraft.description,
        logoUrl: communityDraft.logoUrl.trim() || null,
        coverUrl: communityDraft.coverUrl.trim() || null,
        privacy: communityDraft.privacy,
        postsRequireApproval: communityDraft.postsRequireApproval,
      })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['communities'] }),
        queryClient.invalidateQueries({ queryKey: ['community-posts', communityDraft.id] }),
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
      ])
      setCommunityDraft(null)
    } catch (saveError) {
      setCommunityEditError(saveError instanceof Error ? saveError.message : 'Could not update community profile')
    } finally {
      setCommunitySaving(false)
    }
  }

  async function removeCommunityProfile(community: Community) {
    if (!window.confirm(`Delete "${community.name}" and permanently remove its posts and members?`)) return
    setCommunitySaving(true)
    setCommunityEditError('')
    try {
      await deleteCommunity(community.id)
      if (selectedId === community.id) setSelectedId('')
      setCommunityDraft(null)
      setProfileCommunityId('')
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
    } catch (deleteError) {
      setCommunityEditError(deleteError instanceof Error ? deleteError.message : 'Could not delete community')
    } finally {
      setCommunitySaving(false)
    }
  }

  async function membership(id: string, isMember: boolean) {
    if (!user) {
      onNeedSignIn?.()
      return
    }
    setMembershipBusyId(id)
    setMembershipError('')
    try {
      if (isMember) await leaveCommunity(id)
      else await joinCommunity(id)
      if (isMember) {
        queryClient.removeQueries({ queryKey: ['community-posts', id] })
        queryClient.removeQueries({ queryKey: ['posts'] })
        queryClient.removeQueries({ queryKey: ['post-comments'] })
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['communities'] }),
        queryClient.invalidateQueries({ queryKey: ['community-posts', id] }),
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
      ])
    } catch (membershipError) {
      setMembershipError(membershipError instanceof Error ? membershipError.message : 'Could not update membership')
    } finally {
      setMembershipBusyId('')
    }
  }

  useEffect(() => {
    if (!profileCommunityId) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCommunityDraft(null)
        setProfileCommunityId('')
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [profileCommunityId])

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const content = new FormData(form).get('post')?.toString() ?? ''
    try {
      const created = await createPost(content, selectedId)
      form.reset()
      if (created.moderation_status === 'pending') setError('Your post was sent to moderators for approval.')
      else setError('')
      await queryClient.invalidateQueries({ queryKey: ['community-posts', selectedId] })
    } catch (postError) {
      setError(postError instanceof Error ? postError.message : 'Could not publish post')
    }
  }

  async function applyModeration(postId: string, status: 'approved' | 'rejected') {
    setError('')
    try {
      await moderatePost(postId, status)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['community-moderation', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['community-posts', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
      ])
    } catch (moderationError) {
      setError(moderationError instanceof Error ? moderationError.message : 'Could not update post moderation')
    }
  }

  async function changeMemberRole(memberId: string, role: 'admin' | 'moderator' | 'member') {
    setError('')
    try {
      await updateCommunityMemberRole(selectedId, memberId, role)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['community-members', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['communities'] }),
      ])
    } catch (roleError) {
      setError(roleError instanceof Error ? roleError.message : 'Could not update member role')
    }
  }

  return (
    <div className="feature-stack">
      {user ? <button
        type="button"
        className="feature-primary community-create-toggle"
        aria-expanded={createFormOpen}
        aria-controls={createFormOpen ? 'community-create-form' : undefined}
        onClick={() => setCreateFormOpen((open) => !open)}
      >{createFormOpen ? 'Close community form' : 'Create a community'}</button>
        : onNeedSignIn && <button type="button" className="feature-secondary community-create-toggle" onClick={onNeedSignIn}>Sign in to create a community</button>}
      {user && createFormOpen && <form id="community-create-form" className="feature-panel feature-form" onSubmit={(event) => void create(event)}>
        <div><h2>Start a community</h2><p>Create a public community or keep its posts private to members.</p></div>
        <label className="feature-field">Community name<input required minLength={3} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="feature-field">Description<textarea maxLength={3000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        <ImageUpload value={logoUrl} onChange={setLogoUrl} label="Community profile picture" />
        <ImageUpload value={coverUrl} onChange={setCoverUrl} />
        <label className="feature-field">Community visibility
          <select value={privacy} onChange={(event) => setPrivacy(event.target.value === 'private' ? 'private' : 'public')}>
            <option value="public">Public — posts are visible to everyone</option>
            <option value="private">Private — only members can view posts</option>
          </select>
        </label>
        <label className="feature-checkbox"><input type="checkbox" checked={postsRequireApproval} onChange={(event) => setPostsRequireApproval(event.target.checked)} /> Require moderator approval for community posts</label>
        {error && <p className="feature-error" role="alert">{error}</p>}
        <button className="feature-primary">Create community</button>
      </form>}
      {communitiesQuery.isLoading ? <p className="catalog-state">Loading communities…</p> : communitiesQuery.error
        ? <p className="feature-error">{communitiesQuery.error.message}</p>
        : <div className="community-grid">{communitiesQuery.data?.map((community) => (
          <article className="community-card community-card-compact" key={community.id}>
            <button type="button" className="community-card-trigger" aria-label={`View ${community.name} community profile`} onClick={() => {
              setMembershipError('')
              setCommunityEditError('')
              setCommunityDraft(null)
              setProfileCommunityId(community.id)
            }}>
              {community.logo_url
                ? <img className="community-card-avatar" src={community.logo_url} alt="" />
                : <span className="community-card-initial" aria-hidden="true">{community.name.trim().charAt(0).toUpperCase() || 'C'}</span>}
              <strong className="community-card-name">{community.name}</strong>
              <span className={`community-visibility-badge ${community.privacy}`}>{community.privacy}</span>
            </button>
          </article>
        ))}</div>}
      {selectedId && <section className="feature-panel">
        <div><h2>Community posts</h2><p>{selectedCommunity?.privacy === 'private' ? 'Private community posts are available to members only.' : 'Posts are saved to PostgreSQL and update live.'}</p></div>
        {!selectedCommunity ? <p>Loading community…</p> : !canViewSelectedPosts ? (
          <div className="community-private-notice">
            <p>Join this community to view its posts and participate in the discussion.</p>
            <button type="button" className="feature-primary" disabled={membershipBusyId === selectedCommunity.id} onClick={() => void membership(selectedCommunity.id, false)}>
              {membershipBusyId === selectedCommunity.id ? 'Joining…' : user ? 'Join community to view posts' : 'Sign in to join'}
            </button>
          </div>
        ) : <>
        {selectedCommunity?.can_moderate && <section className="moderation-queue">
          <strong>Awaiting approval</strong>
          {moderationQuery.isLoading ? <small>Loading moderation queue…</small> : moderationQuery.error
            ? <small className="feature-error">{moderationQuery.error.message}</small>
            : moderationQuery.data?.length ? moderationQuery.data.map((pending) => <article key={pending.id}>
              <div><strong>{onViewProfile ? <button type="button" className="text-link" onClick={() => onViewProfile(pending.username)}>{pending.full_name}</button> : pending.full_name}</strong><small>@{pending.username}</small><p>{pending.content}</p></div>
              <div className="feature-actions">
                <button className="feature-primary" onClick={async () => {
                  await applyModeration(pending.id, 'approved')
                }}>Approve</button>
                <button className="feature-secondary danger-text" onClick={() => void applyModeration(pending.id, 'rejected')}>Reject</button>
              </div>
            </article>) : <small>No posts are waiting for approval.</small>}
        </section>}
        {selectedCommunity?.can_moderate && <section className="moderation-queue">
          <strong>Community members</strong>
          {membersQuery.isLoading ? <small>Loading members…</small> : membersQuery.error
            ? <small className="feature-error">{membersQuery.error.message}</small>
            : membersQuery.data?.map((member) => <article key={member.user_id}>
              <div><strong>{onViewProfile ? <button type="button" className="text-link" onClick={() => onViewProfile(member.username)}>{member.full_name}</button> : member.full_name}</strong><small>@{member.username} · {member.role}</small></div>
              {selectedCommunity.owner_id === user?.id && member.role !== 'owner' && <label className="member-role-control">
                Role
                <span className="member-role-select">
                  <select value={member.role} onChange={(event) => {
                    const role = event.target.value
                    if (role === 'admin' || role === 'moderator' || role === 'member') {
                      void changeMemberRole(member.user_id, role)
                    }
                  }}>
                    <option value="member">Member</option>
                    <option value="moderator">Moderator</option>
                    <option value="admin">Admin</option>
                  </select>
                  <ChevronDown size={15} aria-hidden="true" />
                </span>
              </label>}
            </article>)}
        </section>}
        {user && <form className="feature-comment-form" onSubmit={(event) => void publish(event)}>
          <textarea name="post" required maxLength={10000} placeholder="Share with this community" />
          <button className="feature-primary">Publish</button>
        </form>}
        {postsQuery.isLoading ? <p>Loading posts…</p> : postsQuery.error ? <p className="feature-error">{postsQuery.error.message}</p> : postsQuery.data?.length
          ? postsQuery.data.map((post) => <PostCard key={post.id} post={post} user={user} onViewProfile={onViewProfile} />)
          : <p className="rail-empty">No posts in this community yet.</p>}
        </>}
      </section>}
      {profileCommunity && <div className="feature-modal-backdrop community-profile-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) {
        setCommunityDraft(null)
        setProfileCommunityId('')
      }
      }}>
      <section className="feature-modal community-profile-modal" role="dialog" aria-modal="true" aria-labelledby="community-profile-title">
        <button type="button" className="modal-close" onClick={() => {
          setCommunityDraft(null)
          setProfileCommunityId('')
        }} aria-label="Close community profile"><X size={18} /></button>
        <div className="community-profile-banner">
          {profileCommunity.cover_url
            ? <img src={profileCommunity.cover_url} alt={`${profileCommunity.name} community cover`} />
            : <span aria-hidden="true">{profileCommunity.name.trim().charAt(0).toUpperCase() || 'C'}</span>}
        </div>
        <div className="community-profile-heading">
          {profileCommunity.logo_url
            ? <img src={profileCommunity.logo_url} alt={`${profileCommunity.name} logo`} />
            : <span>{profileCommunity.name.trim().charAt(0).toUpperCase() || 'C'}</span>}
          <div>
            <small>{profileCommunity.privacy.toUpperCase()} COMMUNITY · {profileCommunity.member_count} MEMBERS</small>
            <h2 id="community-profile-title">{profileCommunity.name}</h2>
          </div>
        </div>
        {communityDraft?.id === profileCommunity.id ? (
          <form className="community-profile-edit-form" onSubmit={(event) => void saveCommunityProfile(event)}>
            <div className="community-profile-image-fields">
              <div>
                <ImageUpload value={communityDraft.logoUrl} onChange={(value) => updateCommunityDraft('logoUrl', value)} label="Community profile picture" />
                {communityDraft.logoUrl && <button type="button" className="community-image-remove" onClick={() => updateCommunityDraft('logoUrl', '')}>Remove profile picture</button>}
              </div>
              <div>
                <ImageUpload value={communityDraft.coverUrl} onChange={(value) => updateCommunityDraft('coverUrl', value)} label="Community cover image" />
                {communityDraft.coverUrl && <button type="button" className="community-image-remove" onClick={() => updateCommunityDraft('coverUrl', '')}>Remove cover image</button>}
              </div>
            </div>
            <label className="feature-field">Community name<input required minLength={3} maxLength={100} value={communityDraft.name} onChange={(event) => updateCommunityDraft('name', event.target.value)} /></label>
            <label className="feature-field">About this community<textarea maxLength={3000} value={communityDraft.description} onChange={(event) => updateCommunityDraft('description', event.target.value)} /></label>
            <label className="feature-field">Community visibility
              <select value={communityDraft.privacy} onChange={(event) => updateCommunityDraft('privacy', event.target.value === 'private' ? 'private' : 'public')}>
                <option value="public">Public — posts are visible to everyone</option>
                <option value="private">Private — only members can view posts</option>
              </select>
            </label>
            <label className="feature-checkbox"><input type="checkbox" checked={communityDraft.postsRequireApproval} onChange={(event) => updateCommunityDraft('postsRequireApproval', event.target.checked)} /> Require moderator approval for community posts</label>
            {communityEditError && <p className="feature-error" role="alert">{communityEditError}</p>}
            <div className="community-profile-edit-actions">
              <button type="button" className="feature-secondary danger-text" disabled={communitySaving} onClick={() => void removeCommunityProfile(profileCommunity)}>Delete community profile</button>
              <span />
              <button type="button" className="feature-secondary" disabled={communitySaving} onClick={() => setCommunityDraft(null)}>Cancel</button>
              <button type="submit" className="feature-primary" disabled={communitySaving}>{communitySaving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        ) : <>
          <section className="community-profile-about">
            <h3>About this community</h3>
            <p>{profileCommunity.description.trim() || 'This community has not added a description yet.'}</p>
          </section>
          <div className="community-profile-details">
            <span><strong>Membership</strong><small>{profileCommunity.member_count} {profileCommunity.member_count === 1 ? 'member' : 'members'}</small></span>
            <span><strong>Post review</strong><small>{profileCommunity.posts_require_approval ? 'Posts are reviewed by moderators' : 'Posts are shared immediately'}</small></span>
          </div>
          {membershipError && <p className="feature-error" role="alert">{membershipError}</p>}
          <div className="community-profile-actions">
            {profileCommunity.owner_id === user?.id ? <>
              <span className="community-owner-badge">You manage this community</span>
              <button type="button" className="feature-secondary" onClick={() => beginCommunityEdit(profileCommunity)}>Edit profile</button>
            </> : (
              <button
                type="button"
                className={profileCommunity.is_member ? 'feature-secondary' : 'feature-primary'}
                disabled={membershipBusyId === profileCommunity.id}
                onClick={() => void membership(profileCommunity.id, profileCommunity.is_member)}
              >
                {membershipBusyId === profileCommunity.id ? 'Updating…' : !user ? 'Sign in to join' : profileCommunity.is_member ? 'Leave community' : 'Join community'}
              </button>
            )}
            <button type="button" className="feature-secondary" onClick={() => {
              setCommunityDraft(null)
              setSelectedId(profileCommunity.id)
              setProfileCommunityId('')
            }}>View posts</button>
          </div>
        </>}
      </section>
      </div>}
    </div>
  )
}

export function PostCard({ post, user, onViewProfile }: { post: Post; user: AuthUser | null; onViewProfile?: (username: string) => void }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null)

  async function updateLike(liked: boolean) {
    try {
      await setPostLiked(post.id, liked)
      await queryClient.invalidateQueries({ queryKey: ['posts'] })
      await queryClient.invalidateQueries({ queryKey: ['community-posts'] })
      await queryClient.invalidateQueries({ queryKey: ['public-profile'] })
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not update reaction')
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (!user || event.button !== 0 || !(event.target instanceof Element)) {
      lastTap.current = null
      return
    }
    if (event.target.closest('button, a, input, textarea, select, [contenteditable="true"]')) {
      lastTap.current = null
      return
    }

    const now = Date.now()
    const previousTap = lastTap.current
    if (previousTap && now - previousTap.at <= 350 && Math.hypot(event.clientX - previousTap.x, event.clientY - previousTap.y) <= 24) {
      lastTap.current = null
      if (!post.is_liked) void updateLike(true)
      return
    }
    lastTap.current = { at: now, x: event.clientX, y: event.clientY }
  }

  return (
    <article className="post-card feature-post" onPointerUp={handlePointerUp} onPointerCancel={() => { lastTap.current = null }}>
      <div className="post-header">
        {post.author_avatar
          ? <ProfilePicture src={post.author_avatar} alt={`${post.author_name}'s profile picture`} />
          : <span className="avatar-placeholder">{post.author_name.slice(0, 1).toUpperCase()}</span>}
        <div><strong>{onViewProfile
          ? <button type="button" className="post-author-link" onClick={() => onViewProfile(post.author_username)}>{post.author_name}</button>
          : post.author_name}</strong><span>@{post.author_username} · {new Date(post.created_at).toLocaleString()}</span></div>
      </div>
      <p className="post-copy">{post.content}</p>
      {post.media_urls.length > 0 && <div className="feature-post-media">
        {post.media_urls.map((url, index) => <img key={`${url}-${index}`} src={url} alt={`Post attachment ${index + 1}`} />)}
      </div>}
      <div className="post-actions">
        <button className={post.is_liked ? 'liked' : ''} disabled={!user} onClick={() => void updateLike(!post.is_liked)}>♥ {post.reaction_count}</button>
        <button onClick={() => setOpen((value) => !value)}><MessageSquare size={16} /> Comments</button>
      </div>
      {open && <CommentsList postId={post.id} user={user} onViewProfile={onViewProfile} />}
    </article>
  )
}

function CommentsList({ postId, user, onViewProfile }: { postId: string; user: AuthUser | null; onViewProfile?: (username: string) => void }) {
  const queryClient = useQueryClient()
  const commentsQuery = useQuery({ queryKey: ['post-comments', postId, user?.id], queryFn: () => getPostComments(postId), retry: false })
  const [content, setContent] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      await addPostComment(postId, content)
      setContent('')
      await queryClient.invalidateQueries({ queryKey: ['post-comments', postId] })
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : 'Could not add comment')
    }
  }
  return <div className="feature-comments">
    {commentsQuery.data?.map((comment) => <CommentRow key={comment.id} comment={comment} onViewProfile={onViewProfile} />)}
    {commentsQuery.isLoading && <small>Loading comments…</small>}
    {commentsQuery.error && <small className="feature-error">{commentsQuery.error.message}</small>}
    {user && <form className="feature-comment-form" onSubmit={(event) => void submit(event)}>
      <textarea required maxLength={5000} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Write a comment…" />
      <button className="feature-secondary" disabled={!content.trim()}>Comment</button>
    </form>}
    {error && <small className="feature-error">{error}</small>}
  </div>
}

function CommentRow({ comment, onViewProfile }: { comment: Comment; onViewProfile?: (username: string) => void }) {
  return <article className="feature-comment">
    <strong>{onViewProfile
      ? <button type="button" className="text-link" onClick={() => onViewProfile(comment.username)}>{comment.full_name}</button>
      : comment.full_name}</strong>
    <small>@{comment.username} · {new Date(comment.created_at).toLocaleString()}</small>
    <p>{comment.content}</p>
  </article>
}

export function ProjectsScreen({ user, onViewProfile }: Props & { onViewProfile?: (username: string) => void }) {
  const queryClient = useQueryClient()
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: listProjects, retry: false })
  const [editing, setEditing] = useState<Project | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [coverUrl, setCoverUrl] = useState('')
  const [repositoryUrl, setRepositoryUrl] = useState('')
  const [liveUrl, setLiveUrl] = useState('')
  const [error, setError] = useState('')

  function beginEdit(project: Project) {
    setEditing(project)
    setTitle(project.title)
    setDescription(project.description)
    setCoverUrl(project.cover_url ?? '')
    setRepositoryUrl(project.repository_url ?? '')
    setLiveUrl(project.live_url ?? '')
    setError('')
  }

  function resetForm() {
    setEditing(null)
    setTitle('')
    setDescription('')
    setCoverUrl('')
    setRepositoryUrl('')
    setLiveUrl('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await saveProject({
        ...(editing ?? {}),
        title,
        description,
        cover_url: coverUrl || null,
        repository_url: repositoryUrl || null,
        live_url: liveUrl || null,
      })
      resetForm()
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save project')
    }
  }

  async function remove(project: Project) {
    if (!window.confirm(`Delete "${project.title}" and its feedback?`)) return
    try {
      await deleteProject(project.id)
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete project')
    }
  }

  return <div className="feature-stack">
    {user && <form className="feature-panel feature-form" onSubmit={(event) => void submit(event)}>
      <div><h2>{editing ? 'Edit portfolio project' : 'Upload a portfolio project'}</h2><p>Add a cover image, project summary, repository, or live demo. Your published projects appear on your public profile so collaborators can discover your work.</p></div>
      <label className="feature-field">Project title<input required minLength={2} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="feature-field">Description<textarea maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <ImageUpload value={coverUrl} onChange={setCoverUrl} />
      <div className="feature-form-grid">
        <label className="feature-field">Repository URL<input type="url" value={repositoryUrl} onChange={(event) => setRepositoryUrl(event.target.value)} /></label>
        <label className="feature-field">Live demo URL<input type="url" value={liveUrl} onChange={(event) => setLiveUrl(event.target.value)} /></label>
      </div>
      {error && <p className="feature-error" role="alert">{error}</p>}
      <div className="feature-actions"><button className="feature-primary">{editing ? 'Save changes' : 'Publish project'}</button>{editing && <button type="button" className="feature-secondary" onClick={resetForm}>Cancel</button>}</div>
    </form>}
    {projectsQuery.isLoading ? <p className="catalog-state">Loading projects…</p> : projectsQuery.error
      ? <p className="feature-error">{projectsQuery.error.message}</p>
      : projectsQuery.data?.length ? <div className="feature-project-grid">
        {projectsQuery.data.map((project) => <ProjectCard key={project.id} project={project} user={user} onEdit={beginEdit} onDelete={(item) => void remove(item)} onViewProfile={onViewProfile} />)}
      </div> : <p className="catalog-state">No projects have been shared yet.</p>}
  </div>
}

function ProjectCard({ project, user, onEdit, onDelete, onViewProfile }: { project: Project; user: AuthUser | null; onEdit: (project: Project) => void; onDelete: (project: Project) => void; onViewProfile?: (username: string) => void }) {
  const queryClient = useQueryClient()
  const commentsQuery = useQuery({ queryKey: ['project-comments', project.id], queryFn: () => getProjectComments(project.id), retry: false })
  const [content, setContent] = useState('')
  const [error, setError] = useState('')
  async function comment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      await addProjectComment(project.id, content)
      setContent('')
      await queryClient.invalidateQueries({ queryKey: ['project-comments', project.id] })
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : 'Could not send feedback')
    }
  }
  return <article className="feature-panel project-card">
    {project.cover_url && <img className="project-cover" src={project.cover_url} alt="" />}
    <div className="project-card-content">
      <div className="project-title">      <div><h3>{project.title}</h3><small>By {onViewProfile && project.username
        ? <button className="text-link" type="button" onClick={() => onViewProfile(project.username!)}>{project.full_name ?? project.username}</button>
        : project.full_name ?? project.username}</small></div>
        {user?.id === project.owner_id && <div className="feature-actions">
          <button className="feature-icon" aria-label="Edit project" onClick={() => onEdit(project)}><Pencil size={15} /></button>
          <button className="feature-icon danger" aria-label="Delete project" onClick={() => onDelete(project)}><Trash2 size={15} /></button>
        </div>}
      </div>
      <p>{project.description}</p>
      <div className="project-links">{project.repository_url && <a href={project.repository_url} target="_blank" rel="noreferrer">Repository</a>}{project.live_url && <a href={project.live_url} target="_blank" rel="noreferrer">Live demo</a>}</div>
      <div className="feature-comments">
        <strong>Feedback · {project.comment_count ?? commentsQuery.data?.length ?? 0}</strong>
        {commentsQuery.data?.map((item) => <CommentRow key={item.id} comment={item} onViewProfile={onViewProfile} />)}
        {commentsQuery.error && <small className="feature-error">{commentsQuery.error.message}</small>}
        {user && <form className="feature-comment-form" onSubmit={(event) => void comment(event)}>
          <textarea required maxLength={5000} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Leave constructive feedback…" />
          <button className="feature-secondary" disabled={!content.trim()}><Send size={14} /> Send</button>
        </form>}
        {error && <small className="feature-error">{error}</small>}
      </div>
    </div>
  </article>
}

export function NotificationsButton({ user }: Props) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const query = useQuery({ queryKey: ['notifications', user?.id], queryFn: listNotifications, enabled: Boolean(user), retry: false })
  async function markAllRead() {
    try {
      await markNotificationsRead()
      await queryClient.invalidateQueries({ queryKey: ['notifications'] })
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not mark notifications as read')
    }
  }
  async function clearNotification(id: string) {
    try {
      await deleteNotification(id)
      await queryClient.invalidateQueries({ queryKey: ['notifications'] })
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not clear notification')
    }
  }
  return <div className="notification-wrap">
    <button className="icon-button notification" aria-label="Notifications" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Bell size={20} />{Boolean(query.data?.unreadCount) && <i />}
    </button>
    {open && <section className="notification-popover" aria-label="Notifications">
      <div className="notification-heading"><strong>Notifications</strong><button onClick={() => void markAllRead()} disabled={!query.data?.unreadCount}>Mark all read</button></div>
      {!user ? <p>Sign in to view notifications.</p> : query.isLoading ? <p>Loading…</p> : query.error ? <p className="feature-error">{query.error.message}</p> : query.data?.notifications.length
        ? query.data.notifications.map((item: Notification) => <article className={item.read_at ? 'notification-row' : 'notification-row unread'} key={item.id}>
          <div className="notification-copy"><strong>{item.title}</strong><small>{item.actor_name ?? item.body} · {new Date(item.created_at).toLocaleString()}</small></div>
          <button type="button" className="notification-clear" aria-label={`Clear notification: ${item.title}`} title="Clear notification" onClick={() => void clearNotification(item.id)}><X size={14} /></button>
        </article>) : <p>No notifications yet.</p>}
    </section>}
  </div>
}

const kycDocumentOptions: { value: KycDocumentType; label: string; detail: string; icon: typeof BookOpen }[] = [
  { value: 'passport', label: 'Passport', detail: 'Passport identity page', icon: BookOpen },
  { value: 'drivers_license', label: 'Driver license', detail: 'Government-issued license', icon: BadgeCheck },
  { value: 'national_id', label: 'National ID card', detail: 'National identity document', icon: FileText },
]

function KycDocumentTypePicker({ value, onChange }: { value: KycDocumentType; onChange: (value: KycDocumentType) => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selectedOption = kycDocumentOptions.find((option) => option.value === value) ?? kycDocumentOptions[0]
  const SelectedIcon = selectedOption.icon

  useEffect(() => {
    if (!isOpen) return
    const closeOnOutsideClick = (event: Event) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setIsOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  function moveOptionFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!isOpen || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
    const options = pickerRef.current?.querySelectorAll<HTMLButtonElement>('.kyc-document-option')
    if (!options?.length) return
    event.preventDefault()
    const currentIndex = Array.from(options).findIndex((option) => option === document.activeElement)
    const direction = event.key === 'ArrowDown' ? 1 : -1
    const nextIndex = currentIndex < 0
      ? (direction === 1 ? 0 : options.length - 1)
      : (currentIndex + direction + options.length) % options.length
    options[nextIndex].focus()
  }

  return <div className={`kyc-document-picker${isOpen ? ' is-open' : ''}`} ref={pickerRef} onKeyDown={moveOptionFocus}>
    <span className="kyc-document-label">Document type</span>
    <button
      ref={triggerRef}
      className={`kyc-document-trigger${isOpen ? ' is-open' : ''}`}
      type="button"
      aria-label={`Document type: ${selectedOption.label}`}
      aria-expanded={isOpen}
      aria-controls="kyc-document-options"
      onClick={() => setIsOpen((open) => !open)}
    >
      <span className="kyc-document-icon"><SelectedIcon size={19} /></span>
      <span className="kyc-document-selected"><small>IDENTIFICATION</small><strong>{selectedOption.label}</strong></span>
      <ChevronDown className="kyc-document-chevron" size={17} />
    </button>
    {isOpen && <div className="kyc-document-options" id="kyc-document-options" role="group" aria-label="Choose a document type">
      {kycDocumentOptions.map(({ value: optionValue, label, detail, icon: OptionIcon }) => {
        const selected = optionValue === value
        return <button
          key={optionValue}
          className={`kyc-document-option${selected ? ' is-selected' : ''}`}
          type="button"
          aria-pressed={selected}
          onClick={() => {
            onChange(optionValue)
            setIsOpen(false)
            triggerRef.current?.focus()
          }}
        >
          <span className="kyc-document-option-icon"><OptionIcon size={17} /></span>
          <span className="kyc-document-option-copy"><strong>{label}</strong><small>{detail}</small></span>
          {selected && <Check className="kyc-document-option-check" size={16} />}
        </button>
      })}
    </div>}
  </div>
}

function KycVerificationPanel({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient()
  const verificationQuery = useQuery({
    queryKey: ['my-kyc', user.id],
    queryFn: getMyKycVerification,
    retry: false,
  })
  const [documentType, setDocumentType] = useState<KycDocumentType>('national_id')
  const [file, setFile] = useState<File | null>(null)
  const [inputVersion, setInputVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submitDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) {
      setError('Choose a JPG, PNG, or PDF file to submit.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await uploadKycDocument(documentType, file)
      setFile(null)
      setInputVersion((value) => value + 1)
      await queryClient.invalidateQueries({ queryKey: ['my-kyc', user.id] })
      setNotice('Your identity document was submitted privately for review.')
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not submit identity document')
    } finally {
      setBusy(false)
    }
  }

  const verification = verificationQuery.data
  const canSubmit = !verification || verification.status === 'not_submitted' || verification.status === 'rejected'
  return <section className="feature-panel kyc-panel">
    <div><h2>Identity verification</h2><p>Submit a passport, driver license, or national ID for admin verification. Other users cannot access the uploaded file; only authorized admins can review it.</p></div>
    {verificationQuery.isLoading ? <p className="rail-empty">Loading verification status…</p>
      : verificationQuery.error ? <p className="feature-error" role="alert">{verificationQuery.error.message}</p>
        : verification?.status === 'approved' ? <p className="feature-success" role="status"><Check size={16} />Identity verified.</p>
          : verification?.status === 'pending' ? <p className="kyc-status" role="status">Your {verification.document_type?.replace('_', ' ')} is awaiting admin review.</p>
            : verification?.status === 'rejected' ? <div className="kyc-rejection">
              <p className="feature-error" role="status">Your document was not approved.</p>
              {verification.rejection_reason && <p>{verification.rejection_reason}</p>}
              <p>Upload a new document to request another review.</p>
            </div> : null}
    {canSubmit && !verificationQuery.isLoading && !verificationQuery.error && <form className="feature-form kyc-upload-form" onSubmit={(event) => void submitDocument(event)}>
      <KycDocumentTypePicker value={documentType} onChange={setDocumentType} />
      <label className="feature-field">Identity document
        <input key={inputVersion} type="file" accept="image/jpeg,image/png,application/pdf" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        <small>JPG, PNG, or PDF · maximum 10 MB. Only authorized admins can access the uploaded file.</small>
      </label>
      {error && <p className="feature-error" role="alert">{error}</p>}
      {notice && <p className="feature-success" role="status"><Check size={16} />{notice}</p>}
      <button className="feature-primary" disabled={busy}>{busy ? 'Submitting privately…' : 'Submit for verification'}</button>
    </form>}
  </section>
}

export function AdminDashboardScreen() {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'users' | 'kyc' | 'courses' | 'books' | 'security'>('kyc')
  const [offset, setOffset] = useState(0)
  const [expandedCourseId, setExpandedCourseId] = useState('')
  const [feedback, setFeedback] = useState<Record<string, string>>({})
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const pageSize = 50
  const usersQuery = useQuery({
    queryKey: ['admin-users', offset],
    queryFn: () => listAdminUsers(offset, pageSize),
    enabled: tab === 'users',
    retry: false,
  })
  const kycQuery = useQuery({
    queryKey: ['admin-kyc'],
    queryFn: listAdminKycSubmissions,
    enabled: tab === 'kyc',
    retry: false,
  })
  const coursesQuery = useQuery({
    queryKey: ['admin-course-reviews'],
    queryFn: listAdminCourseReviews,
    enabled: tab === 'courses',
    retry: false,
  })
  const courseDetailsQuery = useQuery({
    queryKey: ['admin-course-review', expandedCourseId],
    queryFn: () => getAdminCourseReview(expandedCourseId),
    enabled: tab === 'courses' && Boolean(expandedCourseId),
    retry: false,
  })
  const booksQuery = useQuery({
    queryKey: ['admin-book-reviews'],
    queryFn: listAdminBookReviews,
    enabled: tab === 'books',
    retry: false,
  })

  async function handleReview(kind: 'kyc' | 'courses' | 'books', id: string, status: 'approved' | 'rejected') {
    const reason = feedback[`${kind}:${id}`]?.trim() ?? ''
    if (status === 'rejected' && !reason) {
      setError('Add a short reason before rejecting a submission.')
      return
    }
    setBusyAction(`${kind}:${id}`)
    setError('')
    try {
      if (kind === 'kyc') await reviewKycDocument(id, status, reason || undefined)
      else await reviewMarketplaceContent(kind, id, status, reason || undefined)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-kyc'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-course-reviews'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-book-reviews'] }),
        queryClient.invalidateQueries({ queryKey: ['my-kyc'] }),
      ])
      setFeedback((current) => ({ ...current, [`${kind}:${id}`]: '' }))
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Could not save review')
    } finally {
      setBusyAction('')
    }
  }

  const tabs: Array<{ id: typeof tab; label: string }> = [
    { id: 'kyc', label: 'Identity checks' },
    { id: 'users', label: 'Users' },
    { id: 'courses', label: 'Course review' },
    { id: 'books', label: 'Book review' },
    { id: 'security', label: 'Password & security' },
  ]
  return <div className="feature-stack admin-dashboard">
    <nav className="filter-row admin-tabs" aria-label="Admin dashboard sections">
      {tabs.map((item) => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>)}
    </nav>
    {error && <p className="feature-error" role="alert">{error}</p>}
    {tab === 'users' ? usersQuery.isLoading ? <p className="rail-empty">Loading users…</p>
      : usersQuery.error ? <p className="feature-error">{usersQuery.error.message}</p>
        : <section className="feature-panel">
          <div><h2>All users</h2><p>{usersQuery.data?.total ?? 0} registered accounts.</p></div>
          {usersQuery.data?.users.length ? <div className="feature-list">
            {usersQuery.data.users.map((account: AdminUser) => <article className="feature-list-row admin-user-row" key={account.id}>
              <div><strong>{account.full_name} · @{account.username}</strong><small>{account.email} · {account.role} · joined {new Date(account.created_at).toLocaleDateString()}</small></div>
              <span className={`admin-status ${account.kyc_status}`}>{account.kyc_status.replace('_', ' ')}</span>
            </article>)}
          </div> : <p className="rail-empty">No users found.</p>}
          <div className="feature-actions">
            <button className="feature-secondary" disabled={offset === 0} onClick={() => setOffset((value) => Math.max(0, value - pageSize))}>Previous</button>
            <span>Showing {usersQuery.data?.total ? offset + 1 : 0}–{Math.min(offset + pageSize, usersQuery.data?.total ?? 0)} of {usersQuery.data?.total ?? 0}</span>
            <button className="feature-secondary" disabled={offset + pageSize >= (usersQuery.data?.total ?? 0)} onClick={() => setOffset((value) => value + pageSize)}>Next</button>
          </div>
        </section>
      : tab === 'kyc' ? kycQuery.isLoading ? <p className="rail-empty">Loading identity submissions…</p>
        : kycQuery.error ? <p className="feature-error">{kycQuery.error.message}</p>
          : <section className="feature-panel">
            <div><h2>Identity checks</h2><p>Submitted identity documents are private and visible only to authorized admins.</p></div>
            {kycQuery.data?.length ? <div className="feature-list">
              {kycQuery.data.map((submission: AdminKycSubmission) => <article className="admin-review-card" key={submission.user_id}>
                <div><strong>{submission.full_name} · @{submission.username}</strong><small>{submission.email} · {submission.document_type.replace('_', ' ')} · {(Number(submission.file_size) / (1024 * 1024)).toFixed(1)} MB</small></div>
                <a className="feature-secondary admin-document-link" href={getAdminKycDocumentUrl(submission.user_id)} target="_blank" rel="noreferrer">Download private document</a>
                <textarea aria-label={`Review note for ${submission.full_name}`} placeholder="Reason required if rejecting" value={feedback[`kyc:${submission.user_id}`] ?? ''} onChange={(event) => setFeedback((current) => ({ ...current, [`kyc:${submission.user_id}`]: event.target.value }))} />
                <div className="feature-actions">
                  <button className="feature-primary" disabled={busyAction === `kyc:${submission.user_id}`} onClick={() => void handleReview('kyc', submission.user_id, 'approved')}>Approve</button>
                  <button className="feature-secondary danger-text" disabled={busyAction === `kyc:${submission.user_id}`} onClick={() => void handleReview('kyc', submission.user_id, 'rejected')}>Reject</button>
                </div>
              </article>)}
            </div> : <p className="rail-empty">No identity documents are waiting for review.</p>}
          </section>
      : tab === 'courses' ? coursesQuery.isLoading ? <p className="rail-empty">Loading course reviews…</p>
        : coursesQuery.error ? <p className="feature-error">{coursesQuery.error.message}</p>
          : <section className="feature-panel">
            <div><h2>Course review</h2><p>Courses remain hidden from learners until approved.</p></div>
            {coursesQuery.data?.length ? <div className="feature-list">
              {coursesQuery.data.map((course: AdminCourseReview) => <article className="admin-review-card" key={course.id}>
                <div><strong>{course.title}</strong><small>By {course.creator_name} (@{course.creator_username}) · {course.lesson_count} lessons · {course.is_free ? 'Free' : `${(course.price_cents / 100).toFixed(2)} SLE`}</small></div>
                <p>{course.description}</p>
                <button className="feature-secondary" onClick={() => setExpandedCourseId((current) => current === course.id ? '' : course.id)}>{expandedCourseId === course.id ? 'Hide course content' : 'Review course content'}</button>
                {expandedCourseId === course.id && (courseDetailsQuery.isLoading ? <p>Loading course content…</p>
                  : courseDetailsQuery.error ? <p className="feature-error">{courseDetailsQuery.error.message}</p>
                    : courseDetailsQuery.data?.course.modules.map((module) => <section className="admin-course-module" key={module.id}>
                      <strong>{module.title}</strong>
                      {module.lessons.map((lesson) => <article key={lesson.id}><b>{lesson.title}</b><p>{lesson.notes}</p>{lesson.video_url && <a href={lesson.video_url} target="_blank" rel="noreferrer">Open lesson video</a>}</article>)}
                    </section>))}
                <textarea aria-label={`Review note for ${course.title}`} placeholder="Reason required if rejecting" value={feedback[`courses:${course.id}`] ?? ''} onChange={(event) => setFeedback((current) => ({ ...current, [`courses:${course.id}`]: event.target.value }))} />
                <div className="feature-actions">
                  <button className="feature-primary" disabled={busyAction === `courses:${course.id}`} onClick={() => void handleReview('courses', course.id, 'approved')}>Approve</button>
                  <button className="feature-secondary danger-text" disabled={busyAction === `courses:${course.id}`} onClick={() => void handleReview('courses', course.id, 'rejected')}>Reject</button>
                </div>
              </article>)}
            </div> : <p className="rail-empty">No courses are waiting for review.</p>}
          </section>
      : tab === 'security' ? <PasswordChangePanel />
      : booksQuery.isLoading ? <p className="rail-empty">Loading book reviews…</p>
        : booksQuery.error ? <p className="feature-error">{booksQuery.error.message}</p>
          : <section className="feature-panel">
            <div><h2>Book review</h2><p>Books remain out of the bookshop until approved.</p></div>
            {booksQuery.data?.length ? <div className="feature-list">
              {booksQuery.data.map((book: AdminBookReview) => <article className="admin-review-card" key={book.id}>
                <div><strong>{book.title} · {book.author_name}</strong><small>By {book.seller_name} (@{book.seller_username}) · {book.format} · {(book.price_cents / 100).toFixed(2)} {book.currency_code}</small></div>
                <p>{book.description}</p>
                {book.digital_file_name && <a className="feature-secondary admin-document-link" href={getAdminBookFileUrl(book.id)} target="_blank" rel="noreferrer">Download book file</a>}
                <textarea aria-label={`Review note for ${book.title}`} placeholder="Reason required if rejecting" value={feedback[`books:${book.id}`] ?? ''} onChange={(event) => setFeedback((current) => ({ ...current, [`books:${book.id}`]: event.target.value }))} />
                <div className="feature-actions">
                  <button className="feature-primary" disabled={busyAction === `books:${book.id}`} onClick={() => void handleReview('books', book.id, 'approved')}>Approve</button>
                  <button className="feature-secondary danger-text" disabled={busyAction === `books:${book.id}`} onClick={() => void handleReview('books', book.id, 'rejected')}>Reject</button>
                </div>
              </article>)}
            </div> : <p className="rail-empty">No books are waiting for review.</p>}
          </section>}
  </div>
}

export function ProfileScreen({ user, onUpdated, onOpenPortfolio }: { user: AuthUser; onUpdated: (user: AuthUser) => void; onOpenPortfolio?: () => void }) {
  const [fullName, setFullName] = useState(user.full_name)
  const [username, setUsername] = useState(user.username)
  const [headline, setHeadline] = useState(user.headline ?? '')
  const [bio, setBio] = useState(user.bio ?? '')
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url ?? '')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState<'save' | 'delete' | null>(null)

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusyAction('save')
    setError('')
    setNotice('')
    try {
      const result = await saveProfile({ fullName, username, headline: headline || null, bio: bio || null, avatarUrl: avatarUrl || null })
      onUpdated({ ...user, ...result.user })
      setNotice('Profile saved.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save profile')
    } finally {
      setBusyAction(null)
    }
  }

  async function removeProfilePicture() {
    setBusyAction('delete')
    setError('')
    setNotice('')
    try {
      await deleteProfilePicture()
      setAvatarUrl('')
      onUpdated({ ...user, avatar_url: null })
      setNotice('Profile picture deleted.')
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete profile picture')
    } finally {
      setBusyAction(null)
    }
  }

  return <div className="feature-stack">
    <KycVerificationPanel user={user} />
    <section className="feature-panel portfolio-manage-card">
      <div><h2>Your portfolio</h2><p>Share projects, screenshots, repository links, and live demos. Other learners can browse these from your public profile.</p></div>
      <button className="feature-secondary" type="button" onClick={onOpenPortfolio}>Manage portfolio projects <ChevronRight size={15} /></button>
    </section>
    <form className="feature-panel feature-form" onSubmit={(event) => void updateProfile(event)}>
      <div><h2>Public profile</h2><p>Manage how you appear to other learners. Your profile photo is visible beside your posts and messages.</p></div>
      <div className="profile-photo-editor">
        {avatarUrl
          ? <ProfilePicture src={avatarUrl} alt="Your profile picture" imageClassName="profile-photo-preview" />
          : <span className="avatar-placeholder">{fullName.trim().charAt(0).toUpperCase() || '?'}</span>}
        <span><strong>Profile photo</strong><small>Upload a square photo or use the initials shown until you add one.</small></span>
      </div>
      <label className="feature-field">Full name<input required minLength={2} maxLength={100} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
      <label className="feature-field">Username<input required minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" value={username} onChange={(event) => setUsername(event.target.value)} /></label>
      <label className="feature-field">Headline<input maxLength={160} value={headline} onChange={(event) => setHeadline(event.target.value)} /></label>
      <label className="feature-field">About you<textarea maxLength={2000} value={bio} onChange={(event) => setBio(event.target.value)} /></label>
      <ImageUpload value={avatarUrl} onChange={setAvatarUrl} label="Upload profile photo" />
      {avatarUrl && <button type="button" className="feature-secondary danger-text" disabled={busyAction !== null} onClick={() => void removeProfilePicture()}><Trash2 size={14} />{busyAction === 'delete' ? 'Deleting…' : 'Delete profile picture'}</button>}
      <button className="feature-primary" disabled={busyAction !== null}>{busyAction === 'save' ? 'Saving…' : 'Save profile'}</button>
    </form>
    {notice && <p className="feature-success"><Check size={16} />{notice}</p>}
    {error && <p className="feature-error" role="alert">{error}</p>}
  </div>
}

export function PublicProfileScreen({ username, viewer, onMessage, onBack, onEditProfile, onNeedSignIn, onViewProfile }: {
  username: string
  viewer: AuthUser | null
  onMessage: (profile: PublicProfile) => void
  onBack: () => void
  onEditProfile: () => void
  onNeedSignIn: () => void
  onViewProfile: (username: string) => void
}) {
  const queryClient = useQueryClient()
  const [followBusy, setFollowBusy] = useState(false)
  const [followError, setFollowError] = useState('')
  const [connectionList, setConnectionList] = useState<'followers' | 'following' | null>(null)
  const profileQuery = useQuery({
    queryKey: ['public-profile', username],
    queryFn: () => getPublicProfile(username),
    enabled: Boolean(username),
    retry: false,
  })
  const connectionsQuery = useInfiniteQuery({
    queryKey: ['profile-connections', username, connectionList],
    queryFn: ({ pageParam }) => {
      if (!connectionList) throw new Error('Choose a connection list first')
      return listProfileConnections(username, connectionList, pageParam)
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.people.length, 0)
      return loaded < lastPage.total ? loaded : undefined
    },
    enabled: connectionList !== null,
  })

  if (profileQuery.isLoading) return <p className="catalog-state" role="status">Loading public profile…</p>
  if (profileQuery.error) return <p className="catalog-state error" role="alert">{profileQuery.error.message}</p>
  const profile = profileQuery.data
  if (!profile) return <p className="catalog-state">Profile not found.</p>
  const profileId = profile.id
  const isFollowing = profile.is_following
  const isOwnProfile = viewer?.id === profile.id

  async function toggleFollow() {
    if (!viewer) {
      onNeedSignIn()
      return
    }
    setFollowBusy(true)
    setFollowError('')
    try {
      await setFollowed(profileId, !isFollowing)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['public-profile', username] }),
        queryClient.invalidateQueries({ queryKey: ['profile-connections', username] }),
        queryClient.invalidateQueries({ queryKey: ['suggested-people'] }),
      ])
    } catch (followFailure) {
      setFollowError(followFailure instanceof Error ? followFailure.message : 'Could not update follow')
    } finally {
      setFollowBusy(false)
    }
  }

  return <div className="feature-stack public-profile">
    <button type="button" className="public-profile-back feature-secondary" onClick={onBack}>
      <ChevronLeft size={15} /> Back
    </button>
    <section className="feature-panel public-profile-hero">
      {profile.avatar_url
        ? <ProfilePicture src={profile.avatar_url} alt={`${profile.full_name}'s profile picture`} className="public-profile-avatar-trigger" imageClassName="public-profile-avatar" />
        : <span className="public-profile-avatar avatar-placeholder">{profile.full_name.trim().charAt(0).toUpperCase() || '?'}</span>}
      <div className="public-profile-intro">
        <p className="eyebrow">@{profile.username} · {profile.role}</p>
        <h2>{profile.full_name}</h2>
        {profile.headline && <p>{profile.headline}</p>}
        <div className="public-profile-stats">
          <span><strong>{profile.post_count}</strong> posts</span>
          <span><strong>{profile.level}</strong> level</span>
          <button type="button" onClick={() => setConnectionList('followers')}><strong>{profile.follower_count}</strong> followers</button>
          <button type="button" onClick={() => setConnectionList('following')}><strong>{profile.following_count}</strong> following</button>
        </div>
      </div>
      <div className="public-profile-actions">
        {isOwnProfile ? (
          <button type="button" className="feature-primary" onClick={onEditProfile}>Edit profile</button>
        ) : <>
          <button
            type="button"
            className={profile.is_following ? 'feature-secondary profile-following' : 'feature-primary'}
            aria-pressed={profile.is_following}
            disabled={followBusy}
            onClick={() => void toggleFollow()}
          >
            {followBusy ? 'Updating…' : profile.is_following ? 'Following' : 'Follow'}
          </button>
          <button type="button" className="feature-secondary" onClick={() => viewer ? onMessage(profile) : onNeedSignIn()}>
            <MessageSquare size={15} /> Message
          </button>
        </>}
      </div>
    </section>
    {followError && <p className="feature-error" role="alert">{followError}</p>}
    {connectionList && <section className="feature-panel public-profile-connections" aria-label={`${connectionList} list`}>
      <div className="public-profile-section-heading">
        <h2>{connectionList === 'followers' ? 'Followers' : 'Following'}</h2>
        <button type="button" className="feature-secondary" onClick={() => setConnectionList(null)}>Close</button>
      </div>
      {connectionsQuery.isLoading && <p>Loading {connectionList}…</p>}
      {connectionsQuery.error && <p className="feature-error" role="alert">{connectionsQuery.error.message}</p>}
      <div className="public-profile-connection-list">
        {connectionsQuery.data?.pages.flatMap((page) => page.people).map((person) => (
          <div className="public-profile-connection" key={person.id}>
            {person.avatar_url
              ? <ProfilePicture src={person.avatar_url} alt={`${person.full_name}'s profile picture`} className="public-profile-connection-avatar" />
              : <span className="public-profile-connection-avatar">{person.full_name.trim().charAt(0).toUpperCase() || '?'}</span>}
            <button type="button" className="public-profile-connection-open" onClick={() => onViewProfile(person.username)}>
              <span className="public-profile-connection-copy"><strong>{person.full_name}</strong><small>@{person.username}</small></span>
            </button>
          </div>
        ))}
      </div>
      {!connectionsQuery.isLoading && !connectionsQuery.error && !connectionsQuery.data?.pages.some((page) => page.people.length) && <p className="rail-empty">No {connectionList} yet.</p>}
      {connectionsQuery.hasNextPage && <button type="button" className="feature-secondary" disabled={connectionsQuery.isFetchingNextPage} onClick={() => void connectionsQuery.fetchNextPage()}>
        {connectionsQuery.isFetchingNextPage ? 'Loading…' : 'Load more'}
      </button>}
    </section>}
    {profile.bio && <section className="feature-panel public-profile-about">
      <h3>About</h3><p>{profile.bio}</p>
    </section>}
    <section className="feature-panel public-profile-posts">
      <div className="public-profile-section-heading"><h2>Posts</h2><small>{profile.post_count} public posts</small></div>
      {profile.posts.length
        ? profile.posts.map((post) => <PostCard key={post.id} post={post} user={viewer} onViewProfile={onViewProfile} />)
        : <p className="rail-empty">{isOwnProfile ? 'You have not shared any public posts yet.' : 'No public posts yet.'}</p>}
    </section>
    <section className="feature-panel">
      <div><h2>Portfolio</h2><p>{isOwnProfile ? 'Your public project showcase.' : `${profile.full_name}'s published projects and work samples.`}</p></div>
      {profile.projects.length
        ? <div className="public-portfolio-grid">{profile.projects.map((project) => <article className="public-portfolio-card" key={project.id}>
          {project.cover_url && <img src={project.cover_url} alt={`${project.title} project cover`} />}
          <div><h3>{project.title}</h3><p>{project.description || 'No description provided.'}</p>
            <span className="project-links">{project.repository_url && <a href={project.repository_url} target="_blank" rel="noreferrer">Repository</a>}{project.live_url && <a href={project.live_url} target="_blank" rel="noreferrer">Live demo</a>}</span>
          </div>
        </article>)}</div>
        : <p className="rail-empty">{isOwnProfile ? 'Your portfolio is empty. Add a project to help collaborators discover your work.' : 'No portfolio projects have been shared yet.'}</p>}
    </section>
    {profile.skills.length > 0 && <section className="feature-panel">
      <h2>Skills</h2>
      <div className="public-profile-skills">{profile.skills.map((skill) => <span key={skill.name}>{skill.name}<small>{skill.proficiency}</small></span>)}</div>
    </section>}
    <p className="public-profile-joined">Member since {new Date(profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
  </div>
}

const helpArticles = [
  {
    category: 'Explore',
    question: 'Where can I find courses, tutorials, and roadmaps?',
    answer: 'Open Explore. Use the Courses, Tutorials, and Roadmaps tabs to switch between learning resources.',
  },
  {
    category: 'Learning',
    question: 'How do I start a course or find one I already joined?',
    answer: 'Browse courses in Explore. Free courses can be joined from their course card. Your joined and completed courses appear in My Learning.',
  },
  {
    category: 'Checkout',
    question: 'Does the development checkout charge real money?',
    answer: 'No. In development, checkout is simulated: it does not collect money or send seller payouts. Real payment processing is not enabled in this environment.',
  },
  {
    category: 'Books',
    question: 'Where can I browse or list developer books?',
    answer: 'Open Books from the main navigation to browse listings or manage your own. Development purchases use the same simulated checkout flow.',
  },
  {
    category: 'Account',
    question: 'How do I change my theme or password?',
    answer: 'Open Settings. The Appearance section controls the theme, and Password & security lets you change your password after confirming your current one.',
  },
  {
    category: 'Messaging',
    question: 'How do I contact another learner?',
    answer: 'Open a learner’s public profile and choose Message, or continue an existing conversation from Messages.',
  },
]

const helpShortcuts = [
  { label: 'Explore learning', detail: 'Courses, tutorials, and roadmaps', icon: Compass, destination: 'Explore' },
  { label: 'My Learning', detail: 'Your joined courses and progress', icon: GraduationCap, destination: 'My Learning' },
  { label: 'Developer books', detail: 'Browse books and listings', icon: BookOpen, destination: 'Books' },
  { label: 'Messages', detail: 'Open your conversations', icon: MessageCircle, destination: 'Messages' },
  { label: 'Communities', detail: 'Learn with other members', icon: Users, destination: 'Communities' },
  { label: 'Settings', detail: 'Appearance and account security', icon: Settings, destination: 'Settings' },
]

export function HelpSupportScreen({ onNavigate }: { onNavigate: (destination: string) => void }) {
  const [search, setSearch] = useState('')
  const normalizedSearch = search.trim().toLowerCase()
  const matchingArticles = helpArticles.filter((article) =>
    `${article.category} ${article.question} ${article.answer}`.toLowerCase().includes(normalizedSearch),
  )

  return <div className="help-support feature-stack">
    <section className="help-center-hero">
      <p className="eyebrow">HELP CENTER</p>
      <h2>How can we help?</h2>
      <p>Find quick answers and shortcuts to the right part of SkillShare.</p>
      <label className="help-search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search help articles"
          aria-label="Search help articles"
        />
      </label>
    </section>

    <section className="help-section">
      <div className="help-section-heading"><h2>Quick links</h2><p>Go straight to a feature.</p></div>
      <div className="help-shortcuts">
        {helpShortcuts.map(({ label, detail, icon: Icon, destination }) => (
          <button type="button" className="help-shortcut" key={destination} onClick={() => onNavigate(destination)}>
            <span className="help-shortcut-icon"><Icon size={18} /></span>
            <span className="help-shortcut-copy"><strong>{label}</strong><small>{detail}</small></span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>

    <section className="help-section">
      <div className="help-section-heading"><h2>Frequently asked questions</h2><p>Search answers about learning, checkout, and your account.</p></div>
      {matchingArticles.length ? (
        <div className="help-faq-list">
          {matchingArticles.map((article) => (
            <details className="help-faq" key={article.question}>
              <summary><span><small>{article.category}</small><strong>{article.question}</strong></span><ChevronDown size={18} aria-hidden="true" /></summary>
              <p>{article.answer}</p>
            </details>
          ))}
        </div>
      ) : (
        <p className="help-no-results" role="status">No help articles match “{search}”. Try a different search.</p>
      )}
    </section>

    <section className="help-contact feature-panel">
      <div><h2>Need help from the community?</h2><p>There isn’t a dedicated support inbox connected in this build. You can ask other learners in Communities or continue a conversation in Messages.</p></div>
      <div className="feature-actions">
        <button type="button" className="feature-primary" onClick={() => onNavigate('Communities')}>Visit communities</button>
        <button type="button" className="feature-secondary" onClick={() => onNavigate('Messages')}>Open messages</button>
      </div>
    </section>
  </div>
}

function PasswordChangePanel() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.')
      setNotice('')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setNotice('Password changed.')
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : 'Could not change password')
    } finally {
      setBusy(false)
    }
  }

  return <form className="feature-panel feature-form" onSubmit={(event) => void updatePassword(event)}>
    <div><h2>Password & security</h2><p>Change your account password. Confirm your current password first; new passwords must be at least 10 characters.</p></div>
    <label className="feature-field">Current password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
    <label className="feature-field">New password<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
    <label className="feature-field">Confirm new password<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
    {notice && <p className="feature-success"><Check size={16} />{notice}</p>}
    {error && <p className="feature-error" role="alert">{error}</p>}
    <button className="feature-primary" disabled={busy}>{busy ? 'Changing password…' : 'Change password'}</button>
  </form>
}

export function AccountSettings({ user, dark, onThemeChange }: { user: AuthUser; dark: boolean; onThemeChange: (dark: boolean) => void }) {
  return <div className="feature-stack">
    <section className="feature-panel">
      <h2>Account</h2>
      <div className="feature-list">
        <div className="feature-list-row"><span><strong>Email address</strong><small>Used to sign in to your account</small></span><strong>{user.email}</strong></div>
        <div className="feature-list-row"><span><strong>Username</strong><small>Your public handle</small></span><strong>@{user.username}</strong></div>
      </div>
    </section>
    <section className="feature-panel">
      <h2>Appearance</h2>
      <p>Choose the display theme for SkillShare on this device.</p>
      <label className="feature-field">Theme
        <select value={dark ? 'dark' : 'light'} onChange={(event) => onThemeChange(event.target.value === 'dark')}>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
    </section>
    <PasswordChangePanel />
  </div>
}

function formatConversationTime(value: string) {
  const date = new Date(value)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay) return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function formatAttachmentSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let size = bytes / 1024
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }
  return `${size.toFixed(size < 10 ? 1 : 0)} ${units[unitIndex]}`
}

export function MessagesScreen({ user, initialConversationId, onViewProfile, onMobileChatChange, callController }: Props & {
  initialConversationId?: string
  onViewProfile?: (username: string) => void
  onMobileChatChange?: (open: boolean) => void
  callController: DirectCallController
}) {
  const queryClient = useQueryClient()
  const directCall = callController
  const [search, setSearch] = useState('')
  const [conversationFilter, setConversationFilter] = useState<'all' | 'unread'>('all')
  const [selectedId, setSelectedId] = useState(initialConversationId ?? '')
  const [draft, setDraft] = useState('')
  const [pendingAttachment, setPendingAttachment] = useState<{ file: File; attachmentId: string | null } | null>(null)
  const attachmentInput = useRef<HTMLInputElement>(null)
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null)
  const [contextMessageId, setContextMessageId] = useState<string | null>(null)
  const [contextMenuOpenedAt, setContextMenuOpenedAt] = useState(0)
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [messageEditDraft, setMessageEditDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const conversationsQuery = useQuery({
    queryKey: ['conversations', user?.id],
    queryFn: listConversations,
    enabled: Boolean(user),
    retry: false,
  })
  const peopleQuery = useQuery({
    queryKey: ['people-search', search],
    queryFn: () => findPeople(search),
    enabled: Boolean(user && search.trim().length >= 2),
    retry: false,
  })
  const selected = conversationsQuery.data?.find((item) => item.id === selectedId)
  const conversations = conversationsQuery.data ?? []
  const visibleConversations = conversations.filter((conversation) =>
    conversationFilter === 'all' || conversation.unread_count > 0,
  )
  const messagesQuery = useQuery({
    queryKey: ['messages', selectedId],
    queryFn: async () => {
      const messages = await listMessages(selectedId)
      void queryClient.invalidateQueries({ queryKey: ['conversations', user?.id] })
      return messages
    },
    enabled: Boolean(selectedId && selected),
    retry: false,
  })

  const hasSelectedConversation = Boolean(selected)
  useEffect(() => {
    onMobileChatChange?.(hasSelectedConversation)
  }, [hasSelectedConversation, onMobileChatChange])
  useEffect(() => () => onMobileChatChange?.(false), [onMobileChatChange])

  async function openPerson(personId: string) {
    setError('')
    try {
      const result = await startConversation(personId)
      await queryClient.invalidateQueries({ queryKey: ['conversations'] })
      selectConversation(result.conversationId)
      setSearch('')
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'Could not start conversation')
    }
  }

  function selectConversation(conversationId: string) {
    setPendingAttachment(null)
    setSelectedId(conversationId)
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !selected || (!draft.trim() && !pendingAttachment)) return
    setBusy(true)
    setError('')
    try {
      let attachmentId = pendingAttachment?.attachmentId ?? null
      if (pendingAttachment && !attachmentId) {
        const result = await uploadMessageAttachment(selectedId, pendingAttachment.file)
        attachmentId = result.attachment.id
        setPendingAttachment({ ...pendingAttachment, attachmentId })
      }
      await sendMessage(selectedId, draft.trim(), replyTarget?.id ?? null, attachmentId)
      setDraft('')
      setReplyTarget(null)
      setPendingAttachment(null)
      if (attachmentInput.current) attachmentInput.current.value = ''
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['messages', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['conversations', user.id] }),
      ])
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not send message')
    } finally {
      setBusy(false)
    }
  }

  async function saveMessageEdit(message: ChatMessage) {
    if (!selected || !messageEditDraft.trim()) return
    setBusy(true)
    setError('')
    try {
      await editMessage(selectedId, message.id, messageEditDraft.trim())
      setEditingMessageId(null)
      setMessageEditDraft('')
      setContextMessageId(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['messages', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['conversations', user?.id] }),
      ])
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : 'Could not edit message')
    } finally {
      setBusy(false)
    }
  }

  async function removeMessage(message: ChatMessage, scope: 'me' | 'everyone') {
    if (!selected) return
    if (scope === 'everyone' && !window.confirm('Delete this message for everyone in the conversation?')) return
    setBusy(true)
    setError('')
    try {
      await deleteMessage(selectedId, message.id, scope)
      setContextMessageId(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['messages', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['conversations', user?.id] }),
      ])
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete message')
    } finally {
      setBusy(false)
    }
  }

  if (!user) return <p className="catalog-state">Sign in to message other learners.</p>
  return <div className={`feature-panel messages-panel${selected ? ' has-selected' : ''}`}>
    <aside className="conversation-sidebar">
      <div className="conversation-list-header">
        <div><h2>Chats</h2><p>Your conversations</p></div>
        <span>{conversations.length}</span>
      </div>
      <label className="feature-field conversation-search">Search or start a chat<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or username" /></label>
      {search.trim().length >= 2 && <div className="feature-search-results">
        {peopleQuery.isLoading ? <small>Searching…</small> : peopleQuery.error ? <small className="feature-error">{peopleQuery.error.message}</small> : peopleQuery.data?.map((person) => <div className="people-search-result" key={person.id}>
          <button type="button" onClick={() => void openPerson(person.id)}><strong>{person.full_name}</strong><small>@{person.username}</small></button>
          {onViewProfile && <button type="button" className="people-profile-action" onClick={() => onViewProfile(person.username)}>View profile</button>}
        </div>)}
      </div>}
      <div className="conversation-filters" role="group" aria-label="Filter conversations">
        <button type="button" className={conversationFilter === 'all' ? 'active' : ''} aria-pressed={conversationFilter === 'all'} onClick={() => setConversationFilter('all')}>All</button>
        <button type="button" className={conversationFilter === 'unread' ? 'active' : ''} aria-pressed={conversationFilter === 'unread'} onClick={() => setConversationFilter('unread')}>Unread</button>
      </div>
      <div className="conversation-list">
        {conversationsQuery.isLoading && <small>Loading conversations…</small>}
        {conversationsQuery.error && <small className="feature-error">{conversationsQuery.error.message}</small>}
        {visibleConversations.map((conversation: Conversation) => <div
          className={selectedId === conversation.id ? 'conversation-row selected' : 'conversation-row'}
          key={conversation.id}
        >
          {conversation.avatar_url
            ? <ProfilePicture src={conversation.avatar_url} alt={`${conversation.full_name}'s profile picture`} className="conversation-avatar" />
            : <span className="conversation-avatar">{conversation.full_name.trim().charAt(0).toUpperCase() || '?'}</span>}
          <button type="button" className="conversation-row-open" aria-label={`Open conversation with ${conversation.full_name}`} onClick={() => selectConversation(conversation.id)}>
            <span className="conversation-row-copy">
            <span className="conversation-row-heading"><strong>{conversation.full_name}</strong><time>{conversation.last_message ? formatConversationTime(conversation.last_message.created_at) : ''}</time></span>
            <span className="conversation-row-preview">{conversation.last_message
              ? `${conversation.last_message.sender_id === user.id ? 'You: ' : ''}${conversation.last_message.deleted_at ? 'This message was deleted' : conversation.last_message.content || conversation.last_message.attachment_name || ''}`
              : `@${conversation.username}`}</span>
            </span>
          </button>
          {conversation.unread_count > 0 && <span className="conversation-unread">{conversation.unread_count}</span>}
        </div>)}
        {!conversationsQuery.isLoading && !visibleConversations.length && <small>{conversationFilter === 'unread' ? 'No unread conversations.' : 'No conversations yet.'}</small>}
      </div>
    </aside>
    <section className="conversation-content">
      {!selected ? <p className="conversation-empty">Select a conversation or find a person to start one.</p> : <>
        <header className="conversation-header">
          <button type="button" className="mobile-chat-back" aria-label="Back to chats" onClick={() => selectConversation('')}><ChevronLeft size={22} /></button>
          {selected.avatar_url
            ? <ProfilePicture src={selected.avatar_url} alt={`${selected.full_name}'s profile picture`} className="conversation-avatar conversation-header-avatar" />
            : <span className="conversation-avatar conversation-header-avatar">{selected.full_name.trim().charAt(0).toUpperCase() || '?'}</span>}
          <div className="conversation-header-copy"><h2>{selected.full_name}</h2><small>@{selected.username}</small></div>
          <div className="conversation-call-actions">
            <button type="button" aria-label={`Start audio call with ${selected.full_name}`} title="Audio call" disabled={Boolean(directCall.call)} onClick={() => void directCall.startCall(selected.id, selected.other_user_id, selected.full_name, selected.avatar_url, 'audio')}>
              <Phone size={17} aria-hidden="true" />
            </button>
            <button type="button" aria-label={`Start video call with ${selected.full_name}`} title="Video call" disabled={Boolean(directCall.call)} onClick={() => void directCall.startCall(selected.id, selected.other_user_id, selected.full_name, selected.avatar_url, 'video')}>
              <Video size={17} aria-hidden="true" />
            </button>
          </div>
          {onViewProfile && <button type="button" className="conversation-header-profile" aria-label={`View ${selected.full_name}'s profile`} title="View profile" onClick={() => onViewProfile(selected.username)}><Users size={19} /></button>}
        </header>
        {directCall.callError && <p className="call-inline-error" role="alert">{directCall.callError}<button type="button" onClick={directCall.clearCallError} aria-label="Dismiss call error"><X size={14} /></button></p>}
        <div className="message-list" aria-live="polite">
          {messagesQuery.isLoading && <p>Loading messages…</p>}
          {messagesQuery.error && <p className="feature-error">{messagesQuery.error.message}</p>}
          {messagesQuery.data?.map((message: ChatMessage) => {
            const ownMessage = message.sender_id === user.id
            const isDeleted = Boolean(message.deleted_at)
            const isCallRecord = message.message_kind === 'missed_call'
            const isRead = Boolean(message.recipient_read_at && Date.parse(message.recipient_read_at) >= Date.parse(message.created_at))
            const messageAgeAtMenu = contextMenuOpenedAt - Date.parse(message.created_at)
            const withinEditWindow = messageAgeAtMenu >= 0 && messageAgeAtMenu <= 5 * 60 * 1000
            return <article
              className={isCallRecord ? `chat-call-bubble${ownMessage ? ' own' : ''}${isDeleted ? ' deleted' : ''}` : `${ownMessage ? 'chat-bubble own' : 'chat-bubble'}${isDeleted ? ' deleted' : ''}`}
              key={message.id}
              onContextMenu={(event) => {
                if (isCallRecord) return
                event.preventDefault()
                setContextMenuOpenedAt(Date.now())
                setContextMessageId(message.id)
              }}
            >
              {isCallRecord ? isDeleted
                ? <p>This message was deleted</p>
                : <>
                  <button
                    className="chat-call-card"
                    type="button"
                    disabled={Boolean(directCall.call)}
                    aria-label={`${ownMessage ? 'Call again' : 'Call back'} ${selected.full_name} by ${message.call_media_type ?? 'audio'} call`}
                    onClick={() => void directCall.startCall(
                      selected.id,
                      selected.other_user_id,
                      selected.full_name,
                      selected.avatar_url,
                      message.call_media_type ?? 'audio',
                    )}
                  >
                    <span className="chat-call-icon">
                      {message.call_media_type === 'video' ? <Video size={22} aria-hidden="true" /> : <PhoneMissed size={22} aria-hidden="true" />}
                    </span>
                    <span className="chat-call-copy">
                      <strong>{ownMessage
                        ? `${message.call_media_type === 'video' ? 'Video' : 'Voice'} call · No answer`
                        : `Missed ${message.call_media_type === 'video' ? 'video' : 'voice'} call`}</strong>
                      <span className="chat-call-action">{ownMessage ? 'Call again' : 'Tap to call back'}</span>
                    </span>
                    <time>{new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                  </button>
                  <button
                    type="button"
                    className="chat-message-menu-trigger"
                    aria-label="Missed call message options"
                    aria-expanded={contextMessageId === message.id}
                    onClick={() => {
                      setContextMenuOpenedAt(Date.now())
                      setContextMessageId((current) => current === message.id ? null : message.id)
                    }}
                  ><MoreHorizontal size={15} /></button>
                  {contextMessageId === message.id && <div className="chat-message-menu" role="menu">
                    <button role="menuitem" className="danger-text" disabled={busy} onClick={() => void removeMessage(message, 'me')}><Trash2 size={14} /> Delete for me</button>
                    {ownMessage && <button role="menuitem" className="danger-text" disabled={busy} onClick={() => void removeMessage(message, 'everyone')}><Trash2 size={14} /> Delete for everyone</button>}
                  </div>}
                </>
                : <>
              {message.reply_to_id && <div className="chat-reply-preview">
                <strong>{message.reply_to_sender_id === user.id ? 'You' : selected.full_name}</strong>
                <span>{message.reply_to_content || 'Message unavailable'}</span>
              </div>}
              {editingMessageId === message.id ? <div className="chat-edit-form">
                <textarea aria-label="Edit message" maxLength={3000} value={messageEditDraft} onChange={(event) => setMessageEditDraft(event.target.value)} />
                <div>
                  <button type="button" disabled={busy || !messageEditDraft.trim()} onClick={() => void saveMessageEdit(message)}>Save</button>
                  <button type="button" disabled={busy} onClick={() => { setEditingMessageId(null); setMessageEditDraft('') }}>Cancel</button>
                </div>
              </div> : isDeleted ? <p>This message was deleted</p> : <>
                {message.content && <p>{message.content}</p>}
                {message.attachment_id && message.attachment_url && message.attachment_type?.startsWith('image/') && <a className="chat-image-attachment" href={message.attachment_url} target="_blank" rel="noreferrer">
                  <img src={message.attachment_url} alt={message.attachment_name ?? 'Image attachment'} loading="lazy" />
                </a>}
                {message.attachment_id && message.attachment_url && message.attachment_type?.startsWith('video/') && <video className="chat-video-attachment" src={message.attachment_url} controls preload="metadata" />}
                {message.attachment_id && message.attachment_url && !message.attachment_type?.startsWith('image/') && !message.attachment_type?.startsWith('video/') && <a className="chat-file-attachment" href={message.attachment_url} target="_blank" rel="noreferrer">
                  <FileText size={20} aria-hidden="true" />
                  <span><strong>{message.attachment_name ?? 'Download attachment'}</strong><small>{message.attachment_type?.toUpperCase().replace('APPLICATION/', '')} · {formatAttachmentSize(message.attachment_size ?? 0)}</small></span>
                </a>}
              </>}
              <small>{isDeleted ? '' : <>{new Date(message.created_at).toLocaleString()}{message.edited_at && ' · edited'}
                {ownMessage && <span
                  className={`chat-message-status${isRead ? ' read' : ''}`}
                  aria-label={isRead ? 'Read' : message.delivered_at ? 'Received' : 'Delivered'}
                  title={isRead ? 'Read' : message.delivered_at ? 'Received' : 'Delivered'}
                >
                  {isRead || message.delivered_at ? <CheckCheck size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                </span>}
              </>}</small>
              {editingMessageId !== message.id && <button
                type="button"
                className="chat-message-menu-trigger"
                aria-label="Message options"
                aria-expanded={contextMessageId === message.id}
                onClick={() => {
                  setContextMenuOpenedAt(Date.now())
                  setContextMessageId((current) => current === message.id ? null : message.id)
                }}
              ><MoreHorizontal size={15} /></button>}
              {contextMessageId === message.id && <div className="chat-message-menu" role="menu">
                {!isDeleted && <button role="menuitem" onClick={() => { setReplyTarget(message); setContextMessageId(null) }}><CornerUpLeft size={14} /> Reply</button>}
                {ownMessage && !isDeleted && Boolean(message.content) && <button role="menuitem" disabled={!withinEditWindow || busy} onClick={() => {
                  setEditingMessageId(message.id)
                  setMessageEditDraft(message.content)
                  setContextMessageId(null)
                }}><Pencil size={14} /> Edit{!withinEditWindow && <small>5 min passed</small>}</button>}
                <button role="menuitem" className="danger-text" disabled={busy} onClick={() => void removeMessage(message, 'me')}><Trash2 size={14} /> Delete for me</button>
                {ownMessage && !isDeleted && <button role="menuitem" className="danger-text" disabled={busy} onClick={() => void removeMessage(message, 'everyone')}><Trash2 size={14} /> Delete for everyone</button>}
              </div>}
              </>}
            </article>
          })}
          {!messagesQuery.isLoading && messagesQuery.data?.length === 0 && <p>No messages yet. Say hello!</p>}
        </div>
        {replyTarget && <div className="chat-reply-composer">
          <div><strong>Replying to {replyTarget.sender_id === user.id ? 'yourself' : selected.full_name}</strong><span>{replyTarget.content || replyTarget.attachment_name || 'Attachment'}</span></div>
          <button type="button" aria-label="Cancel reply" onClick={() => setReplyTarget(null)}><X size={15} /></button>
        </div>}
        {pendingAttachment && <div className="chat-attachment-pending">
          <FileText size={16} aria-hidden="true" />
          <span>{pendingAttachment.file.name}</span>
          <button type="button" aria-label="Remove attachment" disabled={busy} onClick={() => {
            setPendingAttachment(null)
            if (attachmentInput.current) attachmentInput.current.value = ''
          }}><X size={14} /></button>
        </div>}
        <form className="feature-comment-form" onSubmit={(event) => void send(event)}>
          <input
            ref={attachmentInput}
            className="chat-attachment-input"
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx"
            aria-label="Choose an attachment"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              if (file) {
                setError('')
                setPendingAttachment({ file, attachmentId: null })
              }
              event.currentTarget.value = ''
            }}
          />
          <button className="message-attach-button" type="button" disabled={busy} onClick={() => attachmentInput.current?.click()} aria-label="Attach a file" title="Attach a photo, video, PDF, or DOCX">
            <Plus size={21} aria-hidden="true" />
          </button>
          <textarea maxLength={3000} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }} placeholder={`Message ${selected.full_name}…`} />
          <button className="feature-primary message-send-button" type="submit" disabled={busy || (!draft.trim() && !pendingAttachment)} aria-label={busy ? 'Sending message' : pendingAttachment && !draft.trim() ? 'Send attachment' : 'Send message'} title={busy ? 'Sending message' : 'Send message'}>
            <Send size={18} aria-hidden="true" />
          </button>
        </form>
        {error && <p className="feature-error" role="alert">{error}</p>}
      </>}
    </section>
  </div>
}
