import { Atom, Braces, Code2, Database, FileCode2, Layers, Server, Terminal } from 'lucide-react'
import type { CSSProperties } from 'react'

const coverStyles = [
  { pattern: /html/, color: '#e65f36', mark: '</>', icon: FileCode2 },
  { pattern: /css|responsive|layout/, color: '#3978d4', mark: '{ }', icon: Code2 },
  { pattern: /javascript|node|typescript/, color: '#d3a11d', mark: 'JS', icon: Braces },
  { pattern: /python|fastapi/, color: '#3976a8', mark: 'Py', icon: Terminal },
  { pattern: /java|spring/, color: '#d36b38', mark: 'J', icon: Code2 },
  { pattern: /sql|database|data/, color: '#5369bd', mark: 'SQL', icon: Database },
  { pattern: /react|vue|frontend|web/, color: '#398c99', mark: 'UI', icon: Atom },
  { pattern: /backend|api|server/, color: '#5e58bd', mark: 'API', icon: Server },
  { pattern: /git|version/, color: '#c05a48', mark: 'git', icon: Layers },
]

export function CourseCover({ title, category }: { title: string; category?: string }) {
  const search = `${title} ${category ?? ''}`.toLowerCase()
  const style = coverStyles.find((entry) => entry.pattern.test(search)) ?? coverStyles[0]
  const Icon = style.icon

  return <div className="course-cover-art" style={{ '--course-accent': style.color } as CSSProperties & { '--course-accent': string }} aria-label={`${title} course cover`}>
    <div className="course-cover-grid" aria-hidden="true" />
    <Icon className="course-cover-icon" size={76} strokeWidth={1.2} aria-hidden="true" />
    <span className="course-cover-mark" aria-hidden="true">{style.mark}</span>
    <span className="course-cover-title">{title}</span>
  </div>
}