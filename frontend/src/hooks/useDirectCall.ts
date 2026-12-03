import { useCallback, useEffect, useRef, useState } from 'react'
import { realtime } from '../services/realtime'

export type CallMediaType = 'audio' | 'video'
export type CallStatus = 'preparing' | 'incoming' | 'outgoing' | 'connecting' | 'active'

export type DirectCall = {
  callId: string
  conversationId: string
  peerId: string
  peerName: string
  peerAvatar: string | null
  mediaType: CallMediaType
  direction: 'incoming' | 'outgoing'
  status: CallStatus
  offer?: RTCSessionDescriptionInit
}

type SignalDescription = { type: 'offer' | 'answer'; sdp: string }
type SignalCandidate = RTCIceCandidateInit

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

async function requestCallMedia(mediaType: CallMediaType) {
  if (!window.isSecureContext) {
    throw new Error('Calls need a secure HTTPS address. If you opened SkillShare inside another app, open it in Safari or Chrome and try again.')
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    throw new Error('This browser does not support WebRTC calls. Open SkillShare in an up-to-date Safari or Chrome browser.')
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true, video: mediaType === 'video' })
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        throw new Error('Allow microphone and camera access in your browser and device settings. If SkillShare is open inside another app, open it in Safari or Chrome and try again.')
      }
      if (error.name === 'NotFoundError') {
        throw new Error(mediaType === 'video' ? 'No microphone or camera was found on this device.' : 'No microphone was found on this device.')
      }
      if (error.name === 'NotReadableError') {
        throw new Error('Your microphone or camera is being used by another app. Close it and try again.')
      }
    }
    throw error
  }
}

export function useDirectCall(userId: string | null) {
  const [call, setCall] = useState<DirectCall | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [callError, setCallError] = useState('')
  const [muted, setMuted] = useState(false)
  const [cameraEnabled, setCameraEnabled] = useState(true)
  const callRef = useRef<DirectCall | null>(null)
  const previousUserId = useRef(userId)
  const peerRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const remoteStreamRef = useRef<MediaStream | null>(null)
  const pendingCandidates = useRef<SignalCandidate[]>([])
  const pendingLocalCandidates = useRef<SignalCandidate[]>([])
  const signalingReady = useRef(false)

  const setCurrentCall = useCallback((next: DirectCall | null) => {
    callRef.current = next
    setCall(next)
  }, [])
  const isCurrentCall = useCallback((callId: string) => callRef.current?.callId === callId, [])

  const closeMedia = useCallback(() => {
    const peer = peerRef.current
    if (peer) {
      peer.onicecandidate = null
      peer.ontrack = null
      peer.onconnectionstatechange = null
      peer.close()
      peerRef.current = null
    }
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop())
    remoteStreamRef.current = null
    pendingCandidates.current = []
    pendingLocalCandidates.current = []
    signalingReady.current = false
    setLocalStream(null)
    setRemoteStream(null)
    setMuted(false)
    setCameraEnabled(true)
  }, [])

  const finishCall = useCallback((notice = '', notifyPeer = false) => {
    const active = callRef.current
    if (notifyPeer && active) realtime.emit('call:end', { callId: active.callId })
    closeMedia()
    setCurrentCall(null)
    setCallError(notice)
  }, [closeMedia, setCurrentCall])

  useEffect(() => {
    if (previousUserId.current !== userId) {
      previousUserId.current = userId
      if (callRef.current) finishCall('', true)
    }
  }, [finishCall, userId])

  const addPendingCandidates = useCallback(async (peer: RTCPeerConnection) => {
    const candidates = pendingCandidates.current.splice(0)
    for (const candidate of candidates) await peer.addIceCandidate(candidate)
  }, [])

  const createPeer = useCallback((session: DirectCall) => {
    const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    peerRef.current = peer
    peer.onicecandidate = (event) => {
      if (event.candidate) {
        const candidate = event.candidate.toJSON()
        if (session.direction === 'outgoing' && !signalingReady.current) pendingLocalCandidates.current.push(candidate)
        else realtime.emit('call:ice', { callId: session.callId, candidate })
      }
    }

    peer.ontrack = (event) => {
      let stream = event.streams[0]
      if (!stream) {
        stream = remoteStreamRef.current ?? new MediaStream()
        if (!stream.getTracks().some((track) => track.id === event.track.id)) stream.addTrack(event.track)
      }
      remoteStreamRef.current = stream
      setRemoteStream(stream)
    }
    peer.onconnectionstatechange = () => {
      const current = callRef.current
      if (!current || current.callId !== session.callId) return
      if (peer.connectionState === 'connected') {
        setCurrentCall({ ...current, status: 'active' })
      } else if (peer.connectionState === 'failed') {
        finishCall('The call could not connect. Try another network.', true)
      }
    }
    return peer
  }, [finishCall, setCurrentCall])

  const startCall = useCallback(async (
    conversationId: string,
    peerId: string,
    peerName: string,
    peerAvatar: string | null,
    mediaType: CallMediaType,
  ) => {
    if (!userId || callRef.current) return
    const callId = crypto.randomUUID()
    const session: DirectCall = {
      callId, conversationId, peerId, peerName, peerAvatar, mediaType, direction: 'outgoing', status: 'preparing',
    }
    setCallError('')
    setCurrentCall(session)
    try {
      if (!realtime.connected) throw new Error('Call service is not connected. Please try again.')
      const stream = await requestCallMedia(mediaType)
      if (!isCurrentCall(callId)) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      localStreamRef.current = stream
      setLocalStream(stream)
      const peer = createPeer(session)
      stream.getTracks().forEach((track) => peer.addTrack(track, stream))
      const offer = await peer.createOffer()
      await peer.setLocalDescription(offer)
      const localDescription = peer.localDescription
      if (!localDescription?.sdp) throw new Error('Could not create a call offer.')
      setCurrentCall({ ...session, status: 'outgoing' })
      realtime.emit('call:invite', {
        callId,
        conversationId,
        recipientId: peerId,
        mediaType,
        offer: { type: 'offer', sdp: localDescription.sdp },
      })
      signalingReady.current = true
      for (const candidate of pendingLocalCandidates.current.splice(0)) {
        realtime.emit('call:ice', { callId, candidate })
      }
    } catch (error) {
      if (isCurrentCall(callId)) finishCall(errorText(error, 'Could not start the call.'))
    }
  }, [createPeer, finishCall, isCurrentCall, setCurrentCall, userId])

  const answerCall = useCallback(async () => {
    const session = callRef.current
    if (!session || session.direction !== 'incoming' || !session.offer) return
    setCallError('')
    setCurrentCall({ ...session, status: 'connecting' })
    try {
      const stream = await requestCallMedia(session.mediaType)
      if (!isCurrentCall(session.callId)) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      localStreamRef.current = stream
      setLocalStream(stream)
      const peer = createPeer(session)
      stream.getTracks().forEach((track) => peer.addTrack(track, stream))
      await peer.setRemoteDescription(session.offer)
      await addPendingCandidates(peer)
      const answer = await peer.createAnswer()
      await peer.setLocalDescription(answer)
      const localDescription = peer.localDescription
      if (!localDescription?.sdp) throw new Error('Could not create a call answer.')
      realtime.emit('call:accept', {
        callId: session.callId,
        answer: { type: 'answer', sdp: localDescription.sdp },
      })
    } catch (error) {
      finishCall(errorText(error, 'Could not answer the call.'), true)
    }
  }, [addPendingCandidates, createPeer, finishCall, isCurrentCall, setCurrentCall])

  const endCall = useCallback(() => finishCall('', true), [finishCall])

  const toggleMicrophone = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? []
    if (!tracks.length) return
    const enabled = !tracks[0].enabled
    tracks.forEach((track) => { track.enabled = enabled })
    setMuted(!enabled)
  }, [])

  const toggleCamera = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? []
    if (!tracks.length) return
    const enabled = !tracks[0].enabled
    tracks.forEach((track) => { track.enabled = enabled })
    setCameraEnabled(enabled)
  }, [])

  useEffect(() => {
    const handleIncoming = (event: {
      callId: string
      conversationId: string
      mediaType: CallMediaType
      fromUserId: string
      fromName: string
      fromAvatar: string | null
      offer: SignalDescription
    }) => {
      if (callRef.current) {
        realtime.emit('call:end', { callId: event.callId })
        return
      }
      setCallError('')
      setCurrentCall({
        callId: event.callId,
        conversationId: event.conversationId,
        peerId: event.fromUserId,
        peerName: event.fromName,
        peerAvatar: event.fromAvatar,
        mediaType: event.mediaType,
        direction: 'incoming',
        status: 'incoming',
        offer: event.offer,
      })
    }
    const handleAccepted = async (event: { callId: string; answer: SignalDescription }) => {
      const current = callRef.current
      if (!current || current.callId !== event.callId || current.direction !== 'outgoing') return
      const peer = peerRef.current
      if (!peer) return
      setCurrentCall({ ...current, status: 'connecting' })
      try {
        await peer.setRemoteDescription(event.answer)
        await addPendingCandidates(peer)
      } catch (error) {
        finishCall(errorText(error, 'Could not connect the call.'), true)
      }
    }

    const handleCandidate = async (event: { callId: string; candidate: SignalCandidate }) => {
      const current = callRef.current
      if (!current || current.callId !== event.callId) return
      const peer = peerRef.current
      if (!peer?.remoteDescription) {
        pendingCandidates.current.push(event.candidate)
        return
      }
      try {
        await peer.addIceCandidate(event.candidate)
      } catch (error) {
        setCallError(errorText(error, 'Could not establish the network connection.'))
      }
    }

    const handleEnded = (event: { callId: string; reason: string }) => {
      if (callRef.current?.callId !== event.callId) return
      const notice = event.reason === 'declined'
        ? `${callRef.current.peerName} declined the call.`
        : event.reason === 'missed'
          ? ''
          : event.reason === 'disconnected'
            ? 'The other person disconnected.'
            : ''
      finishCall(notice)
    }
    const handleError = (event: { callId: string | null; message: string }) => {
      if (event.callId && callRef.current && event.callId !== callRef.current.callId) return
      if (callRef.current) finishCall(event.message)
      else setCallError(event.message)
    }

    realtime.on('call:incoming', handleIncoming)
    realtime.on('call:accepted', handleAccepted)
    realtime.on('call:ice', handleCandidate)
    realtime.on('call:ended', handleEnded)
    realtime.on('call:error', handleError)
    return () => {
      realtime.off('call:incoming', handleIncoming)
      realtime.off('call:accepted', handleAccepted)
      realtime.off('call:ice', handleCandidate)
      realtime.off('call:ended', handleEnded)
      realtime.off('call:error', handleError)
      if (callRef.current) realtime.emit('call:end', { callId: callRef.current.callId })
      closeMedia()
      setCurrentCall(null)
    }
  }, [addPendingCandidates, closeMedia, finishCall, setCurrentCall])

  return {
    call,
    localStream,
    remoteStream,
    callError,
    muted,
    cameraEnabled,
    startCall,
    answerCall,
    endCall,
    toggleMicrophone,
    toggleCamera,
    clearCallError: () => setCallError(''),
  }
}

export type DirectCallController = ReturnType<typeof useDirectCall>
