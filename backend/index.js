import 'dotenv/config'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import rateLimit from 'express-rate-limit'
import { Server } from 'socket.io'
import pg from 'pg'
import { z } from 'zod'
import { pool } from './db.js'
import { createFeatureRouter } from './features.js'

const { Client } = pg
const app = express()
const httpServer = createServer(app)
const uploadsDirectory = fileURLToPath(new URL('./uploads/', import.meta.url))
const io = new Server(httpServer, {
  cors: {
    origin: process.env.APP_ORIGIN ?? 'http://localhost:5173',
    credentials: true,
  },
})
const port = Number(process.env.API_PORT ?? 3001)
const jwtSecret = process.env.SECRET_KEY

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('SECRET_KEY must be set to a random value of at least 32 characters')
}

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  origin: process.env.APP_ORIGIN ?? 'http://localhost:5173',
  credentials: true,
}))
app.use(express.json({
  limit: '100kb',
  verify: (request, _response, buffer) => {
    request.rawBody = Buffer.from(buffer)
  },
}))
app.use(cookieParser())
app.use('/uploads', express.static(uploadsDirectory, { index: false, maxAge: '1d' }))
app.use('/uploads', (_request, response) => response.status(404).json({ error: 'Image not found' }))

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' },
})

const registerSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(10).max(128),
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),
})

const loginSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(1).max(128),
})

const courseQuerySchema = z.object({
  category: z.string().trim().min(1).max(80).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
  offset: z.coerce.number().int().min(0).default(0),
})

function signSession(userId) {
  return jwt.sign({ sub: userId }, jwtSecret, { expiresIn: '2h', issuer: 'skillshare-api', audience: 'skillshare-web' })
}

function setSessionCookie(response, token) {
  response.cookie('skillshare_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 2 * 60 * 60 * 1000,
  })
}

async function requireUser(request, response, next) {
  const token = request.cookies.skillshare_session
  if (!token) return response.status(401).json({ error: 'Sign in required' })
  try {
    const payload = jwt.verify(token, jwtSecret, { issuer: 'skillshare-api', audience: 'skillshare-web' })
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      return response.status(401).json({ error: 'Invalid session' })
    }
    request.userId = payload.sub
    return next()
  } catch {
    return response.status(401).json({ error: 'Session expired. Please sign in again.' })
  }
}

function getOptionalUserId(request) {
  try {
    const payload = jwt.verify(request.cookies.skillshare_session, jwtSecret, {
      issuer: 'skillshare-api',
      audience: 'skillshare-web',
    })
    return typeof payload === 'string' ? null : payload.sub ?? null
  } catch {
    return null
  }
}

function broadcastChange(resource) {
  io.emit('data:changed', { resource, at: new Date().toISOString() })
}

async function listenForDatabaseChanges() {
  while (true) {
    const client = new Client({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
    })
    let reconnect
    client.on('notification', (message) => {
      if (message.channel !== 'skillshare_changes') return
      try {
        const change = JSON.parse(message.payload)
        if (typeof change.resource !== 'string') return
        const event = { resource: change.resource, at: new Date().toISOString() }
        const privateResource = change.resource === 'notifications' || change.resource === 'messages'
        if (!privateResource) broadcastChange(change.resource)
        if (typeof change.userId === 'string') io.to(`user:${change.userId}`).emit('data:changed', event)
        if (Array.isArray(change.userIds)) {
          for (const userId of change.userIds) {
            if (typeof userId === 'string') io.to(`user:${userId}`).emit('data:changed', event)
          }
        }
      } catch (error) {
        console.error('Could not decode PostgreSQL change notification', error)
      }
    })
    client.on('error', (error) => {
      console.error('PostgreSQL realtime listener error', error)
      reconnect?.()
    })
    try {
      await client.connect()
      await client.query('LISTEN skillshare_changes')
      console.log('Listening for PostgreSQL change notifications')
      await new Promise((resolve) => {
        reconnect = resolve
        client.once('end', resolve)
      })
    } catch (error) {
      console.error('Could not start PostgreSQL realtime listener', error)
    } finally {
      await client.end().catch((error) => console.error('Could not close realtime database connection', error))
    }
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
}

io.use((socket, next) => {
  const sessionCookie = socket.handshake.headers.cookie
    ?.split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith('skillshare_session='))
  if (!sessionCookie) return next()
  try {
    const token = decodeURIComponent(sessionCookie.slice('skillshare_session='.length))
    const payload = jwt.verify(token, jwtSecret, { issuer: 'skillshare-api', audience: 'skillshare-web' })
    if (typeof payload !== 'string' && typeof payload.sub === 'string') {
      socket.data.userId = payload.sub
      socket.data.sessionExpiresAt = payload.exp
    }
  } catch {
    socket.data.userId = null
  }
  return next()
})

const activeCalls = new Map()
const activeCallByUser = new Map()

async function recordMissedCall(call) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const label = call.mediaType === 'video' ? 'Missed video call' : 'Missed voice call'
    const { rows } = await client.query(
      `INSERT INTO messages (
         conversation_id, sender_id, content, ciphertext, ciphertext_algorithm,
         message_kind, call_media_type, call_id
       )
       SELECT $1, $2, $3, '', 'PLAINTEXT', 'missed_call', $4, $5
       WHERE EXISTS (
         SELECT 1 FROM direct_conversation_pairs WHERE conversation_id = $1
       )
       AND EXISTS (
         SELECT 1 FROM conversation_members
         WHERE conversation_id = $1 AND user_id = $2
       )
       AND EXISTS (
         SELECT 1 FROM conversation_members
         WHERE conversation_id = $1 AND user_id = $6
       )
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [call.conversationId, call.callerId, label, call.mediaType, call.callId, call.calleeId],
    )
    if (!rows[0]) {
      await client.query('COMMIT')
      return false
    }
    await client.query(
      `INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
       VALUES ($1, $2, 'message', 'Missed call', $3, 'messages', $4)`,
      [call.calleeId, call.callerId, label, call.conversationId],
    )
    await client.query('COMMIT')
    return true
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

function finishCall(callId, reason) {
  const call = activeCalls.get(callId)
  if (!call) return
  clearTimeout(call.timeout)
  activeCalls.delete(callId)
  if (activeCallByUser.get(call.callerId) === callId) activeCallByUser.delete(call.callerId)
  if (activeCallByUser.get(call.calleeId) === callId) activeCallByUser.delete(call.calleeId)
  const event = { callId, reason }
  if (reason === 'missed') {
    void recordMissedCall(call).then(() => {
      io.to(`user:${call.callerId}`).emit('call:ended', event)
      io.to(`user:${call.calleeId}`).emit('call:ended', event)
    }).catch((error) => {
      console.error('Could not save missed call', error)
      const failure = { callId, message: 'Could not save missed call history.' }
      io.to(`user:${call.callerId}`).emit('call:error', failure)
      io.to(`user:${call.calleeId}`).emit('call:error', failure)
    })
    return
  }
  io.to(`user:${call.callerId}`).emit('call:ended', event)
  io.to(`user:${call.calleeId}`).emit('call:ended', event)
}

io.on('connection', (socket) => {
  if (socket.data.userId) {
    socket.join(`user:${socket.data.userId}`)
    void pool.query(
      `UPDATE messages message
       SET delivered_at = now()
       FROM conversation_members member
       WHERE member.user_id = $1
         AND member.conversation_id = message.conversation_id
         AND message.sender_id <> $1
         AND message.delivered_at IS NULL`,
      [socket.data.userId],
    ).catch((error) => console.error('Could not mark incoming messages delivered', error))
    if (typeof socket.data.sessionExpiresAt === 'number') {
      const sessionTimer = setTimeout(
        () => socket.disconnect(true),
        Math.max(0, socket.data.sessionExpiresAt * 1000 - Date.now()),
      )
      socket.once('disconnect', () => clearTimeout(sessionTimer))
    }
  }
  const authenticatedUserId = socket.data.userId
  socket.on('call:invite', async (payload) => {
    const parsed = z.object({
      callId: z.string().uuid(),
      conversationId: z.string().uuid(),
      recipientId: z.string().uuid(),
      mediaType: z.enum(['audio', 'video']),
      offer: z.object({ type: z.literal('offer'), sdp: z.string().min(1).max(200000) }).strict(),
    }).strict().safeParse(payload)
    if (!authenticatedUserId) {
      socket.emit('call:error', { callId: parsed.success ? parsed.data.callId : null, message: 'Sign in to make a call.' })
      return
    }
    if (!parsed.success || parsed.data.recipientId === authenticatedUserId) {
      socket.emit('call:error', { callId: parsed.success ? parsed.data.callId : null, message: 'Invalid call request.' })
      return
    }
    const { callId, conversationId, recipientId, mediaType, offer } = parsed.data
    if (activeCallByUser.has(authenticatedUserId) || activeCallByUser.has(recipientId)) {
      socket.emit('call:error', { callId, message: 'One of you is already on a call.' })
      return
    }
    try {
      const { rows } = await pool.query(
        `SELECT caller.username, caller.full_name, caller.avatar_url
         FROM direct_conversation_pairs pair
         JOIN profiles caller ON caller.user_id = $2 AND caller.role <> 'admin'
         JOIN profiles callee ON callee.user_id = $3 AND callee.role <> 'admin'
         WHERE pair.conversation_id = $1
           AND pair.user_low = LEAST($2::uuid, $3::uuid)
           AND pair.user_high = GREATEST($2::uuid, $3::uuid)`,
        [conversationId, authenticatedUserId, recipientId],
      )
      if (!rows[0]) {
        socket.emit('call:error', { callId, message: 'Calls are only available between people in a direct conversation.' })
        return
      }
      const call = {
        callId,
        callerId: authenticatedUserId,
        calleeId: recipientId,
        conversationId,
        mediaType,
        status: 'ringing',
        timeout: null,
      }
      if (!io.sockets.adapter.rooms.get(`user:${recipientId}`)?.size) {
        try {
          await recordMissedCall(call)
          socket.emit('call:ended', { callId, reason: 'missed' })
        } catch (error) {
          console.error('Could not save missed call', error)
          socket.emit('call:error', { callId, message: 'Could not save missed call history.' })
        }
        return
      }
      if (activeCallByUser.has(authenticatedUserId) || activeCallByUser.has(recipientId)) {
        socket.emit('call:error', { callId, message: 'One of you is already on a call.' })
        return
      }
      activeCalls.set(callId, call)
      activeCallByUser.set(authenticatedUserId, callId)
      activeCallByUser.set(recipientId, callId)
      call.timeout = setTimeout(() => finishCall(callId, 'missed'), 45000)
      io.to(`user:${recipientId}`).emit('call:incoming', {
        callId,
        conversationId,
        mediaType,
        fromUserId: authenticatedUserId,
        fromName: rows[0].full_name,
        fromUsername: rows[0].username,
        fromAvatar: rows[0].avatar_url,
        offer,
      })
      socket.emit('call:ringing', { callId })
    } catch (error) {
      console.error('Could not start call', error)
      socket.emit('call:error', { callId, message: 'Could not start the call.' })
    }
  })

  socket.on('call:accept', async (payload) => {
    const parsed = z.object({
      callId: z.string().uuid(),
      answer: z.object({ type: z.literal('answer'), sdp: z.string().min(1).max(200000) }).strict(),
    }).strict().safeParse(payload)
    if (!authenticatedUserId || !parsed.success) {
      socket.emit('call:error', { callId: null, message: 'Invalid call response.' })
      return
    }
    const call = activeCalls.get(parsed.data.callId)
    if (!call || call.calleeId !== authenticatedUserId || call.status !== 'ringing') {
      socket.emit('call:error', { callId: parsed.data.callId, message: 'This call is no longer available.' })
      return
    }
    clearTimeout(call.timeout)
    call.status = 'connecting'
    io.to(`user:${call.callerId}`).emit('call:accepted', { callId: call.callId, answer: parsed.data.answer })
  })

  socket.on('call:ice', (payload) => {
    const parsed = z.object({
      callId: z.string().uuid(),
      candidate: z.object({
        candidate: z.string().max(8192),
        sdpMid: z.string().nullable().optional(),
        sdpMLineIndex: z.number().int().nullable().optional(),
        usernameFragment: z.string().nullable().optional(),
      }).strict(),
    }).strict().safeParse(payload)
    if (!authenticatedUserId || !parsed.success) return
    const call = activeCalls.get(parsed.data.callId)
    if (!call || ![call.callerId, call.calleeId].includes(authenticatedUserId)) return
    const recipientId = authenticatedUserId === call.callerId ? call.calleeId : call.callerId
    io.to(`user:${recipientId}`).emit('call:ice', parsed.data)
  })

  socket.on('call:end', (payload) => {
    const parsed = z.object({ callId: z.string().uuid() }).strict().safeParse(payload)
    if (!authenticatedUserId || !parsed.success) return
    const call = activeCalls.get(parsed.data.callId)
    if (!call || ![call.callerId, call.calleeId].includes(authenticatedUserId)) return
    const reason = call.status === 'ringing'
      ? authenticatedUserId === call.calleeId ? 'declined' : 'cancelled'
      : 'ended'
    finishCall(call.callId, reason)
  })

  socket.on('disconnect', () => {
    if (!authenticatedUserId) return
    for (const [callId, call] of activeCalls) {
      if (call.callerId === authenticatedUserId || call.calleeId === authenticatedUserId) {
        finishCall(callId, call.status === 'ringing' ? 'missed' : 'disconnected')
      }
    }
  })
  socket.emit('realtime:ready', { connected: true })
})

app.use('/api', createFeatureRouter({ requireUser, getOptionalUserId, io }))

app.get('/api/health', async (_request, response) => {
  try {
    await pool.query('SELECT 1')
    return response.json({ status: 'ok', database: 'connected' })
  } catch (error) {
    console.error('Health check could not reach PostgreSQL', error)
    return response.status(503).json({ status: 'error', database: 'unavailable' })
  }
})

app.post('/api/auth/register', authLimiter, async (request, response) => {
  const parsed = registerSchema.safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'Invalid registration details', details: parsed.error.flatten().fieldErrors })
  const { email, password, fullName, username } = parsed.data
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const passwordHash = await bcrypt.hash(password, 12)
    const { rows } = await client.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, passwordHash],
    )
    const userId = rows[0].id
    const { rows: profileRows } = await client.query(
      'INSERT INTO profiles (user_id, username, full_name) VALUES ($1, $2, $3) RETURNING user_id, username, full_name, avatar_url, bio, headline, role, xp, level, streak, daily_goal_minutes',
      [userId, username, fullName],
    )
    await client.query('COMMIT')
    setSessionCookie(response, signSession(userId))
    return response.status(201).json({
      user: {
        id: userId,
        email,
        username: profileRows[0].username,
        full_name: profileRows[0].full_name,
        avatar_url: profileRows[0].avatar_url,
        role: profileRows[0].role,
        xp: profileRows[0].xp,
        level: profileRows[0].level,
        streak: profileRows[0].streak,
      },
    })
  } catch (error) {
    await client.query('ROLLBACK')
    if (error.code === '23505') return response.status(409).json({ error: 'That email or username is already registered' })
    console.error('Registration failed', error)
    return response.status(500).json({ error: 'Could not create account' })
  } finally {
    client.release()
  }
})

app.post('/api/auth/login', authLimiter, async (request, response) => {
  const parsed = loginSchema.safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'Invalid email or password' })
  try {
    const { email, password } = parsed.data
    const { rows } = await pool.query(
      `SELECT u.id, u.email, u.password_hash,
              p.user_id, p.username, p.full_name, p.avatar_url, p.bio, p.headline,
              p.role, p.xp, p.level, p.streak, p.daily_goal_minutes
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.email = $1`,
      [email],
    )
    const user = rows[0]
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return response.status(401).json({ error: 'Invalid email or password' })
    }
    setSessionCookie(response, signSession(user.id))
    const { password_hash: _passwordHash, ...safeUser } = user
    return response.json({ user: safeUser })
  } catch (error) {
    console.error('Login failed', error)
    return response.status(500).json({ error: 'Could not sign in' })
  }
})

app.post('/api/auth/logout', (_request, response) => {
  response.clearCookie('skillshare_session', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })
  return response.status(204).end()
})

app.get('/api/auth/me', async (request, response) => {
  const userId = getOptionalUserId(request)
  if (!userId) return response.json({ user: null })
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.email, p.username, p.full_name, p.avatar_url, p.bio, p.headline,
              p.role, p.xp, p.level, p.streak, p.daily_goal_minutes
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`,
      [userId],
    )
    if (!rows[0]) return response.status(401).json({ error: 'Account no longer exists' })
    return response.json({ user: rows[0] })
  } catch (error) {
    console.error('Could not load profile', error)
    return response.status(500).json({ error: 'Could not load profile' })
  }
})

app.get('/api/me/dashboard', requireUser, async (request, response) => {
  try {
    const [profileResult, activityResult, badgeResult] = await Promise.all([
      pool.query(
      `SELECT p.xp, p.level, p.streak, p.daily_goal_minutes,
         count(DISTINCT e.course_id)::int AS enrolled_courses,
         count(DISTINCT e.course_id) FILTER (WHERE e.completed_at IS NOT NULL)::int AS completed_courses
       FROM profiles p
       LEFT JOIN course_enrollments e ON e.user_id = p.user_id
       WHERE p.user_id = $1
       GROUP BY p.user_id`,
      [request.userId],
      ),
      pool.query(
        `SELECT to_char(days.day, 'Dy') AS label,
                COALESCE(sum(l.duration_minutes), 0)::int AS minutes
         FROM generate_series(
           date_trunc('day', now()) - interval '6 days',
           date_trunc('day', now()),
           interval '1 day'
         ) AS days(day)
         LEFT JOIN lesson_progress lp
           ON lp.user_id = $1 AND lp.completed = true
           AND lp.completed_at >= days.day
           AND lp.completed_at < days.day + interval '1 day'
         LEFT JOIN lessons l ON l.id = lp.lesson_id
         GROUP BY days.day ORDER BY days.day`,
        [request.userId],
      ),
      pool.query(
        `SELECT b.id, b.name, b.description, b.icon_url, pb.earned_at
         FROM profile_badges pb
         JOIN badges b ON b.id = pb.badge_id
         WHERE pb.profile_id = $1
         ORDER BY pb.earned_at DESC LIMIT 3`,
        [request.userId],
      ),
    ])
    const minutesThisWeek = activityResult.rows.reduce((total, day) => total + day.minutes, 0)
    const minutesToday = activityResult.rows.at(-1)?.minutes ?? 0
    return response.json({
      dashboard: profileResult.rows[0]
        ? { ...profileResult.rows[0], minutes_this_week: minutesThisWeek, minutes_today: minutesToday }
        : null,
      weeklyActivity: activityResult.rows,
      badges: badgeResult.rows,
    })
  } catch (error) {
    console.error('Could not load dashboard', error)
    return response.status(500).json({ error: 'Could not load dashboard' })
  }
})

app.get('/api/communities', async (request, response) => {
  const userId = getOptionalUserId(request)
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.owner_id, c.name, c.slug, c.description, c.logo_url, c.cover_url,
              CASE WHEN c.privacy = 'public' THEN 'public' ELSE 'private' END AS privacy,
              c.posts_require_approval,
              count(DISTINCT cm.user_id)::int AS member_count,
              COALESCE(bool_or(cm.user_id = $1::uuid), false) AS is_member,
              COALESCE(bool_or(cm.user_id = $1::uuid AND cm.role IN ('owner', 'admin', 'moderator')), false) AS can_moderate
       FROM communities c
       LEFT JOIN community_members cm ON cm.community_id = c.id
         AND EXISTS (SELECT 1 FROM profiles visible_member
           WHERE visible_member.user_id = cm.user_id AND visible_member.role <> 'admin')
       WHERE c.privacy IN ('public', 'private', 'restricted')
         AND EXISTS (SELECT 1 FROM profiles visible_owner
           WHERE visible_owner.user_id = c.owner_id AND visible_owner.role <> 'admin')
       GROUP BY c.id
       ORDER BY member_count DESC, c.created_at DESC
       LIMIT 50`,
      [userId],
    )
    return response.json({ communities: rows })
  } catch (error) {
    console.error('Could not load communities', error)
    return response.status(500).json({ error: 'Could not load communities' })
  }
})

app.get('/api/posts', async (request, response) => {
  const userId = getOptionalUserId(request)
  try {
    const { rows } = await pool.query(
      `SELECT p.id, p.content, p.media_urls, p.created_at,
              pr.username AS author_username, pr.full_name AS author_name, pr.avatar_url AS author_avatar,
              count(DISTINCT r.user_id)::int AS reaction_count,
              COALESCE(bool_or(r.user_id = $1::uuid), false) AS is_liked
       FROM posts p
       JOIN profiles pr ON pr.user_id = p.author_id
       LEFT JOIN communities c ON c.id = p.community_id
       LEFT JOIN post_reactions r ON r.post_id = p.id
         AND NOT EXISTS (
           SELECT 1 FROM profiles reacting
           WHERE reacting.user_id = r.user_id AND reacting.role = 'admin'
         )
       WHERE p.moderation_status = 'approved'
         AND pr.role <> 'admin'
         AND (p.community_id IS NULL OR c.privacy = 'public'
           OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = $1::uuid))
       GROUP BY p.id, pr.username, pr.full_name, pr.avatar_url
       ORDER BY p.created_at DESC
       LIMIT 30`,
      [userId],
    )
    return response.json({ posts: rows })
  } catch (error) {
    console.error('Could not load posts', error)
    return response.status(500).json({ error: 'Could not load posts' })
  }
})

app.post('/api/posts', requireUser, async (request, response) => {
  const parsed = z.object({
    content: z.string().trim().min(1).max(10000),
    communityId: z.string().uuid().optional(),
  }).safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'Post content is required and must be under 10,000 characters' })
  try {
    const { rows } = await pool.query(
      `INSERT INTO posts (author_id, community_id, content, moderation_status)
       SELECT $1, selected.community_id, $3,
              CASE WHEN c.posts_require_approval THEN 'pending' ELSE 'approved' END
       FROM (SELECT $2::uuid AS community_id) selected
       LEFT JOIN communities c ON c.id = selected.community_id
       WHERE selected.community_id IS NULL OR EXISTS (
         SELECT 1 FROM community_members WHERE community_id = selected.community_id AND user_id = $1
       )
       RETURNING id, content, media_urls, created_at, moderation_status`,
      [request.userId, parsed.data.communityId ?? null, parsed.data.content],
    )
    if (!rows[0]) return response.status(403).json({ error: 'Join the community before posting there' })
    return response.status(201).json({ post: rows[0] })
  } catch (error) {
    console.error('Could not create post', error)
    return response.status(500).json({ error: 'Could not create post' })
  }
})

app.post('/api/posts/:id/reaction', requireUser, async (request, response) => {
  const postId = z.string().uuid().safeParse(request.params.id)
  if (!postId.success) return response.status(400).json({ error: 'Invalid post ID' })
  try {
    const { rows } = await pool.query(
      `INSERT INTO post_reactions (post_id, user_id, reaction)
       SELECT post.id, $2, 'like'
       FROM posts post LEFT JOIN communities community ON community.id = post.community_id
       WHERE post.id = $1 AND post.moderation_status = 'approved'
         AND (community.id IS NULL OR community.privacy = 'public'
           OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = community.id AND cm.user_id = $2))
       ON CONFLICT (post_id, user_id) DO NOTHING
       RETURNING post_id`,
      [postId.data, request.userId],
    )
    if (!rows[0]) return response.status(404).json({ error: 'Post not found or already liked' })
    return response.status(201).json({ liked: true })
  } catch (error) {
    console.error('Could not react to post', error)
    return response.status(500).json({ error: 'Could not like post' })
  }
})

app.delete('/api/posts/:id/reaction', requireUser, async (request, response) => {
  const postId = z.string().uuid().safeParse(request.params.id)
  if (!postId.success) return response.status(400).json({ error: 'Invalid post ID' })
  try {
    await pool.query(
      `DELETE FROM post_reactions
       WHERE post_id = $1 AND user_id = $2 AND EXISTS (
         SELECT 1 FROM posts post LEFT JOIN communities community ON community.id = post.community_id
         WHERE post.id = $1 AND (community.id IS NULL OR community.privacy = 'public'
           OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = community.id AND cm.user_id = $2))
       )`,
      [postId.data, request.userId],
    )
    return response.status(204).end()
  } catch (error) {
    console.error('Could not remove post reaction', error)
    return response.status(500).json({ error: 'Could not unlike post' })
  }
})

app.post('/api/people/:id/follow', requireUser, async (request, response) => {
  const personId = z.string().uuid().safeParse(request.params.id)
  if (!personId.success) return response.status(400).json({ error: 'Invalid profile ID' })
  try {
    const { rows } = await pool.query(
      `INSERT INTO follows (follower_id, following_id)
       SELECT $1, user_id FROM profiles
       WHERE user_id = $2 AND user_id <> $1 AND role <> 'admin'
       ON CONFLICT DO NOTHING
       RETURNING following_id`,
      [request.userId, personId.data],
    )
    if (!rows[0]) return response.status(404).json({ error: 'Profile not found or already followed' })
    return response.status(201).json({ following: true })
  } catch (error) {
    console.error('Could not follow profile', error)
    return response.status(500).json({ error: 'Could not follow profile' })
  }
})

app.delete('/api/people/:id/follow', requireUser, async (request, response) => {
  const personId = z.string().uuid().safeParse(request.params.id)
  if (!personId.success) return response.status(400).json({ error: 'Invalid profile ID' })
  try {
    await pool.query(
      `DELETE FROM follows WHERE follower_id = $1 AND following_id = $2
       AND EXISTS (SELECT 1 FROM profiles WHERE user_id = $2 AND role <> 'admin')`,
      [request.userId, personId.data],
    )
    return response.status(204).end()
  } catch (error) {
    console.error('Could not unfollow profile', error)
    return response.status(500).json({ error: 'Could not unfollow profile' })
  }
})

app.get('/api/courses', async (request, response) => {
  const parsed = courseQuerySchema.safeParse(request.query)
  if (!parsed.success) return response.status(400).json({ error: 'Invalid course filters' })
  const { category, level, limit, offset } = parsed.data
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.title, c.slug, c.description, c.cover_url, c.category, c.level,
              c.estimated_minutes, c.is_free, c.price_cents, c.created_at,
              p.username AS creator_username, p.full_name AS creator_name, p.avatar_url AS creator_avatar,
              count(DISTINCT l.id)::int AS lesson_count,
              count(DISTINCT e.user_id)::int AS enrollment_count
       FROM courses c
       JOIN profiles p ON p.user_id = c.creator_id
       LEFT JOIN course_modules m ON m.course_id = c.id
       LEFT JOIN lessons l ON l.module_id = m.id
       LEFT JOIN course_enrollments e ON e.course_id = c.id
       WHERE c.status = 'published'
         AND p.role <> 'admin'
         AND ($1::text IS NULL OR c.category = $1)
         AND ($2::text IS NULL OR c.level = $2)
       GROUP BY c.id, p.username, p.full_name, p.avatar_url
       ORDER BY enrollment_count DESC, c.created_at DESC
       LIMIT $3 OFFSET $4`,
      [category ?? null, level ?? null, limit, offset],
    )
    return response.json({ courses: rows })
  } catch (error) {
    console.error('Could not load courses', error)
    return response.status(500).json({ error: 'Could not load courses' })
  }
})

app.get('/api/courses/:slug', async (request, response) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.title, c.slug, c.description, c.cover_url, c.category, c.level,
              c.estimated_minutes, c.is_free, c.price_cents,
              p.username AS creator_username, p.full_name AS creator_name, p.avatar_url AS creator_avatar
       FROM courses c JOIN profiles p ON p.user_id = c.creator_id
       WHERE c.slug = $1 AND c.status = 'published' AND p.role <> 'admin'`,
      [request.params.slug],
    )
    if (!rows[0]) return response.status(404).json({ error: 'Course not found' })
    const course = rows[0]
    const { rows: modules } = await pool.query(
      `SELECT m.id, m.title, m.sort_order,
              COALESCE(json_agg(json_build_object(
                'id', l.id, 'title', l.title, 'contentType', l.content_type,
                'durationMinutes', l.duration_minutes, 'sortOrder', l.sort_order
              ) ORDER BY l.sort_order) FILTER (WHERE l.id IS NOT NULL), '[]'::json) AS lessons
       FROM course_modules m LEFT JOIN lessons l ON l.module_id = m.id
       WHERE m.course_id = $1 GROUP BY m.id ORDER BY m.sort_order`,
      [course.id],
    )
    return response.json({ course: { ...course, modules } })
  } catch (error) {
    console.error('Could not load course details', error)
    return response.status(500).json({ error: 'Could not load course' })
  }
})

app.post('/api/courses/:id/enroll', requireUser, async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id)
  if (!id.success) return response.status(400).json({ error: 'Invalid course ID' })
  try {
    const { rows } = await pool.query(
      `INSERT INTO course_enrollments (course_id, user_id)
       SELECT course.id, $2 FROM courses course
       JOIN profiles creator ON creator.user_id = course.creator_id AND creator.role <> 'admin'
       WHERE course.id = $1 AND course.status = 'published' AND course.is_free = true
       ON CONFLICT (course_id, user_id) DO UPDATE SET course_id = EXCLUDED.course_id
       RETURNING course_id, user_id, progress_percent, last_lesson_id, completed_at, created_at`,
      [id.data, request.userId],
    )
    if (!rows[0]) return response.status(404).json({ error: 'Published course not found' })
    return response.status(201).json({ enrollment: rows[0] })
  } catch (error) {
    console.error('Course enrollment failed', error)
    return response.status(500).json({ error: 'Could not enroll in course' })
  }
})

app.get('/api/me/enrollments', requireUser, async (request, response) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.title, c.slug, c.cover_url, c.category, c.level, c.estimated_minutes,
              p.full_name AS creator_name,
              (SELECT count(*)::int
               FROM course_modules cm JOIN lessons l ON l.module_id = cm.id
               WHERE cm.course_id = c.id) AS lesson_count,
              e.progress_percent, e.last_lesson_id, e.completed_at, e.created_at AS enrolled_at
       FROM course_enrollments e JOIN courses c ON c.id = e.course_id
       JOIN profiles p ON p.user_id = c.creator_id
       WHERE e.user_id = $1 AND p.role <> 'admin' ORDER BY e.created_at DESC`,
      [request.userId],
    )
    return response.json({ enrollments: rows })
  } catch (error) {
    console.error('Could not load enrollments', error)
    return response.status(500).json({ error: 'Could not load enrollments' })
  }
})

app.post('/api/communities/:id/join', requireUser, async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id)
  if (!id.success) return response.status(400).json({ error: 'Invalid community ID' })
  try {
    const { rows } = await pool.query(
      `INSERT INTO community_members (community_id, user_id)
       SELECT id, $2 FROM communities
       WHERE id = $1 AND privacy IN ('public', 'private', 'restricted')
         AND EXISTS (
           SELECT 1 FROM profiles owner
           WHERE owner.user_id = communities.owner_id AND owner.role <> 'admin'
         )
       ON CONFLICT (community_id, user_id) DO UPDATE SET community_id = EXCLUDED.community_id
       RETURNING community_id, user_id, joined_at`,
      [id.data, request.userId],
    )
    if (!rows[0]) return response.status(404).json({ error: 'Community not found' })
    return response.status(201).json({ membership: rows[0] })
  } catch (error) {
    console.error('Community join failed', error)
    return response.status(500).json({ error: 'Could not join community' })
  }
})

app.delete('/api/communities/:id/join', requireUser, async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id)
  if (!id.success) return response.status(400).json({ error: 'Invalid community ID' })
  try {
    const { rows } = await pool.query(
      `DELETE FROM community_members
       WHERE community_id = $1 AND user_id = $2 AND role <> 'owner'
       RETURNING community_id`,
      [id.data, request.userId],
    )
    if (!rows[0]) {
      const { rows: ownerRows } = await pool.query(
        'SELECT 1 FROM community_members WHERE community_id = $1 AND user_id = $2 AND role = $3',
        [id.data, request.userId, 'owner'],
      )
      if (ownerRows[0]) return response.status(409).json({ error: 'Community owners must delete or transfer the community before leaving' })
    }
    return response.status(204).end()
  } catch (error) {
    console.error('Community leave failed', error)
    return response.status(500).json({ error: 'Could not leave community' })
  }
})

app.use((error, _request, response, _next) => {
  if (error?.type === 'entity.parse.failed') {
    return response.status(400).json({ error: 'Request body must be valid JSON' })
  }
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ error: 'Image must be 5 MB or smaller' })
  }
  console.error('Unhandled API error', error)
  return response.status(500).json({ error: 'Unexpected server error' })
})

httpServer.listen(port, () => {
  console.log(`SkillShare API listening on http://localhost:${port}`)
})
void listenForDatabaseChanges()
