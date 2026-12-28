import { Check, Code2, FileJson, FileCode2, FileText, GitPullRequest, Network, Plus, Replace, TestTubeDiagonal } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { flyFile } from "../lib/motion";
import { projectFiles } from "../lib/projectFiles";
import type { UiStrings } from "../lib/i18n";
import type { CodeFileNode, CodeGitState } from "../lib/types";

interface Props {
  t: UiStrings;
  tree: CodeFileNode[];
  git: CodeGitState | null;
  selected: Set<string>;
  onToggle: (path: string) => void;
}

const badges = [Network, GitPullRequest, TestTubeDiagonal, Replace];

export function CodeStarters({ t, onInsert }: { t: UiStrings; onInsert: (prompt: string) => void }) {
  return (
    <div className="prompt-starters code-starters">
      {t.codeStarters.map((action, i) => {
        const Icon = badges[i] ?? Code2;
        return (
          <button key={action.title} type="button" title={t.playback.draft + " · " + action.desc}
            onClick={() => onInsert(action.prompt)}>
            <Icon size={15} aria-hidden />{action.title}
          </button>
        );
      })}
    </div>
  );
}

export function ProjectFiles({ tree, git, t, selected, onToggle }: Props) {
  const items = useMemo(() => projectFiles(tree, git), [tree, git]);
  const [focus, setFocus] = useState("");
  const [hover, setHover] = useState("");
  const current = items.find((f) => f.path === (hover || focus));
  if (!items.length) return <div className="project-symbol"><Code2 size={28} /></div>;
  return (
    <div className="project-files">
      <div className="file-fan" role="group" aria-label={t.playback.hint}>
        {items.map((file, i) => {
          const pinned = selected.has(file.path);
          const Mark = file.ext === "JSON" ? FileJson : file.ext === "MD" ? FileText : FileCode2;
          const action = pinned ? t.playback.unpin : t.playback.pin;
          return (
            <button type="button" key={file.path} aria-label={file.path} aria-pressed={pinned}
              style={{ "--offset": i - (items.length - 1) / 2 } as CSSProperties}
              title={action + " · " + file.path}
              aria-description={action + (file.change ? " · +" + file.change.added + " −" + file.change.removed : "")}
              onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setFocus(file.path); }}
              onBlur={() => setFocus("")}
              onPointerEnter={() => setHover(file.path)} onPointerLeave={() => setHover("")}
              onClick={(event) => {
                if (!pinned) flyFile(event.currentTarget, file.path);
                onToggle(file.path);
              }}>
              <span className="file-sheet">
                <span><Mark size={17} strokeWidth={1.7} />{pinned ? <Check size={16} strokeWidth={2.5} /> : <Plus size={13} />}</span>
                {file.change && (
                  <span className="file-delta">
                    <bdi>+{file.change.added}</bdi><bdi>−{file.change.removed}</bdi>
                  </span>
                )}
                <b>{file.ext}</b>
                <small>{file.name}</small>
              </span>
            </button>
          );
        })}
      </div>
      <div className="file-hover" key={current?.path} aria-hidden>
        {current ? <>
          <span>{current.path}</span>
          {current.change && <><b className="diff-stat-add">+{current.change.added}</b><b className="diff-stat-del">−{current.change.removed}</b></>}
        </> : t.playback.hint}
      </div>
    </div>
  );
}
