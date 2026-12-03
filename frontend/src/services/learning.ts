export type Course = {
  id: string
  title: string
  slug: string
  description: string
  cover_url: string | null
  category: string
  level: string
  estimated_minutes: number
  is_free: boolean
  price_cents: number
  creator_username: string
  creator_name: string
  creator_avatar: string | null
  lesson_count: number
  enrollment_count: number
  created_at: string
}

export type Enrollment = {
  id: string
  title: string
  slug: string
  cover_url: string | null
  category: string
  level: string
  estimated_minutes: number
  creator_name: string
  lesson_count: number
  progress_percent: number
  last_lesson_id: string | null
  completed_at: string | null
  enrolled_at: string
}

export type LearningRoadmap = {
  id: string
  slug: string
  title: string
  description: string
  roadmap_type: 'role_based' | 'skill_based'
  courses: (Pick<Course, 'id' | 'title' | 'slug' | 'description' | 'category' | 'level' | 'estimated_minutes' | 'lesson_count'> & {
    track_title: string
  })[]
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
  return response.json() as Promise<T>
}

export async function listCourses(filters?: { category?: string; level?: string }) {
  const params = new URLSearchParams()
  if (filters?.category) params.set('category', filters.category)
  if (filters?.level) params.set('level', filters.level)
  const query = params.size ? `?${params.toString()}` : ''
  const result = await request<{ courses: Course[] }>(`/courses${query}`)
  return result.courses
}

export async function enrollCourse(courseId: string) {
  const result = await request<{ enrollment: { course_id: string } }>(`/courses/${courseId}/enroll`, { method: 'POST' })
  return result.enrollment
}

export async function listMyEnrollments() {
  const result = await request<{ enrollments: Enrollment[] }>('/me/enrollments')
  return result.enrollments
}

export async function listRoadmaps() {
  const result = await request<{ roadmaps: LearningRoadmap[] }>('/roadmaps')
  return result.roadmaps
}
