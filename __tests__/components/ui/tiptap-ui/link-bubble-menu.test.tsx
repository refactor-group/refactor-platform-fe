import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Link from "@tiptap/extension-link";
import { useLinkDraftUrl } from "@/components/ui/tiptap-ui/link-bubble-menu/link-bubble-menu";

// "new" at 1–4, "old" (linked) at 5–8, "twin" (same href) at 9–13
const CONTENT =
  '<p>new <a href="https://old.example">old</a> <a href="https://old.example">twin</a></p>';

describe("useLinkDraftUrl", () => {
  let editor: Editor;

  beforeEach(() => {
    editor = new Editor({
      extensions: [Document, Paragraph, Text, Link.configure({ openOnClick: false })],
      content: CONTENT,
    });
  });

  afterEach(() => editor.destroy());

  const startNewLink = () =>
    act(() => {
      editor.chain().setTextSelection({ from: 1, to: 4 }).setLink({ href: "" }).run();
    });

  it("keeps the typed URL through transactions that leave the link alone", () => {
    const { result } = renderHook(() => useLinkDraftUrl(editor));
    startNewLink();

    act(() => result.current[1]("https://typed.example"));
    act(() => {
      editor.view.dispatch(editor.state.tr.setMeta("bubbleMenu", "updatePosition"));
      // A collaborator's edit elsewhere leaves the local selection in place.
      editor.view.dispatch(editor.state.tr.insertText("!", 13));
    });

    expect(result.current[0]).toBe("https://typed.example");
  });

  it("shows the href of the link the selection moves to", () => {
    const { result } = renderHook(() => useLinkDraftUrl(editor));
    startNewLink();
    act(() => result.current[1]("https://typed.example"));

    act(() => {
      editor.commands.setTextSelection(6);
    });

    expect(result.current[0]).toBe("https://old.example");
  });

  it("drops an unapplied URL once the selection leaves the link", () => {
    const { result } = renderHook(() => useLinkDraftUrl(editor));
    startNewLink();
    act(() => result.current[1]("https://typed.example"));

    act(() => {
      editor.chain().unsetLink().setTextSelection(4).run();
    });
    expect(result.current[0]).toBe("");

    startNewLink();
    expect(result.current[0]).toBe("");
  });

  it("keeps the typed URL when a collaborator's edit moves the link", () => {
    const { result } = renderHook(() => useLinkDraftUrl(editor));
    startNewLink();
    act(() => result.current[1]("https://typed.example"));

    act(() => {
      editor.view.dispatch(editor.state.tr.insertText("Z", 1));
    });

    expect(result.current[0]).toBe("https://typed.example");
  });

  it("resets the URL when moving straight to another link with the same href", () => {
    const { result } = renderHook(() => useLinkDraftUrl(editor));
    act(() => {
      editor.commands.setTextSelection(6);
    });
    act(() => result.current[1]("https://typed.example"));

    act(() => {
      editor.commands.setTextSelection(11);
    });

    expect(result.current[0]).toBe("https://old.example");
  });

  it("keeps the typed URL when a remote edit replaces the whole document", () => {
    const { result } = renderHook(() => useLinkDraftUrl(editor));
    startNewLink();
    act(() => result.current[1]("https://typed.example"));

    // Collaboration applies remote edits this way, then restores the local selection.
    act(() => {
      const { state } = editor;
      const tr = state.tr.replaceWith(0, state.doc.content.size, state.doc.content);
      editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, 1, 4)));
    });

    expect(result.current[0]).toBe("https://typed.example");
  });
});
