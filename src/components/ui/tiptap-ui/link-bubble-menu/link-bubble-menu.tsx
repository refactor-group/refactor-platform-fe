import * as React from "react"
import { type Editor, useCurrentEditor } from "@tiptap/react"
import { getMarkRange, type Range } from "@tiptap/core"
import type { Transaction } from "@tiptap/pm/state"
import { type Option, None, Some } from "@/types/option"
import { BubbleMenu, type BubbleMenuProps } from "@tiptap/react/menus"

// --- Icons ---
import { CornerDownLeftIcon } from "@/components/ui/tiptap-icons/corner-down-left-icon"
import { ExternalLinkIcon } from "@/components/ui/tiptap-icons/external-link-icon"
import { TrashIcon } from "@/components/ui/tiptap-icons/trash-icon"

// --- Lib ---
import { sanitizeUrl } from "@/lib/tiptap-utils"

// --- UI Primitives ---
import { Button } from "@/components/ui/tiptap-ui-primitive/button"
import { Separator } from "@/components/ui/tiptap-ui-primitive/separator"

// --- Styles ---
import "@/components/ui/tiptap-ui/link-bubble-menu/link-bubble-menu.scss"

/** Vertical offset in pixels between the bubble menu and the selected text */
const BUBBLE_MENU_OFFSET_PX = 8;

/** Delay in milliseconds before the bubble menu updates its position after selection changes */
const BUBBLE_MENU_UPDATE_DELAY_MS = 100;

export interface LinkBubbleMenuProps {
  /**
   * The TipTap editor instance (optional, will use context if not provided).
   */
  editor?: Editor | null
}

interface SelectedLink {
  range: Range
  href: string
}

const selectedLink = (editor: Editor): Option<SelectedLink> => {
  if (!editor.isActive("link")) return None
  const { $from, from, to } = editor.state.selection
  const range = getMarkRange($from, editor.schema.marks.link) ?? { from, to }
  return Some({ range, href: editor.getAttributes("link").href || "" })
}

/**
 * A selection-only change keeps the link only if the selection stays on it, which tells
 * apart two links with the same href. An edit compares hrefs: collaboration applies a
 * remote edit by replacing the whole document, so positions can't be followed through it.
 */
const sameLink = (a: Option<SelectedLink>, b: Option<SelectedLink>, docChanged: boolean) => {
  if (!a.some || !b.some) return a.some === b.some
  if (docChanged) return a.val.href === b.val.href
  return a.val.range.from < b.val.range.to && b.val.range.from < a.val.range.to
}

/**
 * The URL being edited, reset to the selected link's href only when that link changes.
 * Other transactions (the menu repositions on every keystroke, collaborators type)
 * must not wipe what the user is typing.
 * Note: Zombie link cleanup is handled by LinkZombieCleanup extension
 */
export function useLinkDraftUrl(editor: Editor | null) {
  const [url, setUrl] = React.useState<string>("")

  React.useEffect(() => {
    if (!editor) return

    let current: Option<SelectedLink> = None
    const followSelectedLink = ({ transaction }: { transaction?: Transaction } = {}) => {
      const previous = current
      current = selectedLink(editor)
      if (sameLink(previous, current, transaction?.docChanged ?? true)) return
      setUrl(current.some ? current.val.href : "")
    }

    followSelectedLink()
    editor.on("transaction", followSelectedLink)
    return () => {
      editor.off("transaction", followSelectedLink)
    }
  }, [editor])

  return [url, setUrl] as const
}

export function LinkBubbleMenu({ editor: providedEditor }: LinkBubbleMenuProps) {
  const { editor: contextEditor } = useCurrentEditor()
  const editor = providedEditor || contextEditor
  const [url, setUrl] = useLinkDraftUrl(editor)

  const setLink = React.useCallback(() => {
    if (!url || !editor) return

    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run()
  }, [editor, url])

  const removeLink = React.useCallback(() => {
    if (!editor) return
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .unsetLink()
      .setMeta("preventAutolink", true)
      .run()
  }, [editor])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault()
      setLink()
    }
  }

  const handleOpenLink = () => {
    if (!url) return

    const safeUrl = sanitizeUrl(url, window.location.href)
    if (safeUrl !== "#") {
      window.open(safeUrl, "_blank", "noopener,noreferrer")
    }
  }

  if (!editor) {
    return null
  }

  const bubbleMenuOptions = {
    placement: 'bottom-start',
    offset: BUBBLE_MENU_OFFSET_PX,
    flip: true,
    shift: true,
  } as const

  const shouldShow: NonNullable<BubbleMenuProps['shouldShow']> = ({ editor }) => {
    return editor.isEditable && editor.isActive("link")
  }

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={shouldShow}
      updateDelay={BUBBLE_MENU_UPDATE_DELAY_MS}
      options={bubbleMenuOptions}
    >
      <div className="link-bubble-menu">
        <input
          type="url"
          placeholder="Paste a link..."
          value={url}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUrl(e.target.value)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          className="link-bubble-input"
        />

        <div className="link-bubble-actions">
          <Button
            type="button"
            onClick={setLink}
            title="Apply link"
            disabled={!url}
            data-style="ghost"
          >
            <CornerDownLeftIcon className="tiptap-button-icon" />
          </Button>

          <Separator orientation="vertical" />

          <Button
            type="button"
            onClick={handleOpenLink}
            title="Open in new window"
            disabled={!url}
            data-style="ghost"
          >
            <ExternalLinkIcon className="tiptap-button-icon" />
          </Button>

          <Button
            type="button"
            onClick={removeLink}
            title="Remove link"
            disabled={!url}
            data-style="ghost"
          >
            <TrashIcon className="tiptap-button-icon" />
          </Button>
        </div>
      </div>
    </BubbleMenu>
  )
}
