export type Community = {
  id: string
  owner_id?: string
  name: string
  slug: string
  description: string
  logo_url: string | null
  cover_url: string | null
  privacy: 'public' | 'private'
  member_count: number
  is_member: boolean
  can_moderate?: boolean
  posts_require_approval?: boolean
}

export type Post = {
  id: string
  content: string
  media_urls: string[]
  created_at: string
  author_username: string
  author_name: string
  author_avatar: string | null
  reaction_count: number
  is_liked: boolean
  moderation_status?: 'pending' | 'approved' | 'rejected'
}

export type CommunityMember = {
  user_id: string
  role: 'owner' | 'admin' | 'moderator' | 'member'
  joined_at: string
  username: string
  full_name: string
  avatar_url: string | null
}

export type Person = {
  id: string
  username: string
  full_name: string
  avatar_url: string | null
  headline: string | null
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

export async function listCommunities() {
  const result = await request<{ communities: Community[] }>('/communities')
  return result.communities
}

export async function createCommunity(input: {
  name: string
  description: string
  logoUrl?: string | null
  coverUrl?: string | null
  privacy?: 'public' | 'private'
  postsRequireApproval?: boolean
}) {
  const result = await request<{ community: Community }>('/communities', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return result.community
}

export async function deleteCommunity(id: string) {
  return request<void>(`/communities/${id}`, { method: 'DELETE' })
}

export async function updateCommunity(id: string, input: {
  name?: string
  description?: string
  logoUrl?: string | null
  coverUrl?: string | null
  privacy?: 'public' | 'private'
  postsRequireApproval?: boolean
}) {
  return request<{ community: Community }>(`/communities/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export async function listPendingCommunityPosts(id: string) {
  const result = await request<{ posts: { id: string; content: string; created_at: string; username: string; full_name: string }[] }>(`/communities/${id}/moderation`)
  return result.posts
}

export async function listCommunityMembers(id: string) {
  const result = await request<{ members: CommunityMember[] }>(`/communities/${id}/members`)
  return result.members
}

export async function updateCommunityMemberRole(communityId: string, memberId: string, role: 'admin' | 'moderator' | 'member') {
  return request<{ member: Pick<CommunityMember, 'user_id' | 'role'> }>(`/communities/${communityId}/members/${memberId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  })
}

export async function moderatePost(id: string, status: 'approved' | 'rejected') {
  return request(`/posts/${id}/moderation`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export async function listCommunityPosts(id: string) {
  const result = await request<{ posts: Post[] }>(`/communities/${id}/posts`)
  return result.posts
}

export async function joinCommunity(id: string) {
  return request(`/communities/${id}/join`, { method: 'POST' })
}

export async function leaveCommunity(id: string) {
  return request<void>(`/communities/${id}/join`, { method: 'DELETE' })
}

export async function listPosts() {
  const result = await request<{ posts: Post[] }>('/posts')
  return result.posts
}

export async function createPost(content: string, communityId?: string) {
  const result = await request<{ post: Post }>('/posts', {
    method: 'POST',
    body: JSON.stringify({ content, ...(communityId ? { communityId } : {}) }),
  })
  return result.post
}

export async function setPostLiked(id: string, liked: boolean) {
  return request<void>(`/posts/${id}/reaction`, { method: liked ? 'POST' : 'DELETE' })
}

export async function listSuggestedPeople() {
  const result = await request<{ people: Person[] }>('/people/suggested')
  return result.people
}

export async function setFollowed(personId: string, following: boolean) {
  return request<void>(`/people/${personId}/follow`, { method: following ? 'POST' : 'DELETE' })
}

export async function getDashboard() {
  const result = await request<{
    dashboard: {
    xp: number
    level: number
    streak: number
    daily_goal_minutes: number
    enrolled_courses: number
    completed_courses: number
    minutes_this_week: number
    minutes_today: number
    } | null
    weeklyActivity: { label: string; minutes: number }[]
    badges: { id: string; name: string; description: string; icon_url: string | null; earned_at: string }[]
  }>('/me/dashboard')
  return result
}
