import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import './ProfilePicture.css'

export function ProfilePicture({ src, alt, className = '', imageClassName = '' }: {
  src: string | null | undefined
  alt: string
  className?: string
  imageClassName?: string
}) {
  const [open, setOpen] = useState(false)
  if (!src) return null

  return <>
    <button
      type="button"
      className={`profile-picture-trigger ${className}`}
      aria-label={`View ${alt}`}
      onClick={() => setOpen(true)}
    >
      <img className={imageClassName} src={src} alt="" />
    </button>
    {open && <ProfilePictureViewer src={src} alt={alt} onClose={() => setOpen(false)} />}
  </>
}

export function ProfilePictureViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [onClose])

  return <div
    className="profile-picture-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label={`${alt} enlarged`}
    onClick={onClose}
  >
    <button type="button" className="profile-picture-close" aria-label="Close enlarged profile picture" onClick={onClose}>
      <X size={20} />
    </button>
    <img className="profile-picture-enlarged" src={src} alt={alt} onClick={(event) => event.stopPropagation()} />
  </div>
}
