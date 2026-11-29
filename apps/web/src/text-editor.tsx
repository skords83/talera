import { useEffect, useRef, useState } from 'react';
import { EditorContent, Extension, useEditor } from '@tiptap/react';
import Blockquote from '@tiptap/extension-blockquote';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, Underline, Quote, Undo2, Redo2, Pilcrow } from 'lucide-react';
import { plainText, richDocument, wordCount } from '@talera/domain';
import type { VersionFields } from '@talera/domain';
import { Plugin } from '@tiptap/pm/state';
import { documentFor } from './material.js';
import { libraryText as t } from './strings.js';

type Content = VersionFields['content'];

const extensions = [StarterKit.configure({
  heading: { levels: [1, 2, 3] }, blockquote: false,
  bulletList: false, orderedList: false, listItem: false, listKeymap: false,
  codeBlock: false, code: false, strike: false, horizontalRule: false, link: false,
}), Blockquote.extend({ content: '(paragraph|heading)+' })];

const lengthLimit = Extension.create<{ warn: (limitReached: boolean) => void }>({
  name: 'taleraLengthLimit',
  addOptions: () => ({ warn: () => {} }),
  addProseMirrorPlugins() {
    return [new Plugin({
      filterTransaction: transaction => {
        if (!transaction.docChanged) return true;
        const parsed = richDocument.safeParse(transaction.doc.toJSON());
        const fits = parsed.success && plainText(parsed.data).length <= 250000;
        this.options.warn(!fits);
        return fits;
      },
    })];
  },
});

export function TextEditor({ content, change, speed, disabled = false }: {
  content: Content; change: (value: Content) => void; speed: number; disabled?: boolean;
}) {
  const [limitReached, warn] = useState(false);
  const [initial] = useState(() => documentFor(content));
  const applied = useRef(content);
  const editor = useEditor({
    extensions: [...extensions, lengthLimit.configure({ warn })],
    content: initial,
    shouldRerenderOnTransaction: true,
    injectCSS: false,
    editorProps: {
      attributes: { class: 'literary', role: 'textbox', 'aria-label': t.content, 'aria-multiline': 'true' },
    },
    onUpdate({ editor }) {
      const next = richDocument.parse(editor.getJSON());
      applied.current = next;
      change(next);
    },
  });
  useEffect(() => {
    if (!editor || applied.current === content) return;
    if (JSON.stringify(applied.current) !== JSON.stringify(content)) {
      editor.commands.setContent(documentFor(content), { emitUpdate: false });
    }
    applied.current = content;
  }, [editor, content]);
  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);
  if (!editor) return null;
  const chain = () => editor.chain().focus();
  const commands = [
    { label: t.paragraph, icon: Pilcrow, pressed: editor.isActive('paragraph'), run: () => chain().setParagraph().run() },
    { label: t.bold, icon: Bold, pressed: editor.isActive('bold'), run: () => chain().toggleBold().run() },
    { label: t.italic, icon: Italic, pressed: editor.isActive('italic'), run: () => chain().toggleItalic().run() },
    { label: t.underline, icon: Underline, pressed: editor.isActive('underline'), run: () => chain().toggleUnderline().run() },
    { label: t.quote, icon: Quote, pressed: editor.isActive('blockquote'), run: () => chain().toggleBlockquote().run() },
    { label: t.undo, icon: Undo2, unavailable: !editor.can().undo(), run: () => chain().undo().run() },
    { label: t.redo, icon: Redo2, unavailable: !editor.can().redo(), run: () => chain().redo().run() },
  ];
  const count = wordCount(content);
  return <div className="text-editor">
    <div className="editor-toolbar actions" role="group" aria-label={t.formatting}>
      <select aria-label={t.heading} value={[1, 2, 3].find(level => editor.isActive('heading', { level })) ?? 0}
        disabled={disabled} onChange={event => {
          const level = Number(event.target.value) as 0 | 1 | 2 | 3;
          if (level) chain().setHeading({ level }).run();
          else chain().setParagraph().run();
        }}>
        <option value="0">{t.paragraph}</option>
        {[1, 2, 3].map(level => <option key={level} value={level}>{t.heading} {level}</option>)}
      </select>
      {commands.map(({ label, icon: Icon, pressed, unavailable, run }) =>
        <button className="quiet icon-button" type="button" key={label} aria-label={label} title={label}
          aria-pressed={pressed} disabled={disabled || unavailable} onMouseDown={event => event.preventDefault()} onClick={run}>
          <Icon aria-hidden="true" />
        </button>)}
    </div>
    <EditorContent editor={editor} />
    {limitReached && <p className="editor-stats" role="alert">{t.editorLimit}</p>}
    <p className="editor-stats metadata">{t.words(count)}{count > 0 && ' · ' + t.estimate(Math.round(count * 60 / speed))}</p>
  </div>;
}
