import {
  ArrowUpRight, BookOpen, Check, ChevronDown, FileText, FolderKanban, FolderPlus, MessageSquare,
  MessageSquarePlus, PencilLine, Plus, Search, Trash2, Undo2, Upload, X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import type { ChatThread, Project, RagCitation } from "../lib/types";
import { displayName } from "../lib/workspace";

type ProjectDraft = Pick<Project, "name" | "description" | "systemPrompt">;

interface ProjectsViewProps {
  selectedId?: string;
  setSelectedId: (id: string) => void;
  drafts: Map<string, ProjectDraft>;
  threads: ChatThread[];
  onOpenThread: (id: string) => void;
  t: UiStrings;
  projects: Project[];
  onCreateProject: (input: { name: string; description: string; systemPrompt: string }) => Promise<Project>;
  onUpdateProject: (
    projectId: string,
    patch: Partial<Pick<Project, "name" | "description" | "systemPrompt" | "ragEnabled">>,
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onPickFiles: (projectId: string) => Promise<void>;
  onPickFolder: (projectId: string) => Promise<{ addedCount: number; skippedCount: number }>;
  onSearchRag: (projectId: string, query: string) => Promise<RagCitation[]>;
  onRemoveFile: (projectId: string, fileId: string) => Promise<void>;
  onStartChatInProject: (projectId: string) => void;
}

function ProjectEditor({ view, project }: { view: ProjectsViewProps; project: Project }) {
  const { t, drafts, threads, onOpenThread, onUpdateProject, onStartChatInProject, onDeleteProject, onPickFiles,
    onPickFolder, onRemoveFile, onSearchRag } = view;
  const { id, files } = project;
  const notes = t.projectUI;
  const [draft, setDraft] = useState(() => drafts.get(id));
  const { name, description, systemPrompt } = draft ?? project;
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [folderStatus, setFolderStatus] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RagCitation[]>();
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState("");
  const lastRequest = useRef(0);
  const chats = threads.filter((chat) => chat.projectId === id).sort((a, b) => b.updatedAt - a.updatedAt);
  const dirty = !!draft;

  function update(patch?: Partial<ProjectDraft>) {
    const next = { name, description, systemPrompt, ...patch };
    const changed = patch && (next.name !== project.name || next.description !== project.description || next.systemPrompt !== project.systemPrompt);
    if (changed) drafts.set(id, next);
    else drafts.delete(id);
    setDraft(changed ? next : undefined);
    setSaved(false);
  }

  const report = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason));
  async function save() {
    if (!draft || !name.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      await onUpdateProject(id, { ...draft, name: name.trim() });
      if (drafts.get(id) === draft) {
        drafts.delete(id);
        setDraft(undefined);
        setSaved(true);
      }
    } catch (error) {
      report(error);
    } finally {
      setSaving(false);
    }
  }

  function invalidate() {
    lastRequest.current++;
    setResults(undefined);
  }

  async function search() {
    if (!query.trim()) return;
    const request = ++lastRequest.current;
    setError("");
    try {
      const found = await onSearchRag(id, query.trim());
      if (request === lastRequest.current) setResults(found);
    } catch (error) {
      if (request === lastRequest.current) report(error);
    }
  }

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 1600);
    return () => clearTimeout(timer);
  }, [saved]);

  return (
    <section className="project-detail-col scroller" aria-label={project.name}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey) || event.code !== "KeyS") return;
        event.preventDefault();
        void save();
      }}>
      <div className="project-actions">
        <button type="button" className="btn-primary" disabled={dirty}
          title={dirty ? notes.dirtyHint : t.startChatInProject} onClick={() => onStartChatInProject(id)}>
          <MessageSquarePlus size={15} />{t.startChatInProject}
        </button>
        <div>
          {dirty && <button type="button" className="btn-ghost" aria-label={notes.discard} title={notes.discard}
            disabled={saving} onClick={() => update()}><Undo2 size={15} /></button>}
          <button type="button" className="btn-secondary project-save" aria-keyshortcuts="Control+S Meta+S"
            disabled={!dirty || !name.trim() || saving} onClick={() => void save()}>
            {saved && <Check size={14} />}{saved ? t.saved : t.saveChanges}
          </button>
          <button type="button" className="btn-ghost project-delete" title={t.deleteProject} aria-label={t.deleteProject}
            onClick={() => { if (window.confirm(notes.removeProject(project.name))) void onDeleteProject(id).catch(report); }}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      {error && <div className="code-alert" role="alert">{error}</div>}
      {dirty && <small className="project-unsaved">{notes.dirtyHint}</small>}
      <div className="project-title-edit">
        <label>
          <input type="text" id="proj-name" required value={name} aria-label={t.projectName}
            placeholder={t.projectName} title={t.projectName} onChange={(e) => update({ name: e.target.value })} />
          <PencilLine size={16} aria-hidden />
        </label>
        <textarea id="proj-desc" className="scroller" rows={2} value={description} aria-label={t.projectDescription}
          placeholder={t.projectDescription} onChange={(e) => update({ description: e.target.value })} />
      </div>
      <div className="field-group project-instructions">
        <label className="field-label" htmlFor="proj-sys"><BookOpen size={15} />{t.projectSystemPrompt}</label>
        <textarea id="proj-sys" className="field-textarea scroller" rows={3}
          value={systemPrompt} onChange={(e) => update({ systemPrompt: e.target.value })} />
      </div>
      <section className="project-knowledge">
        <div className="project-file-actions">
          <h2>{t.projectFilesHeading(files.length)}</h2>
          <button type="button" className="btn-ghost rag-switch" aria-pressed={project.ragEnabled !== false}
            onClick={() => void onUpdateProject(id, { ragEnabled: project.ragEnabled === false }).catch(report)}>
            {project.ragEnabled !== false ? t.ragEnabledBadge : t.ragDisabledBadge}
          </button>
          <div>
            <button type="button" className="btn-ghost" onClick={() => {
              void onPickFolder(id).then((result) => {
                invalidate();
                if (result.addedCount || result.skippedCount) setFolderStatus(t.ragFolderImported(result.addedCount, result.skippedCount));
              }).catch(report);
            }}><FolderPlus size={14} />{t.indexLocalFolder}</button>
            <button type="button" className="btn-secondary" onClick={() => void onPickFiles(id).then(invalidate).catch(report)}>
              <Upload size={14} />{t.attachLocalFiles}
            </button>
          </div>
        </div>
        {project.folderPath && <code className="project-path">{project.folderPath}</code>}
        {folderStatus && <small role="status">{folderStatus}</small>}
        {files.length ? <>
          <form className="project-search" role="search" onSubmit={(e) => { e.preventDefault(); void search(); }}>
            <Search size={15} aria-hidden />
            <input value={query} aria-label={notes.search} placeholder={notes.search}
              onChange={(e) => { setQuery(e.target.value); invalidate(); }} />
            {query && <button type="button" className="btn-ghost" aria-label={t.closeBtn}
              onClick={() => { setQuery(""); invalidate(); }}><X size={15} /></button>}
            <button type="submit" className="btn-ghost" disabled={!query.trim()}>{t.ragTestButton}</button>
          </form>
          {results && <div className="rag-results-list scroller" role="status">
            {!results.length && <small>{notes.noMatches}</small>}
            {results.map((result) => (
              <div key={result.id} className="rag-result-item">
                <div className="rag-result-head">
                  <code>{result.fileName} · {result.page ? "p. " + result.page : "L" + result.startLine + "–" + result.endLine}</code>
                  <span>BM25 {result.score}</span>
                </div>
                <pre>{result.snippet.slice(0, 260)}</pre>
              </div>
            ))}
          </div>}
          <div className="project-docs scroller">
            {files.map((file) => {
              const open = preview === file.id;
              return (
                <div key={file.id}>
                  <div className="project-document">
                    <button type="button" aria-expanded={open} title={file.path || file.name} onClick={() => setPreview(open ? undefined : file.id)}>
                      <FileText size={15} /><span>{file.name}</span><small>{(file.size / 1024).toFixed(1)} KB</small>
                      <ChevronDown size={14} />
                    </button>
                    <button type="button" className="btn-ghost" aria-label={t.removeItem(file.name)} title={t.removeItem(file.name)}
                      onClick={() => {
                        if (!window.confirm(notes.removeFile(file.name))) return;
                        void onRemoveFile(id, file.id).then(invalidate).catch(report);
                      }}><X size={14} /></button>
                  </div>
                  {open && <div className="project-preview">
                    <pre tabIndex={0} className="scroller">{file.content.slice(0, 16_384)}</pre>
                    {file.content.length > 16_384 && <small>{notes.truncated}</small>}
                  </div>}
                </div>
              );
            })}
          </div>
        </> : <p className="project-no-files">{t.noProjectFiles}</p>}
      </section>
      {chats.length > 0 && (
        <section className="project-chats">
          <h2>{t.recentChats}</h2>
          {chats.slice(0, 6).map((chat) => (
            <button key={chat.id} type="button" className="btn-ghost" onClick={() => onOpenThread(chat.id)}>
              <MessageSquare size={14} /><span>{displayName(chat.title, t)}</span><ArrowUpRight size={15} />
            </button>
          ))}
        </section>
      )}
    </section>
  );
}

export function ProjectsView(props: ProjectsViewProps) {
  const { t, selectedId, setSelectedId, projects, drafts, onCreateProject } = props;
  const selected = projects.find((p) => p.id === selectedId) || projects[0];
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const create = async () => {
    setAdding(true);
    setError("");
    try {
      const created = await onCreateProject({
        name: t.defaultNewProjectName, description: t.defaultNewProjectDesc, systemPrompt: t.defaultNewProjectPrompt,
      });
      setSelectedId(created.id);
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLInputElement>("#proj-name");
        field?.focus();
        field?.select();
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAdding(false);
    }
  };
  return (
    <section className="view-pane projects" aria-label={t.projectsTitle}>
      <header className="view-header">
        <div><h1>{t.projectsTitle}</h1><p>{t.projectsSubtitle}</p></div>
        <button type="button" className="btn-primary" disabled={adding} onClick={() => void create()}>
          <Plus size={15} />{t.newProject}
        </button>
      </header>
      {error && <div className="code-alert" role="alert">{error}</div>}
      {selected ? (
        <div className="projects-layout">
          <nav className="projects-list-col scroller" aria-label={t.projectsTitle}>
            {projects.map((project) => (
              <button key={project.id} type="button" className="project-card" aria-current={selected.id === project.id}
                onClick={() => setSelectedId(project.id)}>
                <span className="paper-folder" aria-hidden><span /><i /><i /></span>
                <span className="project-folder-name">{project.name}</span>
                <small>{drafts.has(project.id) && selected.id !== project.id ? t.projectUI.unsaved : t.filesCount(project.files.length)}</small>
              </button>
            ))}
          </nav>
          <ProjectEditor key={selected.id} project={selected} view={props} />
        </div>
      ) : (
        <div className="project-blank"><FolderKanban size={38} /><p>{t.noProjectsYet}</p></div>
      )}
    </section>
  );
}
