// Model output is turned into plain React text nodes. Markdown marks are
// stripped, never interpreted, so a crafted answer cannot inject markup.
import type { ReactNode } from "react"

type Block =
  | { type: "p"; lines: string[] }
  | { type: "ul" | "ol"; items: string[] }

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/

function cleanInline(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = []
  let current: Block | null = null

  for (const raw of String(text).replace(/\r\n?/g, "\n").split("\n")) {
    if (!raw.trim()) {
      current = null
      continue
    }
    const bullet = raw.match(BULLET)
    const numbered = bullet ? null : raw.match(NUMBERED)
    const listItem = (bullet || numbered)?.[1]
    if (listItem !== undefined) {
      const type = bullet ? "ul" : "ol"
      if (!current || current.type !== type) {
        current = { type, items: [] }
        blocks.push(current)
      }
      current.items.push(cleanInline(listItem))
      continue
    }
    if (!current || current.type !== "p") {
      current = { type: "p", lines: [] }
      blocks.push(current)
    }
    current.lines.push(cleanInline(raw.trim()))
  }
  return blocks
}

export function AnswerText({ text }: { text: string }) {
  const blocks = parseAnswer(text)
  if (!blocks.length) return <p>Agent nie zwrócił treści odpowiedzi.</p>

  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === "p") {
          const lines: ReactNode[] = []
          block.lines.forEach((line, lineIndex) => {
            if (lineIndex) lines.push(<br key={`br-${lineIndex}`} />)
            lines.push(line)
          })
          return <p key={index}>{lines}</p>
        }
        const List = block.type
        return (
          <List key={index}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{item}</li>
            ))}
          </List>
        )
      })}
    </>
  )
}
