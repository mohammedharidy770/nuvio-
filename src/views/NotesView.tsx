import React, { useMemo, useState } from 'react';
import { Pin, Plus, Search, Trash2 } from 'lucide-react';
import type { AppLanguage, Note } from '../types';
import { t } from '../lib/i18n';

interface NotesViewProps {
  language: AppLanguage;
  notes: Note[];
  onCreateNote: () => Promise<Note>;
  onUpdateNote: (note: Note, patch: Partial<Note>, changedKeys: string[]) => Promise<void>;
  onDeleteNote: (note: Note) => Promise<void>;
}

export const NotesView: React.FC<NotesViewProps> = ({
  language,
  notes,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}) => {
  const dict = t(language);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => notes[0]?.id || null);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, search]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) || filteredNotes[0] || null,
    [notes, selectedId, filteredNotes]
  );

  const handleCreate = async () => {
    const created = await onCreateNote();
    setSelectedId(created.id);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[520px]">
      {/* List */}
      <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.notes.search}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-9 pe-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={handleCreate}
            aria-label={dict.notes.newNote}
            className="rounded-lg bg-blue-600 p-2 text-white hover:bg-blue-700 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto flex-1">
          {filteredNotes.map((note) => {
            const isActive = activeNote?.id === note.id;
            return (
              <li key={note.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(note.id)}
                  className={`w-full text-start p-3 rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {note.title || dict.notes.titlePlaceholder}
                    </span>
                    {note.pinned && <Pin className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {note.content || '—'}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Editor (100% React controlled, zero innerHTML) */}
      <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
        {activeNote ? (
          <>
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <input
                type="text"
                value={activeNote.title}
                onChange={(e) =>
                  void onUpdateNote(activeNote, { title: e.target.value }, ['title'])
                }
                placeholder={dict.notes.titlePlaceholder}
                className="flex-1 bg-transparent text-lg font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateNote(activeNote, { pinned: !activeNote.pinned }, ['pinned'])
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    activeNote.pinned
                      ? 'border-blue-600 text-blue-600 bg-blue-50 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>{activeNote.pinned ? dict.notes.unpin : dict.notes.pin}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteNote(activeNote)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{dict.notes.delete}</span>
                </button>
              </div>
            </div>

            <textarea
              value={activeNote.content}
              onChange={(e) =>
                void onUpdateNote(activeNote, { content: e.target.value }, ['content'])
              }
              placeholder={dict.notes.bodyPlaceholder}
              className="mt-4 flex-1 w-full resize-none bg-transparent text-sm leading-relaxed text-slate-800 dark:text-slate-200 focus:outline-none min-h-[360px]"
            />
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
            <p className="text-sm text-slate-500">{dict.notes.empty}</p>
            <button
              type="button"
              onClick={handleCreate}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              {dict.notes.newNote}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
