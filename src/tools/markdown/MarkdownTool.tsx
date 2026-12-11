import React, { useDeferredValue, useMemo } from 'react';
import { Eye } from 'lucide-react';
import { buildFrame, FRAME_SANDBOX } from '../../core/markdown/frame.ts';
import { renderMarkdown } from '../../core/markdown/render.ts';
import { usePersistentState } from '../../lib/storage.ts';
import { Check, DropZone, FileButton, PaneHeader, Segmented, TextBtn, textareaCls, usePaste } from '../../components/ui.tsx';
import { SAMPLE } from './sample.ts';

type View = 'write' | 'preview';

/**
 * Changing a loaded iframe's srcdoc navigates it and pushes a history entry
 * (breaking Back), so every document gets a fresh iframe via the key.
 */
export function PreviewFrame({ srcDoc }: { srcDoc: string }): React.ReactElement {
  return (
    <iframe
      key={srcDoc}
      title="Markdown preview"
      sandbox={FRAME_SANDBOX}
      srcDoc={srcDoc}
      className="w-full flex-1 min-h-0 border-0 bg-canvas"
    />
  );
}

export const MarkdownTool: React.FC = () => {
  const [input, setInput] = usePersistentState('markdown', 'input', SAMPLE);
  const [images, setImages] = usePersistentState('markdown', 'images', false);
  const [view, setView] = usePersistentState<View>('markdown', 'view', 'write', (v) => v === 'write' || v === 'preview');
  const paste = usePaste(setInput);
  const deferred = useDeferredValue(input);
  const srcDoc = useMemo(
    () => buildFrame(renderMarkdown(deferred, { images }), { images }),
    [deferred, images],
  );

  return (
    <div className="h-full flex flex-col min-h-0 bg-canvas">
      <div className="lg:hidden shrink-0 border-b border-hairline px-4 py-2">
        <Segmented<View>
          value={view}
          onChange={setView}
          options={[
            { id: 'write', label: 'Write' },
            { id: 'preview', label: 'Preview' },
          ]}
        />
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-hairline">
        <DropZone onFile={(text) => setInput(text)} className={`${view === 'write' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <PaneHeader
            title="Markdown"
            onPaste={paste}
            onClear={() => setInput('')}
            copyText={input}
            extra={
              <>
                <TextBtn onClick={() => setInput(SAMPLE)}>Sample</TextBtn>
                <FileButton compact label="Open file" accept=".md,.markdown,.txt,.html,.htm,text/markdown,text/plain,text/html" onFile={(text) => setInput(text)} />
              </>
            }
          />
          <textarea
            aria-label="Markdown"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            placeholder="Type or paste Markdown or HTML…"
            className={textareaCls}
          />
        </DropZone>
        <div className={`${view === 'preview' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <PaneHeader
            title="Preview"
            icon={<Eye className="w-3.5 h-3.5" />}
            extra={
              <div className="mr-2">
                <Check checked={images} onChange={setImages}>Load images</Check>
              </div>
            }
          />
          <PreviewFrame srcDoc={srcDoc} />
        </div>
      </div>
    </div>
  );
};
