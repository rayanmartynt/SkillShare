import type { Course } from './learning'
import type { Post } from './community'

export type Project = {
  id: string
  owner_id: string
  title: string
  description: string
  cover_url: string | null
  repository_url: string | null
  live_url: string | null
  created_at: string
  username?: string
  full_name?: string
  avatar_url?: string | null
  comment_count?: number
}

export type KycDocumentType = 'passport' | 'drivers_license' | 'national_id'
export type KycVerification = {
  status: 'not_submitted' | 'pending' | 'approved' | 'rejected'
  document_type?: KycDocumentType
  rejection_reason?: string | null
  created_at?: string
  reviewed_at?: string | null
}

export type AdminUser = {
  id: string
  email: string
  username: string
  full_name: string
  role: string
  kyc_status: KycVerification['status']
  created_at: string
}

export type AdminKycSubmission = {
  user_id: string
  document_type: KycDocumentType
  content_type: string
  file_size: number | string
  status: 'pending'
  created_at: string
  full_name: string
  username: string
  email: string
}

export type AdminCourseReview = {
  id: string
  title: string
  description: string
  category: string
  level: string
  is_free: boolean
  price_cents: number
  created_at: string
  review_feedback: string | null
  creator_name: string
  creator_username: string
  lesson_count: number
}

export type AdminBookReview = {
  id: string
  title: string
  author_name: string
  description: string
  category: string
  format: 'digital' | 'print'
  cover_url: string | null
  price_cents: number
  currency_code: string
  created_at: string
  review_feedback: string | null
  digital_file_name: string | null
  seller_name: string
  seller_username: string
}

export type Notification = {
  id: string
  kind: string
  title: string
  body: string
  resource_type: string | null
  resource_id: string | null
  created_at: string
  read_at: string | null
  actor_username: string | null
  actor_name: string | null
}

export type Conversation = {
  id: string
  other_user_id: string
  username: string
  full_name: string
  avatar_url: string | null
  last_message: ChatMessage | null
  unread_count: number
}

export type ChatMessage = {
  id: string
  sender_id: string
  content: string
  created_at: string
  delivered_at?: string | null
  recipient_read_at?: string | null
  edited_at?: string | null
  deleted_at?: string | null
  reply_to_id?: string | null
  reply_to_content?: string | null
  reply_to_sender_id?: string | null
  message_kind?: 'text' | 'missed_call'
  call_media_type?: 'audio' | 'video' | null
  call_id?: string | null
  attachment_id?: string | null
  attachment_name?: string | null
  attachment_type?: string | null
  attachment_size?: number | null
  attachment_url?: string | null
}

export type MessageAttachment = {
  id: string
  name: string
  contentType: string
  size: number
}

export type PublicProfile = {
  id: string
  username: string
  full_name: string
  avatar_url: string | null
  headline: string | null
  bio: string | null
  role: string
  xp: number
  level: number
  streak: number
  post_count: number
  created_at: string
  is_following: boolean
  follower_count: number
  following_count: number
  skills: { name: string; proficiency: string }[]
  projects: {
    id: string
    title: string
    description: string
    cover_url: string | null
    repository_url: string | null
    live_url: string | null
    created_at: string
  }[]
  posts: Post[]
}

export type ProfileConnection = {
  id: string
  username: string
  full_name: string
  avatar_url: string | null
}

export type Comment = {
  id: string
  content: string
  author_id: string
  username: string
  full_name: string
  created_at: string
  avatar_url?: string | null
}

export type CourseDraft = {
  title: string
  description: string
  category: string
  level: string
  coverUrl?: string | null
  isFree: boolean
  priceCents: number
  modules: { title: string; lessons: { title: string; contentType: string; videoUrl?: string | null; notes: string; durationMinutes: number }[] }[]
}

export type MarketplaceBook = {
  id: string
  title: string
  author_name: string
  description: string
  category: string
  format: 'digital' | 'print'
  cover_url: string
  price_cents: number
  currency_code: string
  seller_username: string
  seller_name: string
  seller_avatar: string | null
  status?: string
  review_feedback?: string | null
  sales_count?: number
}

export type MarketplaceOrder = {
  id: string
  buyer_id: string
  seller_id: string
  product_type: 'course' | 'book'
  book_format: 'digital' | 'print' | null
  course_id: string | null
  book_id: string | null
  amount_cents: number
  platform_fee_cents: number
  seller_amount_cents: number
  currency_code: string
  status: 'pending' | 'paid' | 'cancelled' | 'failed'
  payout_status: string
  created_at: string
  paid_at: string | null
  product_title: string
  buyer_name: string
  seller_name: string
  shipping_address: { fullName: string; phone: string; address: string; city: string; region: string } | null
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? `Request failed (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function createCourse(course: CourseDraft) {
  return request<{ course: { id: string; slug: string; status: string } }>('/courses', {
    method: 'POST',
    body: JSON.stringify(course),
  })
}

async function uploadMediaFile<T>(path: string, file: File, contentType: string, headers: Record<string, string> = {}) {
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': contentType, 'X-File-Name': encodeURIComponent(file.name), ...headers },
    body: file,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? `Upload failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

export async function uploadCourseVideo(file: File) {
  if (!['video/mp4', 'video/webm'].includes(file.type)) throw new Error('Choose an MP4 or WebM video')
  if (file.size > 100 * 1024 * 1024) throw new Error('Video must be 100 MB or smaller')
  return uploadMediaFile<{ id: string; url: string }>('/uploads/videos', file, file.type)
}

export async function uploadDigitalBook(file: File) {
  if (!['application/pdf', 'application/epub+zip'].includes(file.type)) throw new Error('Choose a PDF or EPUB book file')
  if (file.size > 25 * 1024 * 1024) throw new Error('Book file must be 25 MB or smaller')
  return uploadMediaFile<{ id: string; fileName: string }>('/books/files', file, file.type)
}

export async function getMyKycVerification() {
  const result = await request<{ verification: KycVerification }>('/me/kyc')
  return result.verification
}

export async function uploadKycDocument(documentType: KycDocumentType, file: File) {
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or PDF document')
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('Identity document must be 10 MB or smaller')
  return uploadMediaFile<{ verification: KycVerification }>(
    '/me/kyc/document',
    file,
    file.type,
    { 'X-Document-Type': documentType },
  )
}

export function getAdminKycDocumentUrl(userId: string) {
  return `/api/admin/kyc/${encodeURIComponent(userId)}/document`
}

export async function listAdminUsers(offset = 0, limit = 50) {
  return request<{ users: AdminUser[]; total: number }>(`/admin/users?limit=${limit}&offset=${offset}`)
}

export async function listAdminKycSubmissions() {
  const result = await request<{ submissions: AdminKycSubmission[] }>('/admin/kyc')
  return result.submissions
}

export async function reviewKycDocument(userId: string, status: 'approved' | 'rejected', rejectionReason?: string) {
  return request(`/admin/kyc/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, rejectionReason }),
  })
}

export async function listAdminCourseReviews() {
  const result = await request<{ courses: AdminCourseReview[] }>('/admin/reviews/courses')
  return result.courses
}

export async function getAdminCourseReview(courseId: string) {
  return request<{ course: Pick<AdminCourseReview, 'id' | 'title' | 'description' | 'category' | 'level' | 'is_free' | 'price_cents'> & {
    modules: Array<{
      id: string
      title: string
      lessons: Array<{ id: string; title: string; content_type: string; notes: string; video_url: string | null }>
    }>
  } }>(`/admin/reviews/courses/${encodeURIComponent(courseId)}`)
}

export async function listAdminBookReviews() {
  const result = await request<{ books: AdminBookReview[] }>('/admin/reviews/books')
  return result.books
}

export function getAdminBookFileUrl(bookId: string) {
  return `/api/admin/reviews/books/${encodeURIComponent(bookId)}/file`
}

export async function reviewMarketplaceContent(kind: 'courses' | 'books', id: string, status: 'approved' | 'rejected', feedback?: string) {
  return request(`/admin/reviews/${kind}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, feedback }),
  })
}

export async function uploadMessageAttachment(conversationId: string, file: File) {
  const isVideo = ['video/mp4', 'video/webm'].includes(file.type)
  const isImage = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)
  const isDocument = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ].includes(file.type)
  if (!isVideo && !isImage && !isDocument) {
    throw new Error('Choose an image, MP4/WebM video, PDF, or DOCX file')
  }
  const maxSize = isVideo ? 100 * 1024 * 1024 : isImage ? 10 * 1024 * 1024 : 25 * 1024 * 1024
  const maxSizeLabel = isVideo ? '100' : isImage ? '10' : '25'
  if (file.size > maxSize) throw new Error(`Attachment must be ${maxSizeLabel} MB or smaller`)
  return uploadMediaFile<{ attachment: MessageAttachment }>(
    `/conversations/${encodeURIComponent(conversationId)}/attachments`,
    file,
    file.type,
  )
}

export async function listCreatedCourses() {
  const result = await request<{ courses: (Course & { status: string; review_feedback: string | null })[] }>('/me/courses')
  return result.courses
}

export async function publishCourse(courseId: string) {
  return request(`/courses/${courseId}`, { method: 'PATCH', body: JSON.stringify({ status: 'published' }) })
}

export async function getSellerPayoutProfile() {
  const result = await request<{ profile: { wallet_phone: string; updated_at: string } | null }>('/me/payout-profile')
  return result.profile
}

export async function saveSellerPayoutProfile(walletPhone: string) {
  const compactPhone = walletPhone.trim().replace(/[()\s-]/g, '')
  const normalizedPhone = compactPhone.startsWith('00') ? `+${compactPhone.slice(2)}`
    : compactPhone.startsWith('0') ? `+232${compactPhone.slice(1)}`
      : compactPhone.startsWith('+') ? compactPhone : `+${compactPhone}`
  return request<{ profile: { wallet_phone: string; updated_at: string } }>('/me/payout-profile', {
    method: 'PUT',
    body: JSON.stringify({ walletPhone: normalizedPhone }),
  })
}

export async function listMarketplaceBooks() {
  const result = await request<{ books: MarketplaceBook[] }>('/books')
  return result.books
}

export async function listMyBooks() {
  const result = await request<{ books: MarketplaceBook[] }>('/me/books')
  return result.books
}

export async function createMarketplaceBook(book: {
  title: string
  authorName: string
  description: string
  category: string
  format: 'digital' | 'print'
  coverUrl: string
  digitalFileId: string | null
  priceCents: number
}) {
  return request<{ book: { id: string; title: string; status: string } }>('/books', {
    method: 'POST',
    body: JSON.stringify(book),
  })
}

export async function startMarketplaceCheckout(productType: 'course' | 'book', productId: string, shippingAddress?: {
  fullName: string
  phone: string
  address: string
  city: string
  region: string
} | null) {
  return request<{ orderId: string; checkoutUrl: string | null; testMode?: boolean }>('/marketplace/checkout', {
    method: 'POST',
    body: JSON.stringify({ productType, productId, shippingAddress: shippingAddress ?? null }),
  })
}

export async function startMarketplacePayment(orderId: string, payment: {
  method: 'card' | 'orange_money' | 'afrimoney'
  payerPhone?: string
}) {
  return request<{ checkoutUrl?: string; paymentCode?: string; payerPhone?: string; provider?: string }>(
    `/marketplace/orders/${encodeURIComponent(orderId)}/payment`,
    { method: 'POST', body: JSON.stringify(payment) },
  )
}

export async function listMarketplaceOrders() {
  const result = await request<{ orders: MarketplaceOrder[] }>('/me/marketplace/orders')
  return result.orders
}

export async function hideMarketplaceOrder(orderId: string) {
  return request<void>(`/me/marketplace/orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' })
}

export async function getMarketplaceOrder(orderId: string) {
  const result = await request<{ order: {
    id: string
    status: string
    product_type: 'course' | 'book'
    course_id: string | null
    book_id: string | null
    amount_cents: number
    currency_code: string
    product_title: string
    seller_name: string
    seller_phone: string | null
    book_format: 'digital' | 'print' | null
  } }>(`/marketplace/orders/${encodeURIComponent(orderId)}`)
  return result.order
}

export async function completeLocalTestCheckout(orderId: string) {
  return request<{ completed: boolean; alreadyPaid?: boolean; testMode?: boolean }>(
    `/marketplace/orders/${encodeURIComponent(orderId)}/test-complete`,
    { method: 'POST' },
  )
}

export function getDigitalBookDownloadUrl(bookId: string) {
  return `/api/books/${encodeURIComponent(bookId)}/download`
}

export async function listProjects() {
  const result = await request<{ projects: Project[] }>('/projects')
  return result.projects
}

export async function saveProject(input: Partial<Project> & { title: string }) {
  const { id, owner_id: _ownerId, created_at: _createdAt, username: _username, full_name: _fullName, avatar_url: _avatarUrl, comment_count: _commentCount, ...body } = input
  return request<{ project: Project }>(id ? `/projects/${id}` : '/projects', {
    method: id ? 'PATCH' : 'POST',
    body: JSON.stringify({
      title: body.title,
      description: body.description ?? '',
      coverUrl: body.cover_url ?? null,
      repositoryUrl: body.repository_url ?? null,
      liveUrl: body.live_url ?? null,
    }),
  })
}

export async function deleteProject(projectId: string) {
  return request<void>(`/projects/${projectId}`, { method: 'DELETE' })
}

export async function getPostComments(postId: string) {
  const result = await request<{ comments: Comment[] }>(`/posts/${postId}/comments`)
  return result.comments
}

export async function addPostComment(postId: string, content: string) {
  return request<{ comment: Comment }>(`/posts/${postId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

export async function getProjectComments(projectId: string) {
  const result = await request<{ comments: Comment[] }>(`/projects/${projectId}/comments`)
  return result.comments
}

export async function addProjectComment(projectId: string, content: string) {
  return request<{ comment: Comment }>(`/projects/${projectId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

export async function listNotifications() {
  return request<{ notifications: Notification[]; unreadCount: number }>('/me/notifications')
}

export async function markNotificationsRead(ids?: string[]) {
  return request<void>('/me/notifications/read', {
    method: 'POST',
    body: JSON.stringify(ids ? { ids } : { all: true }),
  })
}

export async function deleteNotification(id: string) {
  return request<void>(`/me/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function uploadImage(file: File) {
  const response = await fetch('/api/uploads/images', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': file.type },
    body: file,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? `Upload failed (${response.status})`)
  }
  return response.json() as Promise<{ url: string }>
}

export async function getCourseDetails(slug: string) {
  const result = await request<{ course: {
    id: string
    title: string
    description: string
    modules: { id: string; title: string; sort_order: number; lessons: { id: string; title: string; contentType: string; durationMinutes: number }[] }[]
  } }>(`/courses/${encodeURIComponent(slug)}`)
  return result.course
}

export async function getLessonDetails(id: string) {
  const result = await request<{ lesson: {
    id: string
    title: string
    content_type: string
    video_url: string | null
    notes: string
    duration_minutes: number
    example_language: string
    example_code: string
    example_output: string
    exercises: { prompt: string; options: string[] }[]
    exercises_passed: boolean
    course_id: string
    course_title: string
    course_slug: string
    completed: boolean
  } }>(`/lessons/${id}`)
  return result.lesson
}

export async function submitLessonExercises(id: string, answers: number[]) {
  return request<{ passed: boolean; score: number; total: number; results: { correct: boolean; explanation: string }[] }>(
    `/lessons/${id}/exercises`,
    { method: 'POST', body: JSON.stringify({ answers }) },
  )
}

export async function completeLesson(id: string) {
  return request<{ completed: boolean; newlyCompleted: boolean; enrollment: { progress_percent: number; completed_at: string | null } }>(
    `/lessons/${id}/complete`,
    { method: 'POST' },
  )
}

export async function saveProfile(input: {
  fullName: string
  username: string
  headline: string | null
  bio: string | null
  avatarUrl: string | null
}) {
  return request<{ user: { username: string; full_name: string; avatar_url: string | null; bio: string | null; headline: string | null } }>('/me/profile', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export async function deleteProfilePicture() {
  return request<void>('/me/profile/avatar', { method: 'DELETE' })
}

export async function changePassword(currentPassword: string, newPassword: string) {
  return request<void>('/me/password', {
    method: 'PUT',
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

export async function findPeople(query: string) {
  const result = await request<{ people: { id: string; username: string; full_name: string; avatar_url: string | null; headline: string | null }[] }>(
    `/people/search?q=${encodeURIComponent(query)}`,
  )
  return result.people
}

export async function getPublicProfile(username: string) {
  const result = await request<{ profile: PublicProfile }>(`/people/${encodeURIComponent(username)}`)
  return result.profile
}

export async function listProfileConnections(username: string, direction: 'followers' | 'following', offset: number) {
  return request<{ people: ProfileConnection[]; total: number }>(
    `/people/${encodeURIComponent(username)}/${direction}?limit=20&offset=${offset}`,
  )
}

export async function listConversations() {
  const result = await request<{ conversations: Conversation[] }>('/me/conversations')
  return result.conversations
}

export async function startConversation(recipientId: string) {
  return request<{ conversationId: string }>('/conversations', {
    method: 'POST',
    body: JSON.stringify({ recipientId }),
  })
}

export async function listMessages(conversationId: string) {
  const result = await request<{ messages: ChatMessage[] }>(`/conversations/${conversationId}/messages`)
  return result.messages
}

export async function sendMessage(
  conversationId: string,
  content: string,
  replyToId: string | null = null,
  attachmentId: string | null = null,
) {
  return request<{ message: ChatMessage }>(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content, replyToId, attachmentId }),
  })
}

export async function editMessage(conversationId: string, messageId: string, content: string) {
  return request<{ message: ChatMessage }>(`/conversations/${conversationId}/messages/${messageId}`, {
    method: 'PATCH',
    body: JSON.stringify({ content }),
  })
}

export async function deleteMessage(conversationId: string, messageId: string, scope: 'me' | 'everyone') {
  return request<{ deleted: boolean }>(`/conversations/${conversationId}/messages/${messageId}`, {
    method: 'DELETE',
    body: JSON.stringify({ scope }),
  })
}
