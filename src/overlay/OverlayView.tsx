import { useEffect, useRef, useState } from "react";

import { EncounterState, PlayerData, PlayerState, SkillState } from "@/types";

import { clock, compact, full } from "./format";
import "./overlay.css";
import { DpsHistory } from "./useDpsHistory";

export type OverlayActions = {
  onPin?: () => void;
  onScreenshot?: () => void;
  onCopy?: () => void;
  onMinimize?: () => void;
};

export type OverlayViewProps = {
  encounterState: EncounterState;
  partyData: Array<PlayerData | null>;
  elapsedMs: number;
  history: DpsHistory;
  /** 0 ~ 1, 설정의 "배경 투명도" 값 */
  transparency: number;
  colors: string[];
  showDisplayNames: boolean;
  streamerMode: boolean;
  characterName: (characterType: PlayerState["characterType"]) => string;
  skillName: (characterType: PlayerState["characterType"], skill: SkillState) => string;
  actions?: OverlayActions;
};

/* ───────────────────────── 숫자 부드럽게 올라가기 ───────────────────────── */

function useTween(target: number, duration = 380) {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  const valueRef = useRef(target);
  valueRef.current = value;

  useEffect(() => {
    fromRef.current = valueRef.current;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(fromRef.current + (target - fromRef.current) * eased);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}

const Num = ({ n, mode = "compact" }: { n: number; mode?: "compact" | "full" }) => {
  const v = useTween(n);
  if (mode === "full") return <>{full(v)}</>;
  const c = compact(v);
  return (
    <>
      {c.value}
      {c.unit && <small>{c.unit}</small>}
    </>
  );
};

/* ───────────────────────── 최근 DPS 흐름 그래프 ───────────────────────── */

const Sparkline = ({ values, color, max }: { values: number[]; color: string; max: number }) => {
  const W = 72;
  const H = 20;
  if (values.length < 2 || max <= 0) {
    return (
      <svg className="rm-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <line x1="0" y1={H - 1} x2={W} y2={H - 1} className="rm-spark-base" />
      </svg>
    );
  }
  const step = W / 59;
  const offset = W - (values.length - 1) * step;
  const pts = values.map((v, i) => [offset + i * step, H - 1 - (v / max) * (H - 3)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pts[0][0].toFixed(1)},${H} ${line} ${pts[pts.length - 1][0].toFixed(1)},${H}`;
  const last = pts[pts.length - 1];

  return (
    <svg className="rm-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <line x1="0" y1={H - 1} x2={W} y2={H - 1} className="rm-spark-base" />
      <polygon points={area} fill={color} opacity={0.12} />
      <polyline points={line} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={1.8} fill={color} />
    </svg>
  );
};

/* ───────────────────────── 스킬별 딜 ───────────────────────── */

const SkillList = ({
  player,
  color,
  skillName,
}: {
  player: PlayerState;
  color: string;
  skillName: OverlayViewProps["skillName"];
}) => {
  const total = player.skillBreakdown.reduce((acc, s) => acc + s.totalDamage, 0) || 1;
  const merged = new Map<string, { name: string; dmg: number; hits: number; max: number }>();

  player.skillBreakdown.forEach((s) => {
    const name = skillName(player.characterType, s);
    const cur = merged.get(name) ?? { name, dmg: 0, hits: 0, max: 0 };
    cur.dmg += s.totalDamage;
    cur.hits += s.hits;
    cur.max = Math.max(cur.max, s.maxDamage ?? 0);
    merged.set(name, cur);
  });

  const skills = [...merged.values()].sort((a, b) => b.dmg - a.dmg).slice(0, 8);
  const top = skills[0]?.dmg || 1;

  return (
    <div className="rm-skills">
      <div className="rm-skills-head">
        <span>스킬</span>
        <span>히트</span>
        <span>최대</span>
        <span>데미지</span>
        <span>비중</span>
      </div>
      {skills.map((s) => (
        <div className="rm-skill" key={s.name}>
          <span className="rm-skill-name">
            {s.name}
            <i className="rm-skill-bar" style={{ width: `${(s.dmg / top) * 100}%`, background: color }} />
          </span>
          <span className="rm-num">{s.hits.toLocaleString()}</span>
          <span className="rm-num">
            <Num n={s.max} />
          </span>
          <span className="rm-num">
            <Num n={s.dmg} />
          </span>
          <span className="rm-num rm-strong">{((s.dmg / total) * 100).toFixed(1)}%</span>
        </div>
      ))}
      {skills.length === 0 && <div className="rm-skill-empty">아직 기록된 스킬이 없어요</div>}
    </div>
  );
};

/* ───────────────────────── 아이콘 (선 아이콘, 16px) ───────────────────────── */

const Icon = ({ d }: { d: string }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const ICONS = {
  pin: "M12 17v5M5 17h14l-2-4V5H7v8l-2 4zM9 5h6",
  shot: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  min: "M5 12h14",
};

/* ───────────────────────── 메인 오버레이 ───────────────────────── */

const STATUS_LABEL = { Waiting: "대기", InProgress: "측정 중", Stopped: "종료" } as const;

export const OverlayView = ({
  encounterState,
  partyData,
  elapsedMs,
  history,
  transparency,
  colors,
  showDisplayNames,
  streamerMode,
  characterName,
  skillName,
  actions = {},
}: OverlayViewProps) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const { status } = encounterState;

  const ordered = Object.values(encounterState.party).sort((a, b) => a.index - b.index);
  let players = ordered
    .map((p, i) => {
      const slot = partyData.findIndex((m) => m?.actorIndex === p.index);
      return { p, slot, fallbackSlot: i };
    })
    .sort((a, b) => b.p.totalDamage - a.p.totalDamage);

  if (streamerMode) players = players.filter((x) => x.slot === 0);

  const topDamage = players[0]?.p.totalDamage || 1;
  const teamTotal = encounterState.totalDamage || 1;
  const sparkMax = Math.max(1, ...Object.values(history).flat());
  const duration = status === "Stopped" ? encounterState.endTime - encounterState.startTime : elapsedMs;

  // 배경 투명도 0 → 가장 투명(62%), 1 → 불투명
  const alpha = 0.62 + Math.min(1, Math.max(0, transparency)) * 0.38;

  return (
    <div className="rm" style={{ ["--rm-alpha" as string]: alpha }}>
      <header className="rm-head" data-tauri-drag-region>
        <div className="rm-brand" data-tauri-drag-region>
          <span className={`rm-dot is-${status}`} data-tauri-drag-region />
          <span className="rm-status" data-tauri-drag-region>
            {STATUS_LABEL[status]}
          </span>
          <span className="rm-clock" data-tauri-drag-region>
            {status === "Waiting" ? "--:--" : clock(duration)}
          </span>
        </div>

        <div className="rm-team" data-tauri-drag-region>
          <span className="rm-team-item" data-tauri-drag-region>
            <em data-tauri-drag-region>파티 DPS</em>
            <b data-tauri-drag-region>
              <Num n={encounterState.dps} />
            </b>
          </span>
          <span className="rm-team-item" data-tauri-drag-region>
            <em data-tauri-drag-region>총 데미지</em>
            <b data-tauri-drag-region>
              <Num n={encounterState.totalDamage} />
            </b>
          </span>
        </div>

        <div className="rm-tools">
          <button title="항상 위에 고정" onClick={actions.onPin}>
            <Icon d={ICONS.pin} />
          </button>
          <button title="결과 복사" onClick={actions.onCopy}>
            <Icon d={ICONS.copy} />
          </button>
          <button title="스크린샷 복사" onClick={actions.onScreenshot}>
            <Icon d={ICONS.shot} />
          </button>
          <button title="최소화" onClick={actions.onMinimize}>
            <Icon d={ICONS.min} />
          </button>
        </div>
      </header>

      <div className="rm-cols">
        <span />
        <span>캐릭터</span>
        <span className="rm-col-spark">최근 60초</span>
        <span>DPS</span>
        <span className="rm-col-total">데미지</span>
        <span>비중</span>
      </div>

      <main className="rm-body">
        {players.length === 0 && (
          <div className="rm-empty">
            <div className="rm-empty-wave" aria-hidden>
              {Array.from({ length: 24 }).map((_, i) => (
                <i key={i} style={{ animationDelay: `${i * 70}ms` }} />
              ))}
            </div>
            <p>전투 대기 중</p>
            <span>적에게 첫 공격이 들어가면 측정이 시작돼요</span>
          </div>
        )}

        {players.map(({ p, slot, fallbackSlot }, rank) => {
          const color = colors[slot !== -1 ? slot : fallbackSlot] ?? colors[0];
          const share = (p.totalDamage / teamTotal) * 100;
          const member = slot !== -1 ? partyData[slot] : null;
          const userName = showDisplayNames && member?.displayName ? member.displayName : "";
          const isOpen = openIndex === p.index;

          return (
            <section key={p.index} className={`rm-player ${isOpen ? "is-open" : ""}`}>
              <div className="rm-row" onClick={() => setOpenIndex(isOpen ? null : p.index)}>
                <span className="rm-rank">{rank + 1}</span>
                <span className="rm-name">
                  <i className="rm-swatch" style={{ background: color }} />
                  <span className="rm-char">{characterName(p.characterType)}</span>
                  {userName && <span className="rm-user">{userName}</span>}
                  {slot === -1 && <span className="rm-tag">게스트</span>}
                </span>
                <span className="rm-col-spark">
                  <Sparkline values={history[p.index] ?? []} color={color} max={sparkMax} />
                </span>
                <span className="rm-num rm-dps">
                  <Num n={p.dps} />
                </span>
                <span className="rm-num rm-col-total">
                  <Num n={p.totalDamage} />
                </span>
                <span className="rm-num rm-pct">
                  {share.toFixed(1)}
                  <small>%</small>
                </span>
                <span className="rm-bar">
                  <i style={{ width: `${(p.totalDamage / topDamage) * 100}%`, background: color }} />
                </span>
              </div>
              {isOpen && <SkillList player={p} color={color} skillName={skillName} />}
            </section>
          );
        })}
      </main>
    </div>
  );
};
