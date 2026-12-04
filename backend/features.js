import express, { Router } from 'express'
import bcrypt from 'bcryptjs'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { pool } from './db.js'

const uploadsDirectory = fileURLToPath(new URL('./uploads/', import.meta.url))
const privateMediaDirectory = fileURLToPath(new URL('./private-media/', import.meta.url))
const bookFilesDirectory = join(privateMediaDirectory, 'books')
const videoFilesDirectory = join(privateMediaDirectory, 'videos')
const messageFilesDirectory = join(privateMediaDirectory, 'messages')
const kycFilesDirectory = join(privateMediaDirectory, 'kyc')
const kycDocumentTypes = new Map([
  ['image/jpeg', { extension: 'jpg', matches: (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff }],
  ['image/png', {
    extension: 'png',
    matches: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  }],
  ['application/pdf', { extension: 'pdf', matches: (bytes) => bytes.subarray(0, 5).toString() === '%PDF-' }],
])
const imageTypes = new Map([
  ['image/jpeg', { extension: 'jpg', matches: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff }],
  ['image/png', { extension: 'png', matches: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
  ['image/gif', { extension: 'gif', matches: (bytes) => ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString()) }],
  ['image/webp', { extension: 'webp', matches: (bytes) => bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' }],
])
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const messageAttachmentTypes = new Map([
  ...imageTypes,
  ['video/mp4', { extension: 'mp4', matches: (bytes) => bytes.length >= 12 && bytes.subarray(4, 8).toString() === 'ftyp' }],
  ['video/webm', { extension: 'webm', matches: (bytes) => bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) }],
  ['application/pdf', { extension: 'pdf', matches: (bytes) => bytes.subarray(0, 5).toString() === '%PDF-' }],
  [docxType, { extension: 'docx', matches: (bytes) => bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) }],
])
const uuidSchema = z.string().uuid()
const currencyCode = process.env.MONIME_CURRENCY ?? 'SLE'
const marketplaceTestMode = process.env.NODE_ENV !== 'production'
const isAllowedMediaUrl = (value) => {
  if (/^\/uploads\/[\w-]+\.(?:jpg|jpeg|png|gif|webp)$/i.test(value)) return true
  if (/^\/api\/videos\/[0-9a-f-]{36}$/i.test(value)) return true
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}
const mediaUrlSchema = z.string().max(2048).refine(isAllowedMediaUrl).nullable().optional()
const courseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(10000).default(''),
  category: z.string().trim().min(2).max(80),
  level: z.enum(['beginner', 'intermediate', 'advanced']).default('beginner'),
  isFree: z.boolean().default(true),
  priceCents: z.number().int().min(0).max(100000000).default(0),
  coverUrl: z.string().max(2048).refine(isAllowedMediaUrl),
  modules: z.array(z.object({
    title: z.string().trim().min(2).max(160),
    lessons: z.array(z.object({
      title: z.string().trim().min(2).max(160),
      contentType: z.enum(['video', 'article', 'quiz', 'assignment', 'project']).default('article'),
      videoUrl: z.string().max(2048).refine(isAllowedMediaUrl).nullable().optional(),
      notes: z.string().max(30000).default(''),
      durationMinutes: z.number().int().min(0).max(600).default(0),
    })).max(100).default([]),
  })).max(50).default([]),
}).strict().refine((value) => value.isFree ? value.priceCents === 0 : value.priceCents > 0, {
  message: 'Paid courses need a price above zero; free courses must have a zero price',
})
const bookSchema = z.object({
  title: z.string().trim().min(3).max(180),
  authorName: z.string().trim().min(2).max(120),
  description: z.string().trim().max(10000).default(''),
  category: z.string().trim().min(2).max(80),
  format: z.enum(['digital', 'print']),
  coverUrl: z.string().max(2048).refine(isAllowedMediaUrl),
  digitalFileId: z.string().uuid().nullable().optional(),
  priceCents: z.number().int().min(1).max(100000000),
}).strict().refine((book) => book.format === 'digital' ? Boolean(book.digitalFileId) : !book.digitalFileId, {
  message: 'Digital books require an uploaded file, and printed books do not use a download file',
})

const projectSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(10000).default(''),
  coverUrl: mediaUrlSchema,
  repositoryUrl: z.string().url().max(2048).nullable().optional(),
  liveUrl: z.string().url().max(2048).nullable().optional(),
}).strict()
const slugify = (value) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100)

const errorResponse = (response, error, message) => {
  console.error(message, error)
  return response.status(500).json({ error: message })
}

function monimeConfig() {
  const {
    MONIME_ACCESS_TOKEN, MONIME_API_TOKEN, MONIME_SPACE_ID, MONIME_WEBHOOK_SECRET,
    MONIME_WALLET_PROVIDER_ID, MONIME_ORANGE_MONEY_PROVIDER_ID, MONIME_AFRIMONEY_PROVIDER_ID,
    API_PUBLIC_ORIGIN,
  } = process.env
  const apiToken = MONIME_ACCESS_TOKEN ?? MONIME_API_TOKEN
  if (!apiToken || !MONIME_SPACE_ID) return null
  return {
    apiToken,
    spaceId: MONIME_SPACE_ID,
    webhookSecret: MONIME_WEBHOOK_SECRET,
    walletProviderId: MONIME_WALLET_PROVIDER_ID,
    orangeMoneyProviderId: MONIME_ORANGE_MONEY_PROVIDER_ID,
    afrimoneyProviderId: MONIME_AFRIMONEY_PROVIDER_ID,
    apiOrigin: (process.env.MONIME_API_ORIGIN ?? 'https://api.monime.io').replace(/\/+$/, ''),
    publicApiOrigin: API_PUBLIC_ORIGIN?.replace(/\/+$/, ''),
    appOrigin: (process.env.APP_ORIGIN ?? 'http://localhost:5173').replace(/\/+$/, ''),
  }
}

async function monimeRequest(path, { method = 'GET', body, idempotencyKey } = {}) {
  const config = monimeConfig()
  if (!config) throw new Error('Monime is not configured. Set MONIME_ACCESS_TOKEN and MONIME_SPACE_ID on the server.')
  const response = await fetch(`${config.apiOrigin}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.apiToken}`,
      'Monime-Space-Id': config.spaceId,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) {
    throw new Error(`Monime request failed (${response.status}): ${result?.messages?.[0]?.message ?? 'payment provider error'}`)
  }
  return result?.result ?? result
}

function verifyMonimeWebhook(request) {
  const config = monimeConfig()
  if (!config?.webhookSecret || config.webhookSecret.length < 32 || config.webhookSecret.length > 100) return false
  const header = request.get('monime-signature')
  if (!header || !Buffer.isBuffer(request.rawBody)) return false
  const fields = Object.fromEntries(header.split(',').map((part) => {
    const separator = part.indexOf('=')
    return separator > 0 ? [part.slice(0, separator).trim(), part.slice(separator + 1).trim()] : ['', '']
  }).filter(([key, value]) => key && value))
  if (!/^\d+$/.test(fields.t ?? '') || !fields.v1) return false
  const timestamp = Number(fields.t)
  const now = Math.floor(Date.now() / 1000)
  if (now - timestamp > 300 || timestamp - now > 60) return false
  const expected = createHmac('sha256', config.webhookSecret)
    .update(Buffer.concat([Buffer.from(`${fields.t}_`), request.rawBody]))
    .digest()
  const received = Buffer.from(fields.v1, 'base64')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

function streamPrivateFile(response, file, directory, { attachment = false } = {}) {
  const originalName = String(file.original_name ?? 'download')
    .replace(/[\u0000-\u001f\u007f/\\"]/g, '_')
    .slice(0, 180) || 'download'
  const fallbackName = originalName.replace(/[^\x20-\x7e]/g, '_')
  const encodedName = encodeURIComponent(originalName)
    .replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
  const range = response.req.headers.range
  let start = 0
  let end = Number(file.file_size) - 1
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (!match || (!match[1] && !match[2])) return response.status(416).set('Content-Range', `bytes */${file.file_size}`).end()
    if (!match[1]) {
      const suffixLength = Number(match[2])
      if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return response.status(416).set('Content-Range', `bytes */${file.file_size}`).end()
      start = Math.max(0, end - suffixLength + 1)
    } else {
      start = Number(match[1])
      if (match[2]) end = Math.min(end, Number(match[2]))
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= Number(file.file_size)) {
      return response.status(416).set('Content-Range', `bytes */${file.file_size}`).end()
    }
    response.status(206).set('Content-Range', `bytes ${start}-${end}/${file.file_size}`)
  } else {
    response.status(200)
  }
  response.set({
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
    'Content-Type': file.content_type,
    'Content-Disposition': `${attachment ? 'attachment' : 'inline'}; filename="${fallbackName}"; filename*=UTF-8''${encodedName}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  })
  const stream = createReadStream(join(directory, file.storage_key), { start, end })
  stream.on('error', (error) => {
    console.error('Could not stream purchased media', error)
    if (!response.headersSent) response.status(500).end()
    else response.destroy(error)
  })
  stream.pipe(response)
}

function safeOriginalFileName(header, fallback) {
  let name = String(header ?? fallback)
  try {
    name = decodeURIComponent(name)
  } catch {
    name = fallback
  }
  return name.replace(/[\u0000-\u001f\u007f/\\"]/g, '_').slice(0, 180) || fallback
}

export function createFeatureRouter({ requireUser, getOptionalUserId, io }) {
  const router = Router()
  const requireAdmin = async (request, response, next) => {
    try {
      const { rows } = await pool.query(
        "SELECT 1 FROM profiles WHERE user_id = $1 AND role = 'admin'",
        [request.userId],
      )
      if (!rows[0]) return response.status(403).json({ error: 'Administrator access required' })
      return next()
    } catch (error) {
      return errorResponse(response, error, 'Could not verify administrator access')
    }
  }
  const hideAdminConversation = async (request, response, next) => {
    const conversationId = uuidSchema.safeParse(request.params.id)
    if (!conversationId.success) return next()
    try {
      const { rows } = await pool.query(
        `SELECT 1
         FROM conversation_members member
         JOIN profiles profile ON profile.user_id = member.user_id
         WHERE member.conversation_id = $1 AND profile.role = 'admin'
         LIMIT 1`,
        [conversationId.data],
      )
      if (rows[0]) return response.status(404).json({ error: 'Conversation not found' })
      return next()
    } catch (error) {
      return errorResponse(response, error, 'Could not verify conversation access')
    }
  }
  const requireKycApproval = async (request, response, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT profile.role, document.status AS kyc_status
         FROM profiles profile
         LEFT JOIN user_kyc_documents document ON document.user_id = profile.user_id
         WHERE profile.user_id = $1`,
        [request.userId],
      )
      if (rows[0]?.role === 'admin' || rows[0]?.kyc_status === 'approved') return next()
      return response.status(403).json({ error: 'Submit your identity document in Profile and wait for admin verification before buying or publishing.' })
    } catch (error) {
      return errorResponse(response, error, 'Could not verify identity status')
    }
  }

  router.get('/me/kyc', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT document_type, status, rejection_reason, created_at, reviewed_at
         FROM user_kyc_documents WHERE user_id = $1`,
        [request.userId],
      )
      return response.json({ verification: rows[0] ?? { status: 'not_submitted' } })
    } catch (error) {
      return errorResponse(response, error, 'Could not load identity verification status')
    }
  })

  router.post('/me/kyc/document', requireUser,
    express.raw({ type: [...kycDocumentTypes.keys()], limit: '10mb' }),
    async (request, response) => {
      if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
        return response.status(400).json({ error: 'Choose a JPG, PNG, or PDF identity document' })
      }
      const documentType = z.enum(['passport', 'drivers_license', 'national_id']).safeParse(request.get('x-document-type'))
      if (!documentType.success) return response.status(400).json({ error: 'Choose passport, driver license, or national ID' })
      const contentType = request.get('content-type')?.split(';')[0] ?? ''
      const fileType = kycDocumentTypes.get(contentType)
      if (!fileType?.matches(request.body)) return response.status(415).json({ error: 'Document contents do not match a supported JPG, PNG, or PDF file' })
      if (request.body.length > 10 * 1024 * 1024) return response.status(413).json({ error: 'Identity document must be 10 MB or smaller' })

      const client = await pool.connect()
      let writtenPath = ''
      let previousStorageKey = ''
      try {
        await client.query('BEGIN')
        const { rows: currentRows } = await client.query(
          'SELECT status, storage_key FROM user_kyc_documents WHERE user_id = $1 FOR UPDATE',
          [request.userId],
        )
        const current = currentRows[0]
        if (current?.status === 'approved') {
          await client.query('ROLLBACK')
          return response.status(409).json({ error: 'Your identity is already verified. Contact support if it needs to be changed.' })
        }
        if (current?.status === 'pending') {
          await client.query('ROLLBACK')
          return response.status(409).json({ error: 'Your identity document is already awaiting review.' })
        }
        await mkdir(kycFilesDirectory, { recursive: true })
        const id = randomUUID()
        const storageKey = `${id}.${fileType.extension}`
        writtenPath = join(kycFilesDirectory, storageKey)
        previousStorageKey = current?.storage_key ?? ''
        await writeFile(writtenPath, request.body, { flag: 'wx' })
        await client.query(
          `INSERT INTO user_kyc_documents (
             user_id, document_type, storage_key, original_name, content_type, file_size,
             status, rejection_reason, reviewed_by, reviewed_at, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, 'pending', NULL, NULL, NULL, now())
           ON CONFLICT (user_id) DO UPDATE SET
             document_type = EXCLUDED.document_type,
             storage_key = EXCLUDED.storage_key,
             original_name = EXCLUDED.original_name,
             content_type = EXCLUDED.content_type,
             file_size = EXCLUDED.file_size,
             status = 'pending',
             rejection_reason = NULL,
             reviewed_by = NULL,
             reviewed_at = NULL,
             updated_at = now()`,
          [request.userId, documentType.data, storageKey, `identity-document.${fileType.extension}`, contentType, request.body.length],
        )
        await client.query('COMMIT')
        if (previousStorageKey) {
          try {
            await unlink(join(kycFilesDirectory, previousStorageKey))
          } catch (error) {
            console.error('Could not remove replaced identity document', error)
          }
        }
        return response.status(201).json({ verification: { status: 'pending', document_type: documentType.data } })
      } catch (error) {
        await client.query('ROLLBACK')
        if (writtenPath) {
          try {
            await unlink(writtenPath)
          } catch (cleanupError) {
            console.error('Could not remove failed identity document upload', cleanupError)
          }
        }
        return errorResponse(response, error, 'Could not save identity document')
      } finally {
        client.release()
      }
    })

  router.get('/admin/users', requireUser, requireAdmin, async (request, response) => {
    const parsed = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }).safeParse(request.query)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid user page' })
    try {
      const [usersResult, countResult] = await Promise.all([
        pool.query(
          `SELECT user_row.id, user_row.email, user_row.created_at,
                  profile.username, profile.full_name, profile.role,
                  COALESCE(document.status, 'not_submitted') AS kyc_status
           FROM users user_row
           JOIN profiles profile ON profile.user_id = user_row.id
           LEFT JOIN user_kyc_documents document ON document.user_id = user_row.id
           ORDER BY user_row.created_at DESC
           LIMIT $1 OFFSET $2`,
          [parsed.data.limit, parsed.data.offset],
        ),
        pool.query('SELECT count(*)::int AS total FROM users'),
      ])
      return response.json({ users: usersResult.rows, total: countResult.rows[0].total })
    } catch (error) {
      return errorResponse(response, error, 'Could not load users')
    }
  })

  router.get('/admin/kyc', requireUser, requireAdmin, async (_request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT document.user_id, document.document_type, document.content_type,
                document.file_size, document.status, document.rejection_reason,
                document.created_at, profile.full_name, profile.username, user_row.email
         FROM user_kyc_documents document
         JOIN profiles profile ON profile.user_id = document.user_id
         JOIN users user_row ON user_row.id = document.user_id
         WHERE document.status = 'pending'
         ORDER BY document.created_at ASC`,
      )
      return response.json({ submissions: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load identity reviews')
    }
  })

  router.get('/admin/kyc/:userId/document', requireUser, requireAdmin, async (request, response) => {
    const userId = uuidSchema.safeParse(request.params.userId)
    if (!userId.success) return response.status(400).json({ error: 'Invalid user ID' })
    try {
      const { rows } = await pool.query(
        `SELECT storage_key, original_name, content_type, file_size
         FROM user_kyc_documents WHERE user_id = $1`,
        [userId.data],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Identity document not found' })
      response.set('Referrer-Policy', 'no-referrer')
      return streamPrivateFile(response, rows[0], kycFilesDirectory, { attachment: true })
    } catch (error) {
      return errorResponse(response, error, 'Could not load identity document')
    }
  })

  router.patch('/admin/kyc/:userId', requireUser, requireAdmin, async (request, response) => {
    const userId = uuidSchema.safeParse(request.params.userId)
    const parsed = z.object({
      status: z.enum(['approved', 'rejected']),
      rejectionReason: z.string().trim().max(1000).optional(),
    }).strict().safeParse(request.body)
    if (!userId.success || !parsed.success || (parsed.data.status === 'rejected' && !parsed.data.rejectionReason)) {
      return response.status(400).json({ error: 'Choose approve or provide a reason for rejection' })
    }
    try {
      const { rows } = await pool.query(
        `UPDATE user_kyc_documents
         SET status = $2, rejection_reason = $3, reviewed_by = $4, reviewed_at = now(), updated_at = now()
         WHERE user_id = $1 AND status = 'pending'
         RETURNING user_id, status`,
        [userId.data, parsed.data.status, parsed.data.status === 'rejected' ? parsed.data.rejectionReason : null, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Pending identity review not found' })
      return response.json({ verification: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not review identity document')
    }
  })

  router.get('/admin/reviews/courses', requireUser, requireAdmin, async (_request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT course.id, course.title, course.description, course.category, course.level,
                course.is_free, course.price_cents, course.created_at, course.review_feedback,
                profile.full_name AS creator_name, profile.username AS creator_username,
                count(lesson.id)::int AS lesson_count
         FROM courses course
         JOIN profiles profile ON profile.user_id = course.creator_id
         LEFT JOIN course_modules module ON module.course_id = course.id
         LEFT JOIN lessons lesson ON lesson.module_id = module.id
         WHERE course.status = 'pending_review'
         GROUP BY course.id, profile.full_name, profile.username
         ORDER BY course.created_at ASC`,
      )
      return response.json({ courses: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load course reviews')
    }
  })

  router.get('/admin/reviews/courses/:id', requireUser, requireAdmin, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid course ID' })
    try {
      const { rows: courseRows } = await pool.query(
        `SELECT id, title, description, category, level, is_free, price_cents
         FROM courses WHERE id = $1 AND status = 'pending_review'`,
        [id.data],
      )
      if (!courseRows[0]) return response.status(404).json({ error: 'Course review not found' })
      const { rows: modules } = await pool.query(
        `SELECT module.id, module.title, module.sort_order,
                COALESCE(json_agg(json_build_object(
                  'id', lesson.id, 'title', lesson.title, 'content_type', lesson.content_type,
                  'notes', lesson.notes, 'video_url', lesson.video_url, 'sort_order', lesson.sort_order
                ) ORDER BY lesson.sort_order) FILTER (WHERE lesson.id IS NOT NULL), '[]'::json) AS lessons
         FROM course_modules module
         LEFT JOIN lessons lesson ON lesson.module_id = module.id
         WHERE module.course_id = $1
         GROUP BY module.id
         ORDER BY module.sort_order`,
        [id.data],
      )
      return response.json({ course: { ...courseRows[0], modules } })
    } catch (error) {
      return errorResponse(response, error, 'Could not load course review details')
    }
  })

  router.get('/admin/reviews/books', requireUser, requireAdmin, async (_request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT book.id, book.title, book.author_name, book.description, book.category,
                book.format, book.cover_url, book.price_cents, book.currency_code,
                book.created_at, book.review_feedback, file.original_name AS digital_file_name,
                profile.full_name AS seller_name, profile.username AS seller_username
         FROM marketplace_books book
         JOIN profiles profile ON profile.user_id = book.seller_id
         LEFT JOIN digital_book_files file ON file.id = book.digital_file_id
         WHERE book.status = 'pending_review'
         ORDER BY book.created_at ASC`,
      )
      return response.json({ books: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load book reviews')
    }
  })

  router.get('/admin/reviews/books/:id/file', requireUser, requireAdmin, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid book ID' })
    try {
      const { rows } = await pool.query(
        `SELECT file.storage_key, file.original_name, file.content_type, file.file_size
         FROM marketplace_books book JOIN digital_book_files file ON file.id = book.digital_file_id
         WHERE book.id = $1 AND book.status = 'pending_review'`,
        [id.data],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Book file not found' })
      return streamPrivateFile(response, rows[0], bookFilesDirectory, { attachment: true })
    } catch (error) {
      return errorResponse(response, error, 'Could not load book review file')
    }
  })

  router.patch('/admin/reviews/:kind/:id', requireUser, requireAdmin, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({
      status: z.enum(['approved', 'rejected']),
      feedback: z.string().trim().max(1000).optional(),
    }).strict().safeParse(request.body)
    if (!id.success || !parsed.success || (parsed.data.status === 'rejected' && !parsed.data.feedback)) {
      return response.status(400).json({ error: 'Choose approve or provide feedback for rejection' })
    }
    if (request.params.kind !== 'courses' && request.params.kind !== 'books') {
      return response.status(400).json({ error: 'Invalid review type' })
    }
    const table = request.params.kind === 'courses' ? 'courses' : 'marketplace_books'
    const publishedStatus = parsed.data.status === 'approved' ? 'published' : 'rejected'
    try {
      const { rows } = await pool.query(
        `UPDATE ${table}
         SET status = $2, review_feedback = $3, updated_at = now()
         WHERE id = $1 AND status = 'pending_review'
         RETURNING id, status`,
        [id.data, publishedStatus, parsed.data.status === 'rejected' ? parsed.data.feedback : null],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Pending content review not found' })
      return response.json({ item: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not review marketplace content')
    }
  })

  router.post('/uploads/videos', requireUser, express.raw({ type: ['video/mp4', 'video/webm'], limit: '100mb' }), async (request, response) => {
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) return response.status(400).json({ error: 'Choose an MP4 or WebM video file' })
    const contentType = request.get('content-type')?.split(';')[0] ?? ''
    const isMp4 = contentType === 'video/mp4' && request.body.length >= 12 && request.body.subarray(4, 8).toString() === 'ftyp'
    const isWebm = contentType === 'video/webm' && request.body.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    if (!isMp4 && !isWebm) return response.status(415).json({ error: 'Video contents do not match MP4 or WebM' })
    try {
      await mkdir(videoFilesDirectory, { recursive: true })
      const id = randomUUID()
      const extension = isMp4 ? 'mp4' : 'webm'
      const storageKey = `${id}.${extension}`
      const originalName = safeOriginalFileName(request.get('x-file-name'), `course-video.${extension}`)
      await writeFile(join(videoFilesDirectory, storageKey), request.body, { flag: 'wx' })
      try {
        await pool.query(
          `INSERT INTO course_video_files (id, owner_id, storage_key, original_name, content_type, file_size)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, request.userId, storageKey, originalName, contentType, request.body.length],
        )
      } catch (error) {
        await unlink(join(videoFilesDirectory, storageKey))
        throw error
      }
      return response.status(201).json({ id, url: `/api/videos/${id}` })
    } catch (error) {
      return errorResponse(response, error, 'Could not save uploaded video')
    }
  })

  router.get('/videos/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid video ID' })
    try {
      const { rows } = await pool.query(
        `SELECT video.storage_key, video.original_name, video.content_type, video.file_size
         FROM course_video_files video
         WHERE video.id = $1 AND (
           video.owner_id = $2 OR EXISTS (
             SELECT 1 FROM profiles admin_profile
             WHERE admin_profile.user_id = $2 AND admin_profile.role = 'admin'
           ) OR EXISTS (
             SELECT 1 FROM lessons lesson
             JOIN course_modules module ON module.id = lesson.module_id
             JOIN courses course ON course.id = module.course_id
             LEFT JOIN course_enrollments enrollment
               ON enrollment.course_id = course.id AND enrollment.user_id = $2
             WHERE lesson.video_url = '/api/videos/' || video.id::text
               AND (enrollment.user_id IS NOT NULL OR (course.status = 'published' AND course.is_free = true))
           )
         )`,
        [id.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Video not found or course access required' })
      return streamPrivateFile(response, rows[0], videoFilesDirectory)
    } catch (error) {
      return errorResponse(response, error, 'Could not load course video')
    }
  })

  router.post('/uploads/images', requireUser, express.raw({ type: [...imageTypes.keys()], limit: '5mb' }), async (request, response) => {
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) return response.status(400).json({ error: 'Choose a JPEG, PNG, GIF, or WebP image' })
    const imageType = imageTypes.get(request.get('content-type')?.split(';')[0] ?? '')
    if (!imageType?.matches(request.body)) return response.status(415).json({ error: 'Image contents do not match a supported image format' })
    try {
      await mkdir(uploadsDirectory, { recursive: true })
      const filename = `${randomUUID()}.${imageType.extension}`
      await writeFile(join(uploadsDirectory, filename), request.body, { flag: 'wx' })
      return response.status(201).json({ url: `/uploads/${filename}` })
    } catch (error) {
      return errorResponse(response, error, 'Could not save uploaded image')
    }
  })

  router.post('/conversations/:id/attachments', requireUser, hideAdminConversation, express.raw({ type: [...messageAttachmentTypes.keys()], limit: '100mb' }), async (request, response) => {
    const conversationId = uuidSchema.safeParse(request.params.id)
    if (!conversationId.success) return response.status(400).json({ error: 'Invalid conversation ID' })
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
      return response.status(400).json({ error: 'Choose an image, video, PDF, or DOCX file' })
    }

    const contentType = request.get('content-type')?.split(';')[0] ?? ''
    const fileType = messageAttachmentTypes.get(contentType)
    if (!fileType?.matches(request.body)) return response.status(415).json({ error: 'File contents do not match a supported attachment type' })
    const maxFileSize = contentType.startsWith('video/') ? 100 * 1024 * 1024
      : contentType.startsWith('image/') ? 10 * 1024 * 1024
        : 25 * 1024 * 1024
    if (request.body.length > maxFileSize) {
      return response.status(413).json({ error: `Attachment must be ${contentType.startsWith('video/') ? '100' : contentType.startsWith('image/') ? '10' : '25'} MB or smaller` })
    }

    try {
      const { rows: members } = await pool.query(
        `SELECT 1 FROM conversation_members member
         JOIN direct_conversation_pairs pair ON pair.conversation_id = member.conversation_id
         WHERE member.conversation_id = $1 AND member.user_id = $2`,
        [conversationId.data, request.userId],
      )
      if (!members[0]) return response.status(404).json({ error: 'Conversation not found' })

      await mkdir(messageFilesDirectory, { recursive: true })
      const id = randomUUID()
      const storageKey = `${id}.${fileType.extension}`
      const originalName = safeOriginalFileName(request.get('x-file-name'), `attachment.${fileType.extension}`)
      const path = join(messageFilesDirectory, storageKey)
      await writeFile(path, request.body, { flag: 'wx' })
      try {
        await pool.query(
          `INSERT INTO message_attachments (id, conversation_id, sender_id, storage_key, original_name, content_type, file_size)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, conversationId.data, request.userId, storageKey, originalName, contentType, request.body.length],
        )
      } catch (error) {
        await unlink(path)
        throw error
      }
      return response.status(201).json({
        attachment: {
          id,
          name: originalName,
          contentType,
          size: request.body.length,
        },
      })
    } catch (error) {
      return errorResponse(response, error, 'Could not upload message attachment')
    }
  })

  router.get('/people/suggested', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT p.user_id AS id, p.username, p.full_name, p.avatar_url, p.headline
         FROM profiles p
         WHERE p.user_id <> $1
           AND p.role <> 'admin'
           AND NOT EXISTS (
             SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id
           )
         ORDER BY p.created_at DESC
         LIMIT 10`,
        [request.userId],
      )
      return response.json({ people: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load suggested people')
    }
  })

  router.get('/people/search', requireUser, async (request, response) => {
    const query = z.string().trim().min(2).max(80).safeParse(request.query.q)
    if (!query.success) return response.status(400).json({ error: 'Search needs at least two characters' })
    try {
      const { rows } = await pool.query(
        `SELECT user_id AS id, username, full_name, avatar_url, headline, bio
         FROM profiles
         WHERE user_id <> $1 AND role <> 'admin'
           AND (username ILIKE $2 OR full_name ILIKE $2)
         ORDER BY full_name LIMIT 20`,
        [request.userId, `%${query.data}%`],
      )
      return response.json({ people: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not search profiles')
    }
  })

  router.get('/people/:username', async (request, response) => {
    const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/).safeParse(request.params.username)
    if (!username.success) return response.status(400).json({ error: 'Invalid username' })
    try {
      const viewerId = getOptionalUserId(request)
      const { rows } = await pool.query(
        `SELECT profile.user_id AS id, profile.username, profile.full_name, profile.avatar_url,
                profile.headline, profile.bio, profile.role, profile.xp, profile.level,
                profile.streak, profile.created_at,
                (SELECT count(*)::int
                 FROM posts post
                 LEFT JOIN communities community ON community.id = post.community_id
                 WHERE post.author_id = profile.user_id
                   AND post.moderation_status = 'approved'
                   AND (post.community_id IS NULL OR community.privacy = 'public'
                     OR EXISTS (
                       SELECT 1 FROM community_members community_member
                       WHERE community_member.community_id = post.community_id AND community_member.user_id = $2::uuid
                     ))) AS post_count,
                EXISTS (
                  SELECT 1 FROM follows
                  WHERE follower_id = $2 AND following_id = profile.user_id
                ) AS is_following,
                (SELECT count(*)::int
                 FROM follows connection JOIN profiles public_follower ON public_follower.user_id = connection.follower_id
                 WHERE connection.following_id = profile.user_id AND public_follower.role <> 'admin') AS follower_count,
                (SELECT count(*)::int
                FROM follows connection JOIN profiles public_following ON public_following.user_id = connection.following_id
                WHERE connection.follower_id = profile.user_id AND public_following.role <> 'admin') AS following_count,
                COALESCE((
                  SELECT json_agg(json_build_object('name', skill.name, 'proficiency', profile_skill.proficiency)
                                  ORDER BY skill.name)
                  FROM profile_skills profile_skill
                  JOIN skills skill ON skill.id = profile_skill.skill_id
                  WHERE profile_skill.profile_id = profile.user_id
                ), '[]'::json) AS skills
         FROM profiles profile
         WHERE profile.username = $1 AND profile.role <> 'admin'`,
        [username.data, viewerId],
      )
      const profile = rows[0]
      if (!profile) return response.status(404).json({ error: 'Profile not found' })
      const { rows: projects } = await pool.query(
        `SELECT id, title, description, cover_url, repository_url, live_url, created_at
         FROM projects
         WHERE owner_id = $1
         ORDER BY created_at DESC LIMIT 50`,
        [profile.id],
      )
      const { rows: posts } = await pool.query(
        `SELECT post.id, post.content, post.media_urls, post.created_at,
                author.username AS author_username, author.full_name AS author_name,
                author.avatar_url AS author_avatar,
                count(DISTINCT reaction.user_id)::int AS reaction_count,
                COALESCE(bool_or(reaction.user_id = $2::uuid), false) AS is_liked
         FROM posts post
         JOIN profiles author ON author.user_id = post.author_id
         LEFT JOIN communities community ON community.id = post.community_id
         LEFT JOIN post_reactions reaction ON reaction.post_id = post.id
           AND NOT EXISTS (
             SELECT 1 FROM profiles reacting
             WHERE reacting.user_id = reaction.user_id AND reacting.role = 'admin'
           )
         WHERE post.author_id = $1
           AND post.moderation_status = 'approved'
           AND (post.community_id IS NULL OR community.privacy = 'public'
             OR EXISTS (
               SELECT 1 FROM community_members community_member
               WHERE community_member.community_id = post.community_id AND community_member.user_id = $2::uuid
             ))
         GROUP BY post.id, author.username, author.full_name, author.avatar_url
         ORDER BY post.created_at DESC LIMIT 50`,
        [profile.id, viewerId],
      )
      return response.json({ profile: { ...profile, projects, posts } })
    } catch (error) {
      return errorResponse(response, error, 'Could not load public profile')
    }
  })

  const listProfileConnections = async (request, response, direction) => {
    const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/).safeParse(request.params.username)
    if (!username.success) return response.status(400).json({ error: 'Invalid username' })
    const pagination = z.object({
      limit: z.coerce.number().int().min(1).max(50).default(20),
      offset: z.coerce.number().int().min(0).max(1000000).default(0),
    }).safeParse(request.query)
    if (!pagination.success) return response.status(400).json({ error: 'Invalid pagination values' })

    const targetColumn = direction === 'followers' ? 'following_id' : 'follower_id'
    const personColumn = direction === 'followers' ? 'follower_id' : 'following_id'
    try {
      const { rows: profiles } = await pool.query(
        "SELECT user_id FROM profiles WHERE username = $1 AND role <> 'admin'",
        [username.data],
      )
      if (!profiles[0]) return response.status(404).json({ error: 'Profile not found' })
      const profileId = profiles[0].user_id
      const [{ rows: people }, { rows: counts }] = await Promise.all([
        pool.query(
          `SELECT person.user_id AS id, person.username, person.full_name, person.avatar_url
           FROM follows connection
           JOIN profiles person ON person.user_id = connection.${personColumn}
           WHERE connection.${targetColumn} = $1 AND person.role <> 'admin'
           ORDER BY person.full_name, person.username
           LIMIT $2 OFFSET $3`,
          [profileId, pagination.data.limit, pagination.data.offset],
        ),
        pool.query(
          `SELECT count(*)::int AS total FROM follows connection
           JOIN profiles person ON person.user_id = connection.${personColumn}
           WHERE connection.${targetColumn} = $1 AND person.role <> 'admin'`,
          [profileId],
        ),
      ])
      return response.json({ people, total: counts[0].total })
    } catch (error) {
      return errorResponse(response, error, `Could not load profile ${direction}`)
    }
  }

  router.get('/people/:username/followers', (request, response) => listProfileConnections(request, response, 'followers'))
  router.get('/people/:username/following', (request, response) => listProfileConnections(request, response, 'following'))

  router.get('/roadmaps', async (_request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT roadmap.id, roadmap.slug, roadmap.title, roadmap.description, roadmap.roadmap_type,
                COALESCE(json_agg(json_build_object(
                  'id', course.id, 'title', course.title, 'slug', course.slug,
                  'description', course.description, 'category', course.category,
                  'level', course.level, 'estimated_minutes', course.estimated_minutes,
                  'track_title', roadmap_course.track_title,
                  'lesson_count', (SELECT count(*)::int
                    FROM course_modules module JOIN lessons lesson ON lesson.module_id = module.id
                    WHERE module.course_id = course.id)
                ) ORDER BY roadmap_course.sort_order) FILTER (WHERE course.id IS NOT NULL), '[]'::json) AS courses
         FROM course_roadmaps roadmap
         LEFT JOIN course_roadmap_courses roadmap_course ON roadmap_course.roadmap_id = roadmap.id
         LEFT JOIN courses course ON course.id = roadmap_course.course_id AND course.status = 'published'
           AND EXISTS (
             SELECT 1 FROM profiles visible_creator
             WHERE visible_creator.user_id = course.creator_id AND visible_creator.role <> 'admin'
           )
         GROUP BY roadmap.id
         ORDER BY roadmap.title`,
      )
      return response.json({ roadmaps: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load learning roadmaps')
    }
  })

  router.put('/me/profile', requireUser, async (request, response) => {
    const parsed = z.object({
      fullName: z.string().trim().min(2).max(100),
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),
      headline: z.string().trim().max(160).nullable(),
      bio: z.string().trim().max(2000).nullable(),
      avatarUrl: z.string().max(2048).refine(isAllowedMediaUrl).nullable(),
    }).strict().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid profile details', details: parsed.error.flatten().fieldErrors })
    try {
      const { fullName, username, headline, bio, avatarUrl } = parsed.data
      const { rows } = await pool.query(
        `UPDATE profiles SET full_name = $2, username = $3, headline = $4, bio = $5,
          avatar_url = $6, updated_at = now()
         WHERE user_id = $1
         RETURNING user_id AS id, username, full_name, avatar_url, bio, headline, role, xp, level, streak`,
        [request.userId, fullName, username, headline, bio, avatarUrl],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Profile not found' })
      return response.json({ user: rows[0] })
    } catch (error) {
      if (error.code === '23505') return response.status(409).json({ error: 'That username is already taken' })
      return errorResponse(response, error, 'Could not update profile')
    }
  })

  router.delete('/me/profile/avatar', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        'UPDATE profiles SET avatar_url = NULL, updated_at = now() WHERE user_id = $1 RETURNING user_id',
        [request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Profile not found' })
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not delete profile photo')
    }
  })

  router.put('/me/password', requireUser, async (request, response) => {
    const parsed = z.object({
      currentPassword: z.string().min(1).max(128),
      newPassword: z.string().min(10).max(128),
    }).strict().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Use a new password with at least 10 characters' })
    try {
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [request.userId])
      if (!rows[0] || !(await bcrypt.compare(parsed.data.currentPassword, rows[0].password_hash))) {
        return response.status(400).json({ error: 'Current password is incorrect' })
      }
      const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12)
      await pool.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [request.userId, passwordHash])
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not change password')
    }
  })

  router.get('/me/courses', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.title, c.slug, c.description, c.category, c.level, c.status, c.cover_url,
               c.review_feedback,
                c.estimated_minutes, c.is_free, c.price_cents, c.created_at,
                count(l.id)::int AS lesson_count
         FROM courses c
         LEFT JOIN course_modules m ON m.course_id = c.id
         LEFT JOIN lessons l ON l.module_id = m.id
         WHERE c.creator_id = $1
         GROUP BY c.id ORDER BY c.updated_at DESC`,
        [request.userId],
      )
      return response.json({ courses: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load your courses')
    }
  })

  router.get('/me/payout-profile', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        'SELECT wallet_phone, updated_at FROM seller_payout_profiles WHERE user_id = $1',
        [request.userId],
      )
      return response.json({ profile: rows[0] ?? null })
    } catch (error) {
      return errorResponse(response, error, 'Could not load seller payout details')
    }
  })

  router.put('/me/payout-profile', requireUser, async (request, response) => {
    const parsed = z.object({
      walletPhone: z.string().trim().min(7).max(30).transform((value) => {
        const compact = value.replace(/[()\s-]/g, '')
        return compact.startsWith('00') ? `+${compact.slice(2)}`
          : compact.startsWith('0') ? `+232${compact.slice(1)}`
            : compact.startsWith('+') ? compact : `+${compact}`
      }).pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/)),
    }).strict().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Enter a valid wallet number, such as +232761234567 or 0761234567' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO seller_payout_profiles (user_id, wallet_phone, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (user_id) DO UPDATE SET wallet_phone = EXCLUDED.wallet_phone, updated_at = now()
         RETURNING wallet_phone, updated_at`,
        [request.userId, parsed.data.walletPhone],
      )
      return response.json({ profile: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not save seller payout details')
    }
  })

  router.post('/books/files', requireUser, express.raw({ type: ['application/pdf', 'application/epub+zip'], limit: '25mb' }), async (request, response) => {
    if (!Buffer.isBuffer(request.body) || request.body.length < 4) return response.status(400).json({ error: 'Choose a PDF or EPUB book file' })
    const contentType = request.get('content-type')?.split(';')[0] ?? ''
    const isPdf = contentType === 'application/pdf' && request.body.subarray(0, 5).toString() === '%PDF-'
    const isEpub = contentType === 'application/epub+zip'
      && request.body[0] === 0x50 && request.body[1] === 0x4b
    if (!isPdf && !isEpub) return response.status(415).json({ error: 'Book file contents do not match PDF or EPUB' })
    try {
      await mkdir(bookFilesDirectory, { recursive: true })
      const id = randomUUID()
      const extension = isPdf ? 'pdf' : 'epub'
      const storageKey = `${id}.${extension}`
      const originalName = safeOriginalFileName(request.get('x-file-name'), `book.${extension}`)
      await writeFile(join(bookFilesDirectory, storageKey), request.body, { flag: 'wx' })
      try {
        await pool.query(
          `INSERT INTO digital_book_files (id, owner_id, storage_key, original_name, content_type, file_size)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, request.userId, storageKey, originalName, contentType, request.body.length],
        )
      } catch (error) {
        await unlink(join(bookFilesDirectory, storageKey))
        throw error
      }
      return response.status(201).json({ id, fileName: originalName })
    } catch (error) {
      return errorResponse(response, error, 'Could not save uploaded book file')
    }
  })

  router.get('/books', async (_request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT book.id, book.title, book.author_name, book.description, book.category,
                book.format, book.cover_url, book.price_cents, book.currency_code, book.created_at,
                seller.username AS seller_username, seller.full_name AS seller_name,
                seller.avatar_url AS seller_avatar
         FROM marketplace_books book
         JOIN profiles seller ON seller.user_id = book.seller_id
         WHERE book.status = 'published' AND seller.role <> 'admin'
         ORDER BY book.created_at DESC
         LIMIT 100`,
      )
      return response.json({ books: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load the developer bookshop')
    }
  })

  router.get('/me/books', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT book.id, book.title, book.author_name, book.description, book.category,
                book.format, book.cover_url, book.price_cents, book.currency_code, book.status,
                book.created_at, book.review_feedback, count(order_row.id)::int AS sales_count
         FROM marketplace_books book
         LEFT JOIN marketplace_orders order_row
           ON order_row.book_id = book.id AND order_row.status = 'paid'
         WHERE book.seller_id = $1
         GROUP BY book.id
         ORDER BY book.created_at DESC`,
        [request.userId],
      )
      return response.json({ books: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load your book listings')
    }
  })

  router.post('/books', requireUser, requireKycApproval, async (request, response) => {
    const parsed = bookSchema.safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid book details', details: parsed.error.flatten().fieldErrors })
    try {
      const book = parsed.data
      if (!marketplaceTestMode) {
        const { rows: payoutRows } = await pool.query('SELECT 1 FROM seller_payout_profiles WHERE user_id = $1', [request.userId])
        if (!payoutRows[0]) return response.status(400).json({ error: 'Add your Monime mobile wallet in the seller payout section before listing a book' })
      }
      if (book.digitalFileId) {
        const { rows: fileRows } = await pool.query(
          'SELECT 1 FROM digital_book_files WHERE id = $1 AND owner_id = $2',
          [book.digitalFileId, request.userId],
        )
        if (!fileRows[0]) return response.status(400).json({ error: 'Upload your own PDF or EPUB before listing it' })
      }
      const { rows } = await pool.query(
        `INSERT INTO marketplace_books (
           seller_id, title, author_name, description, category, format, cover_url,
           digital_file_id, price_cents, currency_code, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending_review')
         RETURNING id, title, status`,
        [request.userId, book.title, book.authorName, book.description, book.category,
          book.format, book.coverUrl, book.digitalFileId ?? null, book.priceCents, currencyCode],
      )
      return response.status(201).json({ book: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not list your book')
    }
  })

  router.get('/books/:id/download', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid book ID' })
    try {
      const { rows } = await pool.query(
        `SELECT file.storage_key, file.original_name, file.content_type, file.file_size
         FROM marketplace_books book
         JOIN digital_book_files file ON file.id = book.digital_file_id
         WHERE book.id = $1
           AND EXISTS (
             SELECT 1 FROM profiles seller
             WHERE seller.user_id = book.seller_id AND seller.role <> 'admin'
           )
           AND (
           book.seller_id = $2 OR EXISTS (
             SELECT 1 FROM marketplace_orders order_row
             WHERE order_row.book_id = book.id AND order_row.buyer_id = $2 AND order_row.status = 'paid'
           )
         )`,
        [id.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Book not found or purchase required' })
      return streamPrivateFile(response, rows[0], bookFilesDirectory, { attachment: true })
    } catch (error) {
      return errorResponse(response, error, 'Could not download purchased book')
    }
  })

  router.get('/me/marketplace/orders', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT order_row.id, order_row.buyer_id, order_row.seller_id,
                order_row.product_type, order_row.course_id, order_row.book_id,
                order_row.amount_cents, order_row.platform_fee_cents, order_row.seller_amount_cents,
                order_row.currency_code, order_row.status, order_row.payout_status,
                order_row.created_at, order_row.paid_at,
                CASE WHEN order_row.seller_id = $1 AND order_row.status = 'paid'
                     AND book.format = 'print'
                     THEN order_row.shipping_address ELSE NULL END AS shipping_address,
                COALESCE(course.title, book.title) AS product_title,
                book.format AS book_format,
                buyer_side.full_name AS buyer_name, seller_side.full_name AS seller_name
         FROM marketplace_orders order_row
         LEFT JOIN courses course ON course.id = order_row.course_id
         LEFT JOIN marketplace_books book ON book.id = order_row.book_id
         JOIN profiles buyer_side ON buyer_side.user_id = order_row.buyer_id
         JOIN profiles seller_side ON seller_side.user_id = order_row.seller_id
         WHERE (order_row.buyer_id = $1 OR order_row.seller_id = $1)
           AND seller_side.role <> 'admin'
           AND NOT EXISTS (
             SELECT 1 FROM marketplace_order_hidden_for hidden
             WHERE hidden.order_id = order_row.id AND hidden.user_id = $1
           )
         ORDER BY order_row.created_at DESC
         LIMIT 100`,
        [request.userId],
      )
      return response.json({ orders: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load marketplace orders')
    }
  })

  router.delete('/me/marketplace/orders/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid order ID' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO marketplace_order_hidden_for (order_id, user_id)
         SELECT id, $2 FROM marketplace_orders
         WHERE id = $1 AND product_type = 'book' AND (buyer_id = $2 OR seller_id = $2)
         ON CONFLICT (order_id, user_id) DO UPDATE SET hidden_at = now()
         RETURNING order_id`,
        [id.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Book order not found' })
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not hide book order')
    }
  })

  router.get('/marketplace/orders/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid order ID' })
    try {
      const { rows } = await pool.query(
        `SELECT order_row.id, order_row.product_type, order_row.course_id, order_row.book_id,
                order_row.amount_cents, order_row.currency_code, order_row.status,
                order_row.payout_status, order_row.created_at, order_row.paid_at,
                COALESCE(course.title, book.title) AS product_title,
                seller.full_name AS seller_name, payout.wallet_phone AS seller_phone,
                book.format AS book_format
         FROM marketplace_orders order_row
         LEFT JOIN courses course ON course.id = order_row.course_id
         LEFT JOIN marketplace_books book ON book.id = order_row.book_id
         JOIN profiles seller ON seller.user_id = order_row.seller_id
         LEFT JOIN seller_payout_profiles payout ON payout.user_id = order_row.seller_id
         WHERE order_row.id = $1 AND order_row.buyer_id = $2 AND seller.role <> 'admin'`,
        [id.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Order not found' })
      return response.json({ order: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not load marketplace order')
    }
  })

  router.post('/marketplace/orders/:id/test-complete', requireUser, async (request, response) => {
    if (!marketplaceTestMode) return response.status(404).json({ error: 'Local test checkout is not available' })
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid order ID' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const { rows } = await client.query(
        `SELECT id, product_type, course_id, status
         FROM marketplace_orders
         WHERE id = $1 AND buyer_id = $2
         FOR UPDATE`,
        [id.data, request.userId],
      )
      const order = rows[0]
      if (!order) {
        await client.query('ROLLBACK')
        return response.status(404).json({ error: 'Order not found' })
      }
      if (order.status === 'paid') {
        await client.query('COMMIT')
        return response.json({ completed: true, alreadyPaid: true })
      }
      if (order.status !== 'pending') {
        await client.query('ROLLBACK')
        return response.status(409).json({ error: 'This test checkout is no longer pending' })
      }
      await client.query(
        `UPDATE marketplace_orders
         SET status = 'paid', paid_at = now(), payout_status = 'not_started'
         WHERE id = $1`,
        [order.id],
      )
      if (order.product_type === 'course') {
        await client.query(
          `INSERT INTO course_enrollments (course_id, user_id)
           VALUES ($1, $2)
           ON CONFLICT (course_id, user_id) DO NOTHING`,
          [order.course_id, request.userId],
        )
      }
      await client.query('COMMIT')
      return response.json({ completed: true, testMode: true })
    } catch (error) {
      await client.query('ROLLBACK')
      return errorResponse(response, error, 'Could not complete local test checkout')
    } finally {
      client.release()
    }
  })

  router.post('/marketplace/checkout', requireUser, requireKycApproval, async (request, response) => {
    const parsed = z.object({
      productType: z.enum(['course', 'book']),
      productId: z.string().uuid(),
      shippingAddress: z.object({
        fullName: z.string().trim().min(2).max(100),
        phone: z.string().trim().min(7).max(30),
        address: z.string().trim().min(5).max(240),
        city: z.string().trim().min(2).max(100),
        region: z.string().trim().min(2).max(100),
      }).strict().nullable().optional(),
    }).strict().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid marketplace purchase details' })
    const config = marketplaceTestMode ? null : monimeConfig()
    if (!marketplaceTestMode && (!config?.webhookSecret || !config.walletProviderId || !config.publicApiOrigin
      || config.webhookSecret.length < 32 || config.webhookSecret.length > 100)) {
      return response.status(503).json({ error: 'Marketplace payments are not fully configured. Ask the administrator to configure Monime credentials, webhook, payout provider and public API URL.' })
    }

    let order
    try {
      let product
      let format = null
      if (parsed.data.productType === 'course') {
        const { rows } = await pool.query(
          `SELECT course.id, course.creator_id AS seller_id, course.title,
                  course.price_cents, course.is_free
           FROM courses course
           JOIN profiles creator ON creator.user_id = course.creator_id AND creator.role <> 'admin'
           WHERE course.id = $1 AND course.status = 'published'`,
          [parsed.data.productId],
        )
        product = rows[0]
        if (!product || product.is_free) return response.status(404).json({ error: 'Paid course not found' })
        if (product.seller_id === request.userId) return response.status(400).json({ error: 'You cannot buy your own course' })
        const enrollment = await pool.query(
          'SELECT 1 FROM course_enrollments WHERE course_id = $1 AND user_id = $2',
          [product.id, request.userId],
        )
        if (enrollment.rows[0]) return response.status(409).json({ error: 'You already own this course' })
        if (parsed.data.shippingAddress) return response.status(400).json({ error: 'A course does not need a shipping address' })
      } else {
        const { rows } = await pool.query(
          `SELECT book.id, book.seller_id, book.title, book.price_cents, book.format
           FROM marketplace_books book
           JOIN profiles seller ON seller.user_id = book.seller_id AND seller.role <> 'admin'
           WHERE book.id = $1 AND book.status = 'published'`,
          [parsed.data.productId],
        )
        product = rows[0]
        if (!product) return response.status(404).json({ error: 'Book listing not found' })
        if (product.seller_id === request.userId) return response.status(400).json({ error: 'You cannot buy your own book' })
        format = product.format
        if (format === 'print' && !parsed.data.shippingAddress) return response.status(400).json({ error: 'Enter a delivery address for this printed book' })
        if (format === 'digital' && parsed.data.shippingAddress) return response.status(400).json({ error: 'A digital book does not need a shipping address' })
      }
      if (!marketplaceTestMode) {
        const { rows: payoutRows } = await pool.query(
          'SELECT wallet_phone FROM seller_payout_profiles WHERE user_id = $1',
          [product.seller_id],
        )
        if (!payoutRows[0]) return response.status(409).json({ error: 'The seller has not completed payout setup yet' })
      }

      const feeBps = Number.parseInt(process.env.PLATFORM_FEE_BPS ?? '1000', 10)
      if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps >= 10000) {
        throw new Error('PLATFORM_FEE_BPS must be an integer from 0 to 9999')
      }
      const amountCents = product.price_cents
      const platformFeeCents = Math.floor(amountCents * feeBps / 10000)
      const sellerAmountCents = amountCents - platformFeeCents
      if (sellerAmountCents < 1) return response.status(400).json({ error: 'Product price is too low after the marketplace fee' })
      const { rows } = await pool.query(
        `INSERT INTO marketplace_orders (
           buyer_id, seller_id, product_type, course_id, book_id, amount_cents,
           platform_fee_cents, seller_amount_cents, currency_code, shipping_address
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [request.userId, product.seller_id, parsed.data.productType,
          parsed.data.productType === 'course' ? product.id : null,
          parsed.data.productType === 'book' ? product.id : null,
          amountCents, platformFeeCents, sellerAmountCents, currencyCode,
          parsed.data.shippingAddress ?? null],
      )
      order = { id: rows[0].id, amountCents, title: product.title }
      if (marketplaceTestMode) {
        const appOrigin = process.env.APP_ORIGIN ?? 'http://localhost:5173'
        return response.status(201).json({
          orderId: order.id,
          checkoutUrl: `${appOrigin}/?checkout=test&orderId=${encodeURIComponent(order.id)}`,
          testMode: true,
        })
      }
      return response.status(201).json({ orderId: order.id, checkoutUrl: null })
    } catch (error) {
      if (order?.id) await pool.query(
        `UPDATE marketplace_orders SET status = 'failed'
         WHERE id = $1 AND status = 'pending' AND monime_session_id IS NULL`,
        [order.id],
      )
      return errorResponse(response, error, 'Could not start Monime checkout')
    }
  })

  router.post('/marketplace/orders/:id/payment', requireUser, async (request, response) => {
    if (marketplaceTestMode) return response.status(404).json({ error: 'Real payment methods are unavailable in local test checkout' })
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid marketplace order' })
    const parsed = z.object({
      method: z.enum(['card', 'orange_money', 'afrimoney']),
      payerPhone: z.string().trim().optional(),
    }).strict().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Choose a supported payment method' })

    try {
      const { rows } = await pool.query(
        `SELECT order_row.id, order_row.status, order_row.amount_cents, order_row.currency_code,
                order_row.product_type, order_row.monime_session_id, order_row.monime_payment_code_id,
                COALESCE(course.title, book.title) AS product_title,
                buyer.full_name AS buyer_name, seller.full_name AS seller_name,
                payout.wallet_phone AS seller_phone
         FROM marketplace_orders order_row
         LEFT JOIN courses course ON course.id = order_row.course_id
         LEFT JOIN marketplace_books book ON book.id = order_row.book_id
         JOIN profiles buyer ON buyer.user_id = order_row.buyer_id
         JOIN profiles seller ON seller.user_id = order_row.seller_id
         LEFT JOIN seller_payout_profiles payout ON payout.user_id = order_row.seller_id
         WHERE order_row.id = $1 AND order_row.buyer_id = $2 AND seller.role <> 'admin'`,
        [id.data, request.userId],
      )
      const order = rows[0]
      if (!order) return response.status(404).json({ error: 'Order not found' })
      if (order.status !== 'pending') return response.status(409).json({ error: 'This order is no longer awaiting payment' })
      if (order.monime_session_id || order.monime_payment_code_id) {
        return response.status(409).json({ error: 'A payment has already been started for this order' })
      }
      if (!order.seller_phone) return response.status(409).json({ error: 'The seller has not completed payout setup yet' })

      const config = monimeConfig()
      if (!config?.webhookSecret || !config.publicApiOrigin
        || config.webhookSecret.length < 32 || config.webhookSecret.length > 100) {
        return response.status(503).json({ error: 'Marketplace payments are not fully configured on the server' })
      }
      const lineItems = [{
        type: 'custom',
        name: order.product_title.slice(0, 150),
        quantity: 1,
        price: { currency: order.currency_code, value: order.amount_cents },
      }]

      if (parsed.data.method === 'card') {
        const checkout = await monimeRequest('/v1/checkout-sessions', {
          method: 'POST',
          idempotencyKey: `skillshare-order-${order.id}`,
          body: {
            name: `SkillShare: ${order.product_title}`.slice(0, 150),
            description: `Marketplace order ${order.id}`,
            reference: order.id,
            successUrl: `${config.publicApiOrigin}/api/monime/success?orderId=${encodeURIComponent(order.id)}`,
            cancelUrl: `${config.appOrigin}/?checkout=cancelled&orderId=${encodeURIComponent(order.id)}`,
            lineItems,
            paymentOptions: {
              card: { disable: false },
              bank: { disable: true },
              momo: { disable: true },
              wallet: { disable: true },
            },
            brandingOptions: { primaryColor: '#6558d9' },
            metadata: { orderId: order.id, platform: 'skillshare' },
          },
        })
        if (typeof checkout.redirectUrl !== 'string' || !/^https:\/\//i.test(checkout.redirectUrl)) {
          throw new Error('Monime did not return a secure checkout URL')
        }
        await pool.query(
          `UPDATE marketplace_orders SET monime_session_id = $2, checkout_url = $3
           WHERE id = $1 AND status = 'pending'`,
          [order.id, checkout.id, checkout.redirectUrl],
        )
        return response.json({ checkoutUrl: checkout.redirectUrl })
      }

      const providerId = parsed.data.method === 'orange_money'
        ? config.orangeMoneyProviderId : config.afrimoneyProviderId
      if (!providerId) {
        return response.status(503).json({
          error: `Configure the Monime ${parsed.data.method === 'orange_money' ? 'Orange Money' : 'Afrimoney'} provider ID on the server`,
        })
      }
      if (!config.walletProviderId) {
        return response.status(503).json({ error: 'Configure the Monime seller payout wallet provider on the server' })
      }
      const compactPhone = (parsed.data.payerPhone ?? '').replace(/[()\s-]/g, '')
      const payerPhone = compactPhone.startsWith('00') ? `+${compactPhone.slice(2)}`
        : compactPhone.startsWith('+') ? compactPhone
          : compactPhone.startsWith('0') ? `+232${compactPhone.slice(1)}` : `+232${compactPhone}`
      if (!/^\+232[0-9]{8,9}$/.test(payerPhone)) {
        return response.status(400).json({ error: 'Enter a valid Sierra Leone mobile number, such as 0761234567' })
      }
      const paymentCode = await monimeRequest('/v1/payment-codes', {
        method: 'POST',
        idempotencyKey: `skillshare-order-${order.id}`,
        body: {
          mode: 'one_time',
          name: `SkillShare ${order.product_type} purchase`.slice(0, 64),
          amount: { currency: order.currency_code, value: order.amount_cents },
          duration: '30m',
          authorizedProviders: [providerId],
          authorizedPhoneNumber: payerPhone,
          customer: { name: order.buyer_name },
          reference: order.id,
          metadata: { orderId: order.id, platform: 'skillshare' },
        },
      })
      if (typeof paymentCode.id !== 'string' || typeof paymentCode.ussdCode !== 'string') {
        throw new Error('Monime did not return a valid mobile-money payment code')
      }
      await pool.query(
        `UPDATE marketplace_orders
         SET monime_payment_code_id = $2, payment_method = $3,
             payer_phone = $4, mobile_money_provider_id = $5
         WHERE id = $1 AND status = 'pending'`,
        [order.id, paymentCode.id, parsed.data.method, payerPhone, providerId],
      )
      return response.json({
        paymentCode: paymentCode.ussdCode,
        payerPhone,
        provider: parsed.data.method === 'orange_money' ? 'Orange Money' : 'Afrimoney',
      })
    } catch (error) {
      return errorResponse(response, error, 'Could not start marketplace payment')
    }
  })

  router.get('/monime/success', async (request, response) => {
    const orderId = uuidSchema.safeParse(request.query.orderId)
    if (!orderId.success) return response.status(400).send('Invalid marketplace order')
    const config = monimeConfig()
    if (!config) return response.status(503).send('Payment verification is unavailable')
    return response.redirect(303, `${config.appOrigin}/?checkout=return&orderId=${encodeURIComponent(orderId.data)}`)
  })

  router.post('/monime/webhook', async (request, response) => {
    if (!verifyMonimeWebhook(request)) return response.status(401).json({ error: 'Invalid Monime webhook signature' })
    const payload = request.body
    const eventName = payload?.event?.name ?? payload?.eventName ?? payload?.type ?? payload?.name
    const eventData = payload?.data?.object ?? payload?.data?.resource ?? payload?.data ?? payload?.resource
    const resourceId = eventData?.id ?? eventData?.resourceId ?? payload?.resourceId

    try {
      if (typeof eventName !== 'string') return response.status(400).json({ error: 'Missing Monime event name' })
      if (eventName === 'payment_code.processed') {
        if (!resourceId) return response.status(400).json({ error: 'Missing Monime payment code ID' })
        const code = await monimeRequest(`/v1/payment-codes/${encodeURIComponent(resourceId)}`)
        const processed = eventData?.processedPaymentData ?? code.processedPaymentData
        if (code.status !== 'completed' || code.id !== resourceId || !uuidSchema.safeParse(code.reference).success
          || !processed?.amount || typeof processed.channelData?.providerId !== 'string') {
          return response.status(409).json({ error: 'Monime mobile-money payment is not confirmed' })
        }
        const { rows } = await pool.query(
          `SELECT * FROM marketplace_orders
           WHERE id = $1 AND monime_payment_code_id = $2`,
          [code.reference, code.id],
        )
        const order = rows[0]
        if (!order) return response.status(404).json({ error: 'Marketplace order not found for payment code' })
        if (Number(code.amount?.value) !== order.amount_cents || code.amount?.currency !== order.currency_code
          || Number(processed.amount.value) !== order.amount_cents || processed.amount.currency !== order.currency_code
          || code.authorizedPhoneNumber !== order.payer_phone
          || processed.channelData.providerId !== order.mobile_money_provider_id) {
          return response.status(409).json({ error: 'Mobile-money payment details do not match the marketplace order' })
        }

        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          const { rows: locked } = await client.query(
            'SELECT * FROM marketplace_orders WHERE id = $1 FOR UPDATE',
            [order.id],
          )
          const confirmedOrder = locked[0]
          if (confirmedOrder.status === 'pending') {
            await client.query(
              `UPDATE marketplace_orders SET status = 'paid', paid_at = now(), payout_status = 'pending'
               WHERE id = $1`,
              [confirmedOrder.id],
            )
            if (confirmedOrder.product_type === 'course') {
              await client.query(
                `INSERT INTO course_enrollments (course_id, user_id)
                 VALUES ($1, $2)
                 ON CONFLICT (course_id, user_id) DO NOTHING`,
                [confirmedOrder.course_id, confirmedOrder.buyer_id],
              )
            }
          }
          await client.query('COMMIT')
        } catch (error) {
          await client.query('ROLLBACK')
          throw error
        } finally {
          client.release()
        }

        try {
          const { rows: pendingPayout } = await pool.query(
            `SELECT order_row.id, order_row.seller_amount_cents, order_row.currency_code,
                    profile.wallet_phone
             FROM marketplace_orders order_row
             JOIN seller_payout_profiles profile ON profile.user_id = order_row.seller_id
             WHERE order_row.id = $1 AND order_row.status = 'paid'
               AND order_row.payout_status = 'pending' AND order_row.payout_id IS NULL`,
            [order.id],
          )
          if (pendingPayout[0]) {
            const config = monimeConfig()
            const payout = await monimeRequest('/v1/payouts', {
              method: 'POST',
              idempotencyKey: `skillshare-payout-${order.id}`,
              body: {
                amount: { currency: pendingPayout[0].currency_code, value: pendingPayout[0].seller_amount_cents },
                destination: {
                  type: 'wallet',
                  providerId: config.walletProviderId,
                  phoneNumber: pendingPayout[0].wallet_phone,
                },
                metadata: { orderId: order.id, platform: 'skillshare' },
              },
            })
            const payoutStatus = ['pending', 'processing', 'completed', 'failed'].includes(payout.status)
              ? payout.status : 'pending'
            await pool.query(
              `UPDATE marketplace_orders SET payout_id = $2, payout_status = $3, payout_error = NULL
               WHERE id = $1 AND payout_id IS NULL`,
              [order.id, payout.id, payoutStatus],
            )
          }
        } catch (payoutError) {
          console.error('Seller payout submission failed for marketplace order', order.id, payoutError)
          return response.status(502).json({ error: 'Payment confirmed; seller payout is pending Monime retry' })
        }
        return response.json({ received: true })
      }
      if (eventName.startsWith('checkout_session.')) {
        if (!resourceId) return response.status(400).json({ error: 'Missing checkout session ID' })
        if (eventName === 'checkout_session.completed') {
          const session = await monimeRequest(`/v1/checkout-sessions/${encodeURIComponent(resourceId)}`)
          if (session.status !== 'completed' || !uuidSchema.safeParse(session.reference).success) {
            return response.status(409).json({ error: 'Monime checkout session is not confirmed' })
          }
          const { rows } = await pool.query(
            'SELECT * FROM marketplace_orders WHERE id = $1 AND monime_session_id = $2',
            [session.reference, session.id],
          )
          const order = rows[0]
          if (!order) return response.status(404).json({ error: 'Marketplace order not found for checkout session' })
          const lineItems = Array.isArray(session.lineItems) ? session.lineItems : session.lineItems?.data
          if (Array.isArray(lineItems)) {
            const total = lineItems.reduce((sum, item) => {
              const price = item.price ?? item.unitPrice
              return sum + (Number(price?.value) * Number(item.quantity ?? 1))
            }, 0)
            const currencies = lineItems.map((item) => (item.price ?? item.unitPrice)?.currency)
            if (total !== order.amount_cents || currencies.some((value) => value !== order.currency_code)) {
              return response.status(409).json({ error: 'Payment amount does not match the marketplace order' })
            }
          }

          const client = await pool.connect()
          try {
            await client.query('BEGIN')
            const { rows: locked } = await client.query(
              'SELECT * FROM marketplace_orders WHERE id = $1 FOR UPDATE',
              [order.id],
            )
            const confirmedOrder = locked[0]
            if (confirmedOrder.status === 'pending') {
              await client.query(
                `UPDATE marketplace_orders SET status = 'paid', paid_at = now(), payout_status = 'pending'
                 WHERE id = $1`,
                [confirmedOrder.id],
              )
              if (confirmedOrder.product_type === 'course') {
                await client.query(
                  `INSERT INTO course_enrollments (course_id, user_id)
                   VALUES ($1, $2)
                   ON CONFLICT (course_id, user_id) DO NOTHING`,
                  [confirmedOrder.course_id, confirmedOrder.buyer_id],
                )
              }
            }
            await client.query('COMMIT')
          } catch (error) {
            await client.query('ROLLBACK')
            throw error
          } finally {
            client.release()
          }

          try {
            const { rows: pendingPayout } = await pool.query(
              `SELECT order_row.id, order_row.seller_amount_cents, order_row.currency_code,
                      profile.wallet_phone
               FROM marketplace_orders order_row
               JOIN seller_payout_profiles profile ON profile.user_id = order_row.seller_id
               WHERE order_row.id = $1
                 AND order_row.status = 'paid'
                 AND order_row.payout_status = 'pending'
                 AND order_row.payout_id IS NULL`,
              [order.id],
            )
            if (pendingPayout[0]) {
              const payout = await monimeRequest('/v1/payouts', {
                method: 'POST',
                idempotencyKey: `skillshare-payout-${order.id}`,
                body: {
                  amount: { currency: pendingPayout[0].currency_code, value: pendingPayout[0].seller_amount_cents },
                  destination: {
                    type: 'wallet',
                    providerId: monimeConfig().walletProviderId,
                    phoneNumber: pendingPayout[0].wallet_phone,
                  },
                  metadata: { orderId: order.id, platform: 'skillshare' },
                },
              })
              const payoutStatus = ['pending', 'processing', 'completed', 'failed'].includes(payout.status)
                ? payout.status
                : 'pending'
              await pool.query(
                `UPDATE marketplace_orders
                 SET payout_id = $2, payout_status = $3, payout_error = NULL
                 WHERE id = $1 AND payout_id IS NULL`,
                [order.id, payout.id, payoutStatus],
              )
            }
          } catch (payoutError) {
            console.error('Seller payout submission failed for marketplace order', order.id, payoutError)
            return response.status(502).json({ error: 'Payment confirmed; seller payout is pending Monime retry' })
          }
          return response.json({ received: true })
        }
        if (eventName === 'checkout_session.cancelled' || eventName === 'checkout_session.expired') {
          await pool.query(
            `UPDATE marketplace_orders SET status = 'cancelled'
             WHERE monime_session_id = $1 AND status = 'pending'`,
            [resourceId],
          )
          return response.json({ received: true })
        }
      }
      if (eventName.startsWith('payout.') && resourceId) {
        const payoutStatus = eventName.endsWith('.completed') ? 'completed'
          : eventName.endsWith('.failed') ? 'failed'
            : eventName.endsWith('.processing') ? 'processing' : null
        if (payoutStatus) {
          await pool.query(
            `UPDATE marketplace_orders SET payout_status = $2
             WHERE payout_id = $1`,
            [resourceId, payoutStatus],
          )
        }
      }
      return response.json({ received: true })
    } catch (error) {
      return errorResponse(response, error, 'Could not process Monime webhook')
    }
  })

  router.post('/courses', requireUser, async (request, response) => {
    const parsed = courseSchema.safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid course details', details: parsed.error.flatten().fieldErrors })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const course = parsed.data
      const slug = `${slugify(course.title) || 'course'}-${randomUUID().slice(0, 8)}`
      const { rows } = await client.query(
        `INSERT INTO courses (
           creator_id, title, slug, description, cover_url, category, level, status, is_free, price_cents
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft', $8, $9) RETURNING id, slug`,
        [request.userId, course.title, slug, course.description, course.coverUrl ?? null,
          course.category, course.level, course.isFree, course.priceCents],
      )
      for (const [moduleIndex, module] of course.modules.entries()) {
        const { rows: moduleRows } = await client.query(
          'INSERT INTO course_modules (course_id, title, sort_order) VALUES ($1, $2, $3) RETURNING id',
          [rows[0].id, module.title, moduleIndex],
        )
        for (const [lessonIndex, lesson] of module.lessons.entries()) {
          await client.query(
            `INSERT INTO lessons (module_id, title, content_type, video_url, notes, sort_order, duration_minutes)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [moduleRows[0].id, lesson.title, lesson.contentType, lesson.videoUrl ?? null, lesson.notes, lessonIndex, lesson.durationMinutes],
          )
        }
      }
      await client.query(
        `UPDATE courses SET estimated_minutes = COALESCE((
           SELECT sum(l.duration_minutes)::int FROM course_modules m JOIN lessons l ON l.module_id = m.id
           WHERE m.course_id = $1
         ), 0) WHERE id = $1`,
        [rows[0].id],
      )
      await client.query("UPDATE profiles SET role = 'creator' WHERE user_id = $1 AND role = 'learner'", [request.userId])
      await client.query('COMMIT')
      return response.status(201).json({ course: { id: rows[0].id, slug: rows[0].slug, status: 'draft' } })
    } catch (error) {
      await client.query('ROLLBACK')
      return errorResponse(response, error, 'Could not create course')
    } finally {
      client.release()
    }
  })

  router.patch('/courses/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({
      title: z.string().trim().min(3).max(160).optional(),
      description: z.string().trim().max(10000).optional(),
      category: z.string().trim().min(2).max(80).optional(),
      level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
      isFree: z.boolean().optional(),
      priceCents: z.number().int().min(0).max(100000000).optional(),
      status: z.enum(['draft', 'published', 'archived']).optional(),
    }).strict().refine((value) => Object.keys(value).length > 0).refine((value) => {
      if (value.isFree === true) return value.priceCents === undefined || value.priceCents === 0
      if (value.isFree === false) return value.priceCents === undefined || value.priceCents > 0
      return true
    }).safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid course update' })
    try {
      const { rows: ownedRows } = await pool.query(
        'SELECT status FROM courses WHERE id = $1 AND creator_id = $2',
        [id.data, request.userId],
      )
      if (!ownedRows[0]) return response.status(404).json({ error: 'Course not found' })
      const changesContent = ['title', 'description', 'category', 'level', 'isFree', 'priceCents']
        .some((key) => parsed.data[key] !== undefined)
      const shouldSubmitForReview = parsed.data.status === 'published'
        || (ownedRows[0].status === 'published' && changesContent)
      if (shouldSubmitForReview) {
        const { rows: verificationRows } = await pool.query(
          `SELECT profile.role, document.status AS kyc_status
           FROM profiles profile
           LEFT JOIN user_kyc_documents document ON document.user_id = profile.user_id
           WHERE profile.user_id = $1`,
          [request.userId],
        )
        if (verificationRows[0]?.role !== 'admin' && verificationRows[0]?.kyc_status !== 'approved') {
          return response.status(403).json({ error: 'Submit your identity document in Profile and wait for admin verification before publishing.' })
        }
      }
      if (parsed.data.isFree !== undefined || parsed.data.priceCents !== undefined) {
        const { rows: currentCourse } = await pool.query(
          'SELECT is_free, price_cents FROM courses WHERE id = $1 AND creator_id = $2',
          [id.data, request.userId],
        )
        if (!currentCourse[0]) return response.status(404).json({ error: 'Course not found' })
        const effectiveIsFree = parsed.data.isFree ?? currentCourse[0].is_free
        const effectivePrice = parsed.data.priceCents ?? currentCourse[0].price_cents
        if ((effectiveIsFree && effectivePrice !== 0) || (!effectiveIsFree && effectivePrice <= 0)) {
          return response.status(400).json({ error: 'Free courses must have zero price; paid courses need a price above zero' })
        }
      }
      if (parsed.data.status === 'published') {
        const { rows } = await pool.query(
          `SELECT count(l.id)::int AS lessons,
                  COALESCE($3::boolean, c.is_free) AS is_free,
                  COALESCE($4::integer, c.price_cents) AS price_cents
           FROM courses c
           LEFT JOIN course_modules m ON m.course_id = c.id
           LEFT JOIN lessons l ON l.module_id = m.id
           WHERE c.id = $1 AND c.creator_id = $2
           GROUP BY c.id`,
          [id.data, request.userId, parsed.data.isFree ?? null, parsed.data.priceCents ?? null],
        )
        if (!rows[0]) return response.status(404).json({ error: 'Course not found' })
        if (rows[0].lessons < 1) return response.status(400).json({ error: 'Add at least one lesson before publishing' })
        if (rows[0].is_free && rows[0].price_cents !== 0) return response.status(400).json({ error: 'Free courses must have a zero price' })
        if (!rows[0].is_free && rows[0].price_cents <= 0) return response.status(400).json({ error: 'Set a price above zero before publishing a paid course' })
        if (!rows[0].is_free && !marketplaceTestMode) {
          const payout = await pool.query('SELECT 1 FROM seller_payout_profiles WHERE user_id = $1', [request.userId])
          if (!payout.rows[0]) return response.status(400).json({ error: 'Add your Monime mobile wallet in the Books or course selling section before publishing a paid course' })
        }
      }
      const { rows } = await pool.query(
        `UPDATE courses SET
           title = COALESCE($3, title), description = COALESCE($4, description),
           category = COALESCE($5, category), level = COALESCE($6, level),
           is_free = COALESCE($7, is_free), price_cents = COALESCE($8, price_cents),
           status = CASE
             WHEN $9::text = 'published' OR ($9::text IS NULL AND $10::boolean) THEN 'pending_review'
             ELSE COALESCE($9, status)
           END,
           review_feedback = CASE WHEN $9::text = 'published' OR ($9::text IS NULL AND $10::boolean) THEN NULL ELSE review_feedback END,
           updated_at = now()
         WHERE id = $1 AND creator_id = $2 RETURNING id, slug, title, status`,
        [id.data, request.userId, parsed.data.title ?? null, parsed.data.description ?? null,
          parsed.data.category ?? null, parsed.data.level ?? null, parsed.data.isFree ?? null,
          parsed.data.priceCents ?? null, parsed.data.status ?? null, changesContent],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Course not found' })
      return response.json({ course: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not update course')
    }
  })

  router.post('/courses/:id/modules', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({ title: z.string().trim().min(2).max(160) }).strict().safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid module details' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO course_modules (course_id, title, sort_order)
         SELECT $1, $3, COALESCE(max(sort_order) + 1, 0)
         FROM course_modules WHERE course_id = $1 AND EXISTS (
           SELECT 1 FROM courses WHERE id = $1 AND creator_id = $2 AND status = 'draft'
         ) RETURNING id, title, sort_order`,
        [id.data, request.userId, parsed.data.title],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Draft course not found' })
      return response.status(201).json({ module: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not add module')
    }
  })

  router.post('/modules/:id/lessons', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = courseSchema.shape.modules.element.shape.lessons.element.safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid lesson details' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO lessons (module_id, title, content_type, video_url, notes, duration_minutes, sort_order)
         SELECT m.id, $3, $4, $5, $6, $7, COALESCE(max(l.sort_order) + 1, 0)
         FROM course_modules m LEFT JOIN lessons l ON l.module_id = m.id
         WHERE m.id = $1 AND EXISTS (
           SELECT 1 FROM courses c WHERE c.id = m.course_id AND c.creator_id = $2 AND c.status = 'draft'
         ) GROUP BY m.id RETURNING id, title`,
        [id.data, request.userId, parsed.data.title, parsed.data.contentType, parsed.data.videoUrl ?? null, parsed.data.notes, parsed.data.durationMinutes],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Draft module not found' })
      await pool.query(
        `UPDATE courses c SET estimated_minutes = COALESCE((
          SELECT sum(l.duration_minutes)::int FROM course_modules m JOIN lessons l ON l.module_id = m.id
          WHERE m.course_id = c.id
        ), 0)
        FROM course_modules m WHERE m.id = $1 AND c.id = m.course_id`,
        [id.data],
      )
      return response.status(201).json({ lesson: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not add lesson')
    }
  })

  router.get('/lessons/:id', (request, _response, next) => {
    request.userId = getOptionalUserId(request)
    next()
  }, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid lesson ID' })
    const userId = request.userId ?? null
    try {
      const { rows } = await pool.query(
        `SELECT l.id, l.title, l.content_type, l.video_url, l.notes, l.duration_minutes,
                l.example_language, l.example_code, l.example_output, l.exercises,
                c.id AS course_id, c.title AS course_title, c.slug AS course_slug,
                COALESCE(lp.completed, false) AS completed,
                COALESCE(lp.exercises_passed, false) AS exercises_passed
         FROM lessons l JOIN course_modules m ON m.id = l.module_id
         JOIN courses c ON c.id = m.course_id
         LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = $2
         WHERE l.id = $1
           AND EXISTS (
             SELECT 1 FROM profiles creator
             WHERE creator.user_id = c.creator_id AND creator.role <> 'admin'
           )
           AND (
           c.creator_id = $2 OR EXISTS (
             SELECT 1 FROM course_enrollments e WHERE e.course_id = c.id AND e.user_id = $2
           ) OR (c.status = 'published' AND c.is_free = true)
         )`,
        [id.data, userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Lesson not found or enrollment required' })
      const { exercises, ...lesson } = rows[0]
      return response.json({
        lesson: {
          ...lesson,
          exercises: exercises.map(({ prompt, options }) => ({ prompt, options })),
        },
      })
    } catch (error) {
      return errorResponse(response, error, 'Could not load lesson')
    }
  })

  router.post('/lessons/:id/exercises', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({ answers: z.array(z.number().int().min(0).max(3)).min(1).max(4) }).strict().safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Submit an answer for the current topic question' })
    try {
      const { rows } = await pool.query(
        `SELECT lesson.exercises
         FROM lessons lesson
         JOIN course_modules module ON module.id = lesson.module_id
         JOIN courses course ON course.id = module.course_id
         JOIN course_enrollments enrollment ON enrollment.course_id = course.id AND enrollment.user_id = $2
         WHERE lesson.id = $1 AND course.status = 'published'`,
        [id.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Enrolled lesson not found' })
      const exercises = rows[0].exercises
      if (parsed.data.answers.length > exercises.length) {
        return response.status(400).json({ error: 'There are no more questions in this topic' })
      }
      const results = parsed.data.answers.map((answer, index) => ({
        correct: exercises[index].correct_index === answer,
        explanation: exercises[index].explanation,
      }))
      const passed = parsed.data.answers.length === exercises.length && results.every((result) => result.correct)
      if (passed) {
        await pool.query(
          `INSERT INTO lesson_progress (lesson_id, user_id, exercises_passed)
           VALUES ($1, $2, true)
           ON CONFLICT (lesson_id, user_id)
           DO UPDATE SET exercises_passed = true`,
          [id.data, request.userId],
        )
      }
      return response.json({ passed, score: results.filter((result) => result.correct).length, total: exercises.length, results })
    } catch (error) {
      return errorResponse(response, error, 'Could not submit tutorial exercises')
    }
  })

  router.post('/lessons/:id/complete', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid lesson ID' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const { rows: lessonRows } = await client.query(
        `SELECT l.id, l.duration_minutes, l.exercises,
                COALESCE(lp.exercises_passed, false) AS exercises_passed,
                c.id AS course_id
         FROM lessons l JOIN course_modules m ON m.id = l.module_id
         JOIN courses c ON c.id = m.course_id
         JOIN course_enrollments e ON e.course_id = c.id AND e.user_id = $2
         LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = $2
         WHERE l.id = $1 AND c.status = 'published'`,
        [id.data, request.userId],
      )
      if (!lessonRows[0]) {
        await client.query('ROLLBACK')
        return response.status(404).json({ error: 'Enrolled lesson not found' })
      }
      if (lessonRows[0].exercises.length > 0 && !lessonRows[0].exercises_passed) {
        await client.query('ROLLBACK')
        return response.status(409).json({ error: 'Pass the lesson exercises before completing this tutorial' })
      }
      const { rows: progressRows } = await client.query(
        `INSERT INTO lesson_progress (lesson_id, user_id, completed, completed_at)
         VALUES ($1, $2, true, now())
         ON CONFLICT (lesson_id, user_id) DO UPDATE SET completed = true, completed_at = COALESCE(lesson_progress.completed_at, now())
         WHERE lesson_progress.completed = false
         RETURNING lesson_id`,
        [id.data, request.userId],
      )
      const isNewCompletion = progressRows.length > 0
      const lesson = lessonRows[0]
      if (isNewCompletion) {
        const minutes = lesson.duration_minutes
        const xp = Math.max(minutes * 10, 10)
        const { rows: activityRows } = await client.query(
          'SELECT EXISTS (SELECT 1 FROM learning_activity WHERE user_id = $1 AND activity_date = CURRENT_DATE) AS already_active_today',
          [request.userId],
        )
        await client.query(
          `INSERT INTO learning_activity (user_id, activity_date, minutes) VALUES ($1, CURRENT_DATE, $2)
           ON CONFLICT (user_id, activity_date) DO UPDATE SET minutes = learning_activity.minutes + EXCLUDED.minutes`,
          [request.userId, minutes],
        )
        await client.query(
          `UPDATE profiles p SET xp = p.xp + $2,
             level = ((p.xp + $2) / 100) + 1,
             streak = CASE WHEN $3::boolean THEN p.streak
               WHEN EXISTS (SELECT 1 FROM learning_activity WHERE user_id = $1 AND activity_date = CURRENT_DATE - 1)
                 THEN p.streak + 1 ELSE 1 END
           WHERE p.user_id = $1`,
          [request.userId, xp, activityRows[0].already_active_today],
        )
      }
      const { rows: enrollmentRows } = await client.query(
        `WITH totals AS (
           SELECT count(l.id)::int AS total,
                  count(lp.lesson_id) FILTER (WHERE lp.completed)::int AS completed
           FROM course_modules m JOIN lessons l ON l.module_id = m.id
           LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = $2
           WHERE m.course_id = $1
         )
         UPDATE course_enrollments e SET
           progress_percent = CASE WHEN totals.total = 0 THEN 0 ELSE round(totals.completed * 100.0 / totals.total)::int END,
           last_lesson_id = $3,
           completed_at = CASE WHEN totals.total > 0 AND totals.completed = totals.total THEN COALESCE(e.completed_at, now()) ELSE NULL END
         FROM totals WHERE e.course_id = $1 AND e.user_id = $2
         RETURNING e.progress_percent, e.completed_at`,
        [lesson.course_id, request.userId, id.data],
      )
      await client.query('COMMIT')
      return response.json({ completed: true, newlyCompleted: isNewCompletion, enrollment: enrollmentRows[0] })
    } catch (error) {
      await client.query('ROLLBACK')
      return errorResponse(response, error, 'Could not mark lesson complete')
    } finally {
      client.release()
    }
  })

  router.post('/communities', requireUser, async (request, response) => {
    const parsed = z.object({
      name: z.string().trim().min(3).max(100),
      description: z.string().trim().max(3000).default(''),
      logoUrl: mediaUrlSchema,
      coverUrl: mediaUrlSchema,
      privacy: z.enum(['public', 'private']).default('public'),
      postsRequireApproval: z.boolean().default(false),
    }).strict().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid community details' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const slug = `${slugify(parsed.data.name) || 'community'}-${randomUUID().slice(0, 8)}`
      const { rows } = await client.query(
        `INSERT INTO communities (owner_id, name, slug, description, logo_url, cover_url, privacy, posts_require_approval)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, name, slug, description, logo_url, cover_url, privacy, posts_require_approval`,
        [request.userId, parsed.data.name, slug, parsed.data.description, parsed.data.logoUrl ?? null,
          parsed.data.coverUrl ?? null, parsed.data.privacy, parsed.data.postsRequireApproval],
      )
      await client.query(
        `INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [rows[0].id, request.userId],
      )
      await client.query('COMMIT')
      return response.status(201).json({ community: rows[0] })
    } catch (error) {
      await client.query('ROLLBACK')
      return errorResponse(response, error, 'Could not create community')
    } finally {
      client.release()
    }
  })

  router.patch('/communities/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({
      name: z.string().trim().min(3).max(100).optional(),
      description: z.string().trim().max(3000).optional(),
      logoUrl: mediaUrlSchema,
      coverUrl: mediaUrlSchema,
      privacy: z.enum(['public', 'private']).optional(),
      postsRequireApproval: z.boolean().optional(),
    }).strict().refine((value) => Object.keys(value).length > 0).safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid community update' })
    try {
      const { rows } = await pool.query(
        `UPDATE communities c SET name = COALESCE($3, c.name),
           description = COALESCE($4, c.description),
           logo_url = CASE WHEN $5::boolean THEN $6 ELSE c.logo_url END,
           cover_url = CASE WHEN $7::boolean THEN $8 ELSE c.cover_url END,
           posts_require_approval = CASE WHEN $9::boolean THEN $10 ELSE c.posts_require_approval END,
           privacy = COALESCE($11, c.privacy)
         WHERE c.id = $1 AND c.owner_id = $2
         RETURNING c.id, c.name, c.description, c.logo_url, c.cover_url, c.privacy, c.posts_require_approval`,
        [id.data, request.userId, parsed.data.name ?? null, parsed.data.description ?? null,
          Object.hasOwn(parsed.data, 'logoUrl'), parsed.data.logoUrl ?? null,
          Object.hasOwn(parsed.data, 'coverUrl'), parsed.data.coverUrl ?? null,
          Object.hasOwn(parsed.data, 'postsRequireApproval'), parsed.data.postsRequireApproval ?? false,
          parsed.data.privacy ?? null],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Community not found or you are not its owner' })
      return response.json({ community: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not update community')
    }
  })

  router.delete('/communities/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid community ID' })
    try {
      const { rowCount } = await pool.query('DELETE FROM communities WHERE id = $1 AND owner_id = $2', [id.data, request.userId])
      if (!rowCount) return response.status(404).json({ error: 'Community not found or you are not its owner' })
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not delete community')
    }
  })

  router.delete('/communities/:communityId/members/:memberId', requireUser, async (request, response) => {
    const communityId = uuidSchema.safeParse(request.params.communityId)
    const memberId = uuidSchema.safeParse(request.params.memberId)
    if (!communityId.success || !memberId.success) return response.status(400).json({ error: 'Invalid community or member ID' })
    try {
      const { rows } = await pool.query(
        `DELETE FROM community_members target
         USING community_members actor
         WHERE target.community_id = $1 AND target.user_id = $2
           AND actor.community_id = target.community_id AND actor.user_id = $3
           AND actor.role IN ('owner', 'admin', 'moderator')
           AND target.role <> 'owner'
           AND (actor.role IN ('owner', 'admin') OR target.role = 'member')
         RETURNING target.user_id`,
        [communityId.data, memberId.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Member not found or insufficient moderation permission' })
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not remove community member')
    }
  })

  router.get('/communities/:id/members', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid community ID' })
    try {
      const { rows } = await pool.query(
        `SELECT cm.user_id, cm.role, cm.joined_at, p.username, p.full_name, p.avatar_url
         FROM community_members cm JOIN profiles p ON p.user_id = cm.user_id
         WHERE cm.community_id = $1 AND p.role <> 'admin'
           AND EXISTS (
             SELECT 1 FROM communities community
             JOIN profiles visible_owner ON visible_owner.user_id = community.owner_id
             WHERE community.id = cm.community_id AND visible_owner.role <> 'admin'
           )
           AND EXISTS (
           SELECT 1 FROM community_members actor
           WHERE actor.community_id = $1 AND actor.user_id = $2
             AND actor.role IN ('owner', 'admin', 'moderator')
         )
         ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'moderator' THEN 2 ELSE 3 END,
           cm.joined_at`,
        [id.data, request.userId],
      )
      const { rows: permissionRows } = await pool.query(
        `SELECT 1 FROM community_members
         WHERE community_id = $1 AND user_id = $2 AND role IN ('owner', 'admin', 'moderator')`,
        [id.data, request.userId],
      )
      if (!permissionRows[0]) return response.status(403).json({ error: 'Community moderation permission required' })
      return response.json({ members: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load community members')
    }
  })

  router.patch('/communities/:communityId/members/:memberId/role', requireUser, async (request, response) => {
    const communityId = uuidSchema.safeParse(request.params.communityId)
    const memberId = uuidSchema.safeParse(request.params.memberId)
    const parsed = z.object({ role: z.enum(['admin', 'moderator', 'member']) }).strict().safeParse(request.body)
    if (!communityId.success || !memberId.success || !parsed.success) return response.status(400).json({ error: 'Invalid member role update' })
    try {
      const { rows } = await pool.query(
        `UPDATE community_members target SET role = $4
         FROM community_members actor
         WHERE target.community_id = $1 AND target.user_id = $2 AND target.role <> 'owner'
           AND actor.community_id = target.community_id AND actor.user_id = $3 AND actor.role = 'owner'
         RETURNING target.user_id, target.role`,
        [communityId.data, memberId.data, request.userId, parsed.data.role],
      )
      if (!rows[0]) return response.status(403).json({ error: 'Only the community owner can change member roles' })
      return response.json({ member: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not update community role')
    }
  })

  router.get('/communities/:id/posts', (request, _response, next) => {
    request.userId = getOptionalUserId(request)
    next()
  }, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid community ID' })
    try {
      const { rows: accessRows } = await pool.query(
        `SELECT c.privacy = 'public' OR EXISTS (
           SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = $2::uuid
         ) AS can_view
        FROM communities c
        WHERE c.id = $1 AND EXISTS (
          SELECT 1 FROM profiles owner
          WHERE owner.user_id = c.owner_id AND owner.role <> 'admin'
        )`,
        [id.data, request.userId ?? null],
      )
      if (!accessRows[0]) return response.status(404).json({ error: 'Community not found' })
      if (!accessRows[0].can_view) return response.status(403).json({ error: 'Join this community to view its posts' })
      const { rows } = await pool.query(
        `SELECT p.id, p.content, p.media_urls, p.created_at, pr.username AS author_username,
                pr.full_name AS author_name, pr.avatar_url AS author_avatar,
                count(DISTINCT r.user_id)::int AS reaction_count,
                COALESCE(bool_or(r.user_id = $2::uuid), false) AS is_liked
         FROM posts p JOIN communities c ON c.id = p.community_id
         JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN post_reactions r ON r.post_id = p.id
           AND NOT EXISTS (
             SELECT 1 FROM profiles reacting
             WHERE reacting.user_id = r.user_id AND reacting.role = 'admin'
           )
         WHERE c.id = $1 AND p.moderation_status = 'approved' AND pr.role <> 'admin'
         GROUP BY p.id, pr.username, pr.full_name, pr.avatar_url ORDER BY p.created_at DESC LIMIT 50`,
         [id.data, request.userId ?? null],
      )
      return response.json({ posts: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load community posts')
    }
  })

  router.get('/communities/:id/moderation', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid community ID' })
    try {
      const { rows } = await pool.query(
        `SELECT p.id, p.content, p.created_at, pr.username, pr.full_name
         FROM posts p JOIN profiles pr ON pr.user_id = p.author_id
         JOIN community_members actor ON actor.community_id = p.community_id
         WHERE p.community_id = $1 AND actor.user_id = $2
           AND actor.role IN ('owner', 'admin', 'moderator')
           AND p.moderation_status = 'pending' AND pr.role <> 'admin'
         ORDER BY p.created_at LIMIT 100`,
        [id.data, request.userId],
      )
      const { rows: permissionRows } = await pool.query(
        `SELECT 1 FROM community_members
         WHERE community_id = $1 AND user_id = $2 AND role IN ('owner', 'admin', 'moderator')`,
        [id.data, request.userId],
      )
      if (!permissionRows[0]) return response.status(403).json({ error: 'Moderation permission required' })
      return response.json({ posts: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load posts awaiting moderation')
    }
  })

  router.get('/posts/:id/comments', (request, _response, next) => {
    request.userId = getOptionalUserId(request)
    next()
  }, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid post ID' })
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.content, c.created_at, c.author_id, p.username, p.full_name, p.avatar_url
         FROM post_comments c JOIN profiles p ON p.user_id = c.author_id
         JOIN posts post ON post.id = c.post_id
         LEFT JOIN communities community ON community.id = post.community_id
         WHERE c.post_id = $1 AND post.moderation_status = 'approved' AND p.role <> 'admin'
           AND EXISTS (
             SELECT 1 FROM profiles author
             WHERE author.user_id = post.author_id AND author.role <> 'admin'
           )
           AND (community.id IS NULL OR community.privacy = 'public'
             OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = community.id AND cm.user_id = $2::uuid))
         ORDER BY c.created_at LIMIT 100`,
        [id.data, request.userId ?? null],
      )
      return response.json({ comments: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load comments')
    }
  })

  router.post('/posts/:id/comments', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({ content: z.string().trim().min(1).max(5000) }).strict().safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid comment' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO post_comments (post_id, author_id, content)
         SELECT post.id, $2, $3
         FROM posts post LEFT JOIN communities community ON community.id = post.community_id
         WHERE post.id = $1 AND post.moderation_status = 'approved'
           AND EXISTS (
             SELECT 1 FROM profiles author
             WHERE author.user_id = post.author_id AND author.role <> 'admin'
           )
           AND (community.id IS NULL OR community.privacy = 'public'
             OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = community.id AND cm.user_id = $2))
         RETURNING id, post_id, author_id, content, created_at`,
        [id.data, request.userId, parsed.data.content],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Post not found or community membership required' })
      return response.status(201).json({ comment: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not add comment')
    }
  })

  router.patch('/posts/:id/moderation', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({ status: z.enum(['approved', 'rejected']) }).strict().safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid moderation action' })
    try {
      const { rows } = await pool.query(
        `WITH updated AS (
           UPDATE posts post SET moderation_status = $3
           WHERE post.id = $1 AND EXISTS (
             SELECT 1 FROM communities c JOIN community_members cm ON cm.community_id = c.id
             WHERE c.id = post.community_id AND cm.user_id = $2 AND cm.role IN ('owner', 'admin', 'moderator')
           )
           RETURNING post.id, post.author_id, post.moderation_status
         ), notified AS (
           INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
           SELECT author_id, $2, 'post_moderation',
             CASE WHEN moderation_status = 'approved' THEN 'Your community post was approved' ELSE 'Your community post was rejected' END,
             '', 'posts', id
           FROM updated WHERE author_id <> $2
         )
         SELECT id, moderation_status FROM updated`,
        [id.data, request.userId, parsed.data.status],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Post not found or moderation permission required' })
      return response.json({ post: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not moderate post')
    }
  })

  router.get('/projects', async (_request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT p.id, p.title, p.description, p.cover_url, p.repository_url, p.live_url, p.created_at,
                p.owner_id, pr.username, pr.full_name, pr.avatar_url,
                count(DISTINCT c.id) FILTER (WHERE commenter.role <> 'admin')::int AS comment_count
         FROM projects p JOIN profiles pr ON pr.user_id = p.owner_id
         LEFT JOIN project_comments c ON c.project_id = p.id
         LEFT JOIN profiles commenter ON commenter.user_id = c.author_id
         WHERE pr.role <> 'admin'
         GROUP BY p.id, pr.username, pr.full_name, pr.avatar_url
         ORDER BY p.created_at DESC LIMIT 100`,
      )
      return response.json({ projects: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load projects')
    }
  })

  router.post('/projects', requireUser, async (request, response) => {
    const parsed = projectSchema.safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Invalid project details' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO projects (owner_id, title, description, cover_url, repository_url, live_url)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, owner_id, title, description, cover_url, repository_url, live_url, created_at`,
        [request.userId, parsed.data.title, parsed.data.description, parsed.data.coverUrl ?? null,
          parsed.data.repositoryUrl ?? null, parsed.data.liveUrl ?? null],
      )
      return response.status(201).json({ project: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not create project')
    }
  })

  router.patch('/projects/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = projectSchema.partial().strict().refine((value) => Object.keys(value).length > 0).safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid project update' })
    try {
      const { rows } = await pool.query(
        `UPDATE projects SET title = COALESCE($3, title), description = COALESCE($4, description),
          cover_url = CASE WHEN $5::boolean THEN $6 ELSE cover_url END,
          repository_url = CASE WHEN $7::boolean THEN $8 ELSE repository_url END,
          live_url = CASE WHEN $9::boolean THEN $10 ELSE live_url END
         WHERE id = $1 AND owner_id = $2 RETURNING id, title, description, cover_url, repository_url, live_url`,
        [id.data, request.userId, parsed.data.title ?? null, parsed.data.description ?? null,
          Object.hasOwn(parsed.data, 'coverUrl'), parsed.data.coverUrl ?? null,
          Object.hasOwn(parsed.data, 'repositoryUrl'), parsed.data.repositoryUrl ?? null,
          Object.hasOwn(parsed.data, 'liveUrl'), parsed.data.liveUrl ?? null],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Project not found' })
      return response.json({ project: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not update project')
    }
  })

  router.delete('/projects/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid project ID' })
    try {
      const { rowCount } = await pool.query('DELETE FROM projects WHERE id = $1 AND owner_id = $2', [id.data, request.userId])
      if (!rowCount) return response.status(404).json({ error: 'Project not found' })
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not delete project')
    }
  })

  router.get('/projects/:id/comments', async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid project ID' })
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.content, c.created_at, c.author_id, p.username, p.full_name
         FROM project_comments c JOIN profiles p ON p.user_id = c.author_id
        WHERE c.project_id = $1 AND p.role <> 'admin'
          AND EXISTS (
            SELECT 1 FROM projects project
            JOIN profiles owner ON owner.user_id = project.owner_id
            WHERE project.id = c.project_id AND owner.role <> 'admin'
          )
        ORDER BY c.created_at LIMIT 100`,
        [id.data],
      )
      return response.json({ comments: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load project feedback')
    }
  })

  router.post('/projects/:id/comments', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({ content: z.string().trim().min(1).max(5000) }).strict().safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Invalid project comment' })
    try {
      const { rows } = await pool.query(
        `INSERT INTO project_comments (project_id, author_id, content)
         SELECT project.id, $2, $3
         FROM projects project
         JOIN profiles owner ON owner.user_id = project.owner_id AND owner.role <> 'admin'
         WHERE project.id = $1
         RETURNING id, project_id, author_id, content, created_at`,
        [id.data, request.userId, parsed.data.content],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Project not found' })
      return response.status(201).json({ comment: rows[0] })
    } catch (error) {
      return errorResponse(response, error, 'Could not submit project feedback')
    }
  })

  router.get('/me/notifications', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT n.id, n.kind, n.title, n.body, n.resource_type, n.resource_id, n.created_at, n.read_at,
                CASE WHEN p.role = 'admin' THEN NULL ELSE p.username END AS actor_username,
                CASE WHEN p.role = 'admin' THEN NULL ELSE p.full_name END AS actor_name
         FROM notifications n LEFT JOIN profiles p ON p.user_id = n.actor_id
         WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 50`,
        [request.userId],
      )
      return response.json({ notifications: rows, unreadCount: rows.filter((item) => !item.read_at).length })
    } catch (error) {
      return errorResponse(response, error, 'Could not load notifications')
    }
  })

  router.post('/me/notifications/read', requireUser, async (request, response) => {
    const parsed = z.object({ ids: z.array(uuidSchema).max(50).optional(), all: z.boolean().optional() })
      .strict().refine((value) => value.all === true || Boolean(value.ids?.length)).safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: 'Select notifications to mark as read' })
    try {
      if (parsed.data.all) {
        await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [request.userId])
      } else {
        await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::uuid[])', [request.userId, parsed.data.ids])
      }
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not update notifications')
    }
  })

  router.delete('/me/notifications/:id', requireUser, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid notification ID' })
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM notifications WHERE id = $1 AND user_id = $2',
        [id.data, request.userId],
      )
      if (!rowCount) return response.status(404).json({ error: 'Notification not found' })
      return response.status(204).end()
    } catch (error) {
      return errorResponse(response, error, 'Could not clear notification')
    }
  })

  router.get('/me/conversations', requireUser, async (request, response) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.created_at, other.user_id AS other_user_id,
                p.username, p.full_name, p.avatar_url,
                (SELECT json_build_object(
                   'id', m.id,
                   'content', CASE WHEN m.deleted_at IS NOT NULL THEN 'This message was deleted' ELSE m.content END,
                   'sender_id', m.sender_id, 'created_at', m.created_at,
                   'edited_at', m.edited_at, 'deleted_at', m.deleted_at,
                   'reply_to_id', m.reply_to_id,
                   'message_kind', m.message_kind,
                   'call_media_type', m.call_media_type,
                   'call_id', m.call_id,
                   'attachment_id', attachment.id,
                   'attachment_name', attachment.original_name,
                   'attachment_type', attachment.content_type,
                   'attachment_size', attachment.file_size,
                   'attachment_url', CASE WHEN attachment.id IS NOT NULL
                     THEN '/api/conversations/' || c.id::text || '/attachments/' || attachment.id::text
                     ELSE NULL END
                 )
                 FROM messages m
                 LEFT JOIN message_attachments attachment ON attachment.message_id = m.id
                 WHERE m.conversation_id = c.id
                   AND NOT EXISTS (
                     SELECT 1 FROM message_hidden_for hidden
                     WHERE hidden.message_id = m.id AND hidden.user_id = $1
                   )
                 ORDER BY m.created_at DESC LIMIT 1) AS last_message,
                (SELECT count(*)::int
                 FROM messages unread
                 JOIN conversation_members current_member
                   ON current_member.conversation_id = unread.conversation_id
                  AND current_member.user_id = $1
                 WHERE unread.conversation_id = c.id
                   AND unread.sender_id <> $1
                   AND unread.created_at > COALESCE(current_member.last_read_at, '-infinity'::timestamptz)
                   AND NOT EXISTS (
                     SELECT 1 FROM message_hidden_for hidden
                     WHERE hidden.message_id = unread.id AND hidden.user_id = $1
                   )) AS unread_count
         FROM direct_conversation_pairs d JOIN conversations c ON c.id = d.conversation_id
         JOIN LATERAL (SELECT CASE WHEN d.user_low = $1 THEN d.user_high ELSE d.user_low END AS user_id) other ON true
         JOIN profiles p ON p.user_id = other.user_id
         WHERE $1 IN (d.user_low, d.user_high) AND p.role <> 'admin'
         ORDER BY COALESCE(
           (SELECT max(m.created_at) FROM messages m WHERE m.conversation_id = c.id),
           c.created_at
         ) DESC`,
        [request.userId],
      )
      return response.json({ conversations: rows })
    } catch (error) {
      return errorResponse(response, error, 'Could not load conversations')
    }
  })

  router.post('/conversations', requireUser, async (request, response) => {
    const parsed = z.object({ recipientId: uuidSchema }).strict().safeParse(request.body)
    if (!parsed.success || parsed.data.recipientId === request.userId) return response.status(400).json({ error: 'Choose another valid person' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const { rows: recipientRows } = await client.query(
        `SELECT 1
         FROM profiles requester
         JOIN profiles recipient ON recipient.user_id = $2 AND recipient.role <> 'admin'
         WHERE requester.user_id = $1 AND requester.role <> 'admin'`,
        [request.userId, parsed.data.recipientId],
      )
      if (!recipientRows[0]) {
        await client.query('ROLLBACK')
        return response.status(404).json({ error: 'Person not found' })
      }
      const { rows: conversationRows } = await client.query(
        `SELECT conversation_id FROM direct_conversation_pairs
         WHERE user_low = LEAST($1::uuid, $2::uuid) AND user_high = GREATEST($1::uuid, $2::uuid)`,
        [request.userId, parsed.data.recipientId],
      )
      let conversationId = conversationRows[0]?.conversation_id
      if (!conversationId) {
        const { rows } = await client.query('INSERT INTO conversations (is_group) VALUES (false) RETURNING id')
        conversationId = rows[0].id
        await client.query(
          `INSERT INTO direct_conversation_pairs (conversation_id, user_low, user_high)
           VALUES ($1, LEAST($2::uuid, $3::uuid), GREATEST($2::uuid, $3::uuid))
           ON CONFLICT (user_low, user_high) DO NOTHING`,
          [conversationId, request.userId, parsed.data.recipientId],
        )
        const { rows: actualRows } = await client.query(
          `SELECT conversation_id FROM direct_conversation_pairs
           WHERE user_low = LEAST($1::uuid, $2::uuid) AND user_high = GREATEST($1::uuid, $2::uuid)`,
          [request.userId, parsed.data.recipientId],
        )
        const actualId = actualRows[0].conversation_id
        if (actualId !== conversationId) await client.query('DELETE FROM conversations WHERE id = $1', [conversationId])
        conversationId = actualId
        await client.query(
          `INSERT INTO conversation_members (conversation_id, user_id)
           VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING`,
          [conversationId, request.userId, parsed.data.recipientId],
        )
      }
      await client.query('COMMIT')
      return response.status(200).json({ conversationId })
    } catch (error) {
      await client.query('ROLLBACK')
      return errorResponse(response, error, 'Could not start conversation')
    } finally {
      client.release()
    }
  })

  router.get('/conversations/:id/messages', requireUser, hideAdminConversation, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    if (!id.success) return response.status(400).json({ error: 'Invalid conversation ID' })
    try {
      const { rows: membershipRows } = await pool.query(
        `WITH marked_read AS (
           UPDATE conversation_members member
           SET last_read_at = now()
           WHERE member.conversation_id = $1 AND member.user_id = $2
             AND EXISTS (
               SELECT 1
               FROM messages unread
               WHERE unread.conversation_id = member.conversation_id
                 AND unread.sender_id <> $2
                 AND unread.created_at > COALESCE(member.last_read_at, '-infinity'::timestamptz)
                 AND NOT EXISTS (
                   SELECT 1 FROM message_hidden_for hidden
                   WHERE hidden.message_id = unread.id AND hidden.user_id = $2
                 )
             )
           RETURNING conversation_id
         )
         SELECT 1 FROM conversation_members
         WHERE conversation_id = $1 AND user_id = $2`,
        [id.data, request.userId],
      )
      if (!membershipRows[0]) return response.status(404).json({ error: 'Conversation not found' })
      const { rows } = await pool.query(
        `SELECT m.id, m.sender_id,
                CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.content END AS content,
                m.created_at, m.edited_at, m.deleted_at, m.reply_to_id, m.delivered_at,
                m.message_kind, m.call_media_type, m.call_id,
                recipient.last_read_at AS recipient_read_at,
                CASE
                  WHEN replied.deleted_at IS NOT NULL THEN 'Message deleted'
                  WHEN EXISTS (
                    SELECT 1 FROM message_hidden_for hidden_reply
                    WHERE hidden_reply.message_id = replied.id AND hidden_reply.user_id = $2
                  ) THEN 'Message unavailable'
                  ELSE COALESCE(NULLIF(replied.content, ''), replied_attachment.original_name)
                END AS reply_to_content,
                replied.sender_id AS reply_to_sender_id,
                attachment.id AS attachment_id,
                attachment.original_name AS attachment_name,
                attachment.content_type AS attachment_type,
                attachment.file_size AS attachment_size,
                CASE WHEN attachment.id IS NOT NULL
                  THEN '/api/conversations/' || m.conversation_id::text || '/attachments/' || attachment.id::text
                  ELSE NULL END AS attachment_url
         FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         LEFT JOIN message_attachments attachment ON attachment.message_id = m.id
         LEFT JOIN conversation_members recipient
           ON recipient.conversation_id = m.conversation_id AND recipient.user_id <> m.sender_id
         LEFT JOIN messages replied ON replied.id = m.reply_to_id
         LEFT JOIN message_attachments replied_attachment ON replied_attachment.message_id = replied.id
         WHERE m.conversation_id = $1 AND cm.user_id = $2
           AND NOT EXISTS (
             SELECT 1 FROM message_hidden_for hidden
             WHERE hidden.message_id = m.id AND hidden.user_id = $2
           )
         ORDER BY m.created_at DESC LIMIT 100`,
        [id.data, request.userId],
      )
      return response.json({ messages: rows.reverse() })
    } catch (error) {
      return errorResponse(response, error, 'Could not load messages')
    }
  })

  router.get('/conversations/:id/attachments/:attachmentId', requireUser, hideAdminConversation, async (request, response) => {
    const conversationId = uuidSchema.safeParse(request.params.id)
    const attachmentId = uuidSchema.safeParse(request.params.attachmentId)
    if (!conversationId.success || !attachmentId.success) return response.status(400).json({ error: 'Invalid attachment' })
    try {
      const { rows } = await pool.query(
        `SELECT attachment.storage_key, attachment.original_name, attachment.content_type, attachment.file_size
         FROM message_attachments attachment
         JOIN messages message ON message.id = attachment.message_id
         JOIN conversation_members member ON member.conversation_id = attachment.conversation_id
         WHERE attachment.id = $1 AND attachment.conversation_id = $2
           AND member.user_id = $3 AND message.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM message_hidden_for hidden
             WHERE hidden.message_id = message.id AND hidden.user_id = $3
           )`,
        [attachmentId.data, conversationId.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Attachment not found' })
      const isDocument = rows[0].content_type === 'application/pdf' || rows[0].content_type === docxType
      return streamPrivateFile(response, rows[0], messageFilesDirectory, { attachment: isDocument })
    } catch (error) {
      return errorResponse(response, error, 'Could not load message attachment')
    }
  })

  router.post('/conversations/:id/messages', requireUser, hideAdminConversation, async (request, response) => {
    const id = uuidSchema.safeParse(request.params.id)
    const parsed = z.object({
      content: z.string().trim().max(3000).default(''),
      replyToId: uuidSchema.nullable().optional(),
      attachmentId: uuidSchema.nullable().optional(),
    }).strict().refine((value) => Boolean(value.content || value.attachmentId)).safeParse(request.body)
    if (!id.success || !parsed.success) return response.status(400).json({ error: 'Send a message or attach a file; text must be 3,000 characters or fewer' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      let attachment = null
      if (parsed.data.attachmentId) {
        const { rows: attachmentRows } = await client.query(
          `SELECT id, original_name, content_type, file_size
           FROM message_attachments
           WHERE id = $1 AND conversation_id = $2 AND sender_id = $3 AND message_id IS NULL
           FOR UPDATE`,
          [parsed.data.attachmentId, id.data, request.userId],
        )
        attachment = attachmentRows[0] ?? null
        if (!attachment) {
          await client.query('ROLLBACK')
          return response.status(400).json({ error: 'Attachment is no longer available to send' })
        }
      }
      if (parsed.data.replyToId) {
        const { rows: replyRows } = await client.query(
          `SELECT 1
           FROM messages replied
           JOIN conversation_members member
             ON member.conversation_id = replied.conversation_id AND member.user_id = $3
           WHERE replied.id = $2 AND replied.conversation_id = $1`,
          [id.data, parsed.data.replyToId, request.userId],
        )
        if (!replyRows[0]) {
          await client.query('ROLLBACK')
          return response.status(400).json({ error: 'Reply target must be a message in this conversation' })
        }
      }
      const { rows: recipientRows } = await client.query(
        `SELECT user_id FROM conversation_members
         WHERE conversation_id = $1 AND user_id <> $2`,
        [id.data, request.userId],
      )
      const { rows } = await client.query(
        `INSERT INTO messages (conversation_id, sender_id, content, ciphertext, ciphertext_algorithm, reply_to_id)
         SELECT $1, $2, $3, '', 'PLAINTEXT', $4
         WHERE EXISTS (SELECT 1 FROM direct_conversation_pairs WHERE conversation_id = $1)
           AND EXISTS (SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2)
         RETURNING id, sender_id, content, created_at, edited_at, deleted_at, reply_to_id, delivered_at`,
        [id.data, request.userId, parsed.data.content, parsed.data.replyToId ?? null],
      )
      if (!rows[0]) {
        await client.query('ROLLBACK')
        return response.status(404).json({ error: 'Direct conversation not found' })
      }
      if (attachment) {
        const { rowCount } = await client.query(
          'UPDATE message_attachments SET message_id = $1 WHERE id = $2 AND message_id IS NULL',
          [rows[0].id, attachment.id],
        )
        if (rowCount !== 1) {
          await client.query('ROLLBACK')
          return response.status(400).json({ error: 'Attachment is no longer available to send' })
        }
        rows[0].attachment_id = attachment.id
        rows[0].attachment_name = attachment.original_name
        rows[0].attachment_type = attachment.content_type
        rows[0].attachment_size = attachment.file_size
        rows[0].attachment_url = `/api/conversations/${id.data}/attachments/${attachment.id}`
      }
      await client.query(
        `INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
         SELECT user_id, $2, 'message', 'New message',
                CASE WHEN $3 = '' THEN 'Sent an attachment' ELSE left($3, 120) END,
                'messages', $1
         FROM conversation_members WHERE conversation_id = $1 AND user_id <> $2`,
        [id.data, request.userId, parsed.data.content],
      )
      await client.query('COMMIT')
      const recipientId = recipientRows[0]?.user_id
      if (recipientId) {
        try {
          const recipientSockets = await io.in(`user:${recipientId}`).allSockets()
          if (recipientSockets.size > 0) {
            const { rows: deliveryRows } = await pool.query(
              `UPDATE messages SET delivered_at = COALESCE(delivered_at, now())
               WHERE id = $1 RETURNING delivered_at`,
              [rows[0].id],
            )
            rows[0].delivered_at = deliveryRows[0]?.delivered_at ?? null
          }
        } catch (deliveryError) {
          console.error('Could not update message delivery receipt', deliveryError)
        }
      }
      return response.status(201).json({ message: rows[0] })
    } catch (error) {
      await client.query('ROLLBACK')
      return errorResponse(response, error, 'Could not send message')
    } finally {
      client.release()
    }
  })

  router.patch('/conversations/:id/messages/:messageId', requireUser, hideAdminConversation, async (request, response) => {
    const conversationId = uuidSchema.safeParse(request.params.id)
    const messageId = uuidSchema.safeParse(request.params.messageId)
    const parsed = z.object({ content: z.string().trim().min(1).max(3000) }).strict().safeParse(request.body)
    if (!conversationId.success || !messageId.success || !parsed.success) {
      return response.status(400).json({ error: 'Message must contain 1 to 3,000 characters' })
    }
    try {
      const { rows } = await pool.query(
        `UPDATE messages message
         SET content = $4, edited_at = now()
         WHERE message.id = $1
           AND message.conversation_id = $2
           AND message.sender_id = $3
           AND message.message_kind = 'text'
           AND message.deleted_at IS NULL
           AND message.created_at >= now() - interval '5 minutes'
           AND EXISTS (
             SELECT 1 FROM conversation_members member
             WHERE member.conversation_id = message.conversation_id
               AND member.user_id = $3
           )
         RETURNING message.id, message.sender_id, message.content, message.created_at,
                   message.edited_at, message.deleted_at, message.reply_to_id`,
        [messageId.data, conversationId.data, request.userId, parsed.data.content],
      )
      if (rows[0]) return response.json({ message: rows[0] })
      const { rows: existing } = await pool.query(
        `SELECT message.created_at
         FROM messages message
         JOIN conversation_members member
           ON member.conversation_id = message.conversation_id AND member.user_id = $3
         WHERE message.id = $1 AND message.conversation_id = $2
           AND message.sender_id = $3 AND message.deleted_at IS NULL`,
        [messageId.data, conversationId.data, request.userId],
      )
      if (!existing[0]) return response.status(404).json({ error: 'Message not found' })
      return response.status(409).json({ error: 'Messages can only be edited within 5 minutes of sending' })
    } catch (error) {
      return errorResponse(response, error, 'Could not edit message')
    }
  })

  router.delete('/conversations/:id/messages/:messageId', requireUser, hideAdminConversation, async (request, response) => {
    const conversationId = uuidSchema.safeParse(request.params.id)
    const messageId = uuidSchema.safeParse(request.params.messageId)
    const parsed = z.object({ scope: z.enum(['me', 'everyone']) }).strict().safeParse(request.body)
    if (!conversationId.success || !messageId.success || !parsed.success) return response.status(400).json({ error: 'Choose whether to delete this message for you or everyone' })
    try {
      if (parsed.data.scope === 'me') {
        const { rows } = await pool.query(
          `INSERT INTO message_hidden_for (message_id, user_id)
           SELECT message.id, $3
           FROM messages message
           JOIN conversation_members member
             ON member.conversation_id = message.conversation_id AND member.user_id = $3
           WHERE message.id = $1 AND message.conversation_id = $2
           ON CONFLICT (message_id, user_id) DO NOTHING
           RETURNING message_id`,
          [messageId.data, conversationId.data, request.userId],
        )
        if (rows[0]) return response.json({ deleted: true, scope: 'me' })
        const { rows: visible } = await pool.query(
          `SELECT 1 FROM messages message
           JOIN conversation_members member
             ON member.conversation_id = message.conversation_id AND member.user_id = $3
           WHERE message.id = $1 AND message.conversation_id = $2`,
          [messageId.data, conversationId.data, request.userId],
        )
        if (!visible[0]) return response.status(404).json({ error: 'Message not found' })
        return response.json({ deleted: true, scope: 'me' })
      }

      const { rows } = await pool.query(
        `UPDATE messages message
         SET content = '', deleted_at = now(), edited_at = NULL
         WHERE message.id = $1
           AND message.conversation_id = $2
           AND message.sender_id = $3
           AND message.deleted_at IS NULL
           AND EXISTS (
             SELECT 1 FROM conversation_members member
             WHERE member.conversation_id = message.conversation_id
               AND member.user_id = $3
           )
         RETURNING message.id`,
        [messageId.data, conversationId.data, request.userId],
      )
      if (!rows[0]) return response.status(404).json({ error: 'Message not found' })
      return response.json({ deleted: true, scope: 'everyone' })
    } catch (error) {
      return errorResponse(response, error, 'Could not delete message')
    }
  })

  return router
}
