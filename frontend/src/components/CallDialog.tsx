import { useEffect, useRef } from 'react'
import { Camera, CameraOff, Mic, MicOff, Phone, PhoneOff, Video } from 'lucide-react'
import type { DirectCall } from '../hooks/useDirectCall'
import './CallDialog.css'

export function CallDialog({ call, localStream, remoteStream, callError, muted, cameraEnabled, onAnswer, onEnd, onToggleMicrophone, onToggleCamera }: {
  call: DirectCall
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  callError: string
  muted: boolean
  cameraEnabled: boolean
  onAnswer: () => void
  onEnd: () => void
  onToggleMicrophone: () => void
  onToggleCamera: () => void
}) {
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const remoteAudio = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = remoteStream
    if (localVideo.current) localVideo.current.srcObject = localStream
    if (remoteAudio.current) remoteAudio.current.srcObject = remoteStream
  }, [localStream, remoteStream])

  const statusText = call.status === 'incoming'
    ? `Incoming ${call.mediaType} call`
    : call.status === 'preparing'
      ? 'Preparing your call…'
      : call.status === 'outgoing'
        ? 'Ringing…'
        : call.status === 'active'
          ? 'Connected'
          : 'Connecting…'

  return <div className="call-backdrop" role="dialog" aria-modal="true" aria-label={`${call.mediaType} call with ${call.peerName}`}>
    <section className="call-dialog">
      <header className="call-dialog-header">
        <div><h2>{call.peerName}</h2><p aria-live="polite">{statusText}</p></div>
        <span className="call-type-badge">{call.mediaType === 'video' ? <Video size={14} /> : <Phone size={14} />}{call.mediaType}</span>
      </header>
      {call.mediaType === 'video'
        ? <div className="call-video-stage">
          {remoteStream
            ? <video className="call-remote-video" ref={remoteVideo} autoPlay controls playsInline />
            : <div className="call-video-waiting">{call.peerAvatar
              ? <img src={call.peerAvatar} alt="" />
              : <span>{call.peerName.trim().charAt(0).toUpperCase() || '?'}</span>}
              <p>{call.status === 'incoming' ? 'Answer to join the video call' : 'Waiting for video…'}</p>
            </div>}
          {localStream && <video className="call-local-video" ref={localVideo} autoPlay muted playsInline />}
        </div>
        : <div className="call-audio-stage">
          {call.peerAvatar ? <img src={call.peerAvatar} alt="" /> : <span>{call.peerName.trim().charAt(0).toUpperCase() || '?'}</span>}
          <strong>{call.peerName}</strong>
          <small>{statusText}</small>
          <audio ref={remoteAudio} autoPlay controls />
        </div>}
      {callError && <p className="call-dialog-error" role="alert">{callError}</p>}
      <footer className="call-controls">
        {call.status === 'incoming' ? <>
          <button type="button" className="call-decline" onClick={onEnd}><PhoneOff size={18} />Decline</button>
          <button type="button" className="call-answer" onClick={onAnswer}><Phone size={18} />Answer</button>
        </> : <>
          {localStream && <button type="button" className={muted ? 'call-control is-off' : 'call-control'} aria-label={muted ? 'Turn microphone on' : 'Mute microphone'} title={muted ? 'Turn microphone on' : 'Mute microphone'} onClick={onToggleMicrophone}>
            {muted ? <MicOff size={18} /> : <Mic size={18} />}
          </button>}
          {call.mediaType === 'video' && localStream && <button type="button" className={cameraEnabled ? 'call-control' : 'call-control is-off'} aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'} title={cameraEnabled ? 'Turn camera off' : 'Turn camera on'} onClick={onToggleCamera}>
            {cameraEnabled ? <Camera size={18} /> : <CameraOff size={18} />}
          </button>}
          <button type="button" className="call-decline" onClick={onEnd}><PhoneOff size={18} />{call.status === 'outgoing' || call.status === 'preparing' ? 'Cancel call' : 'End call'}</button>
        </>}
      </footer>
      <small className="call-connection-note">Calls connect directly between browsers. Some networks may block calls without a TURN relay.</small>
    </section>
  </div>
}
