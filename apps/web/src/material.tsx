import type { ReactNode } from 'react';
import { formattedLines, plainText } from '@talera/domain';
import type { VersionFields, RichDocument } from '@talera/domain';
import { libraryText as t } from './strings.js';

type Content = VersionFields['content'];

export function documentFor(content: Content): RichDocument {
  if (typeof content !== 'string') return content;
  return {
    type: 'doc',
    content: formattedLines(content).map(({ level, parts }) => {
      const inline = parts.map(({ style, text }) => ({
        type: 'text' as const, text, marks: style === 'text' ? undefined : [{ type: style }],
      }));
      return level
        ? { type: 'heading', attrs: { level }, content: inline }
        : { type: 'paragraph', content: inline };
    }),
  };
}

function renderBlock(block: RichDocument['content'][number], index: number): ReactNode {
  if (block.type === 'blockquote') return <blockquote key={index}>{block.content.map(renderBlock)}</blockquote>;
  const Tag = block.type === 'paragraph' ? 'p' : block.attrs.level === 1 ? 'h2' : block.attrs.level === 2 ? 'h3' : 'h4';
  return <Tag key={index}>{block.content?.map((inline, position) => inline.type === 'hardBreak'
    ? <br key={position} /> : <span key={position}>{inline.marks?.reduce<ReactNode>((value, mark) => {
      const Mark = mark.type === 'bold' ? 'strong' : mark.type === 'italic' ? 'em' : 'u';
      return <Mark>{value}</Mark>;
    }, inline.text) ?? inline.text}</span>)}{!block.content?.length && <br />}</Tag>;
}

export function Material({ content }: { content: Content }) {
  return <div className="literary">{plainText(content).trim()
    ? documentFor(content).content.map(renderBlock)
    : <p>{t.noText}</p>}</div>;
}
