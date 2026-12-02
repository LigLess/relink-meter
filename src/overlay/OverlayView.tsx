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

export type EngineStatus = {
  stage: string;
  detail: string;
  events: number;
  hookLog: string;
};

export type OverlayViewProps = {
  engine?: EngineStatus | null;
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

/* ───────────────────────── 엔진 연결 진단 ───────────────────────── */

const STEPS = [
  { key: "game", label: "게임 찾기" },
  { key: "inject", label: "엔진 넣기" },
  { key: "pipe", label: "게임과 연결" },
  { key: "data", label: "데이터 수신" },
];

function diagnose(engine: EngineStatus) {
  const summary = engine.hookLog.includes("Hooks summary");
  const failedList = summary ? (engine.hookLog.match(/failed=\[([^\]]*)\]/)?.[1] ?? "") : "";
  const hookFailed = summary
    ? failedList.split(",").includes("damage")
    : engine.hookLog.includes("Error initializing hooks");
  const partial = summary && !hookFailed && failedList.length > 0;
  const order: Record<string, number> = { searching: 0, injecting: 1, inject_error: 1, waiting_pipe: 2, connected: 3, closed: 0 };
  let reached = order[engine.stage] ?? 0;
  if (engine.stage === "connected" && engine.events > 0) reached = 4;

  let failAt = -1;
  let message = "";
  switch (engine.stage) {
    case "searching":
      message = "게임(granblue_fantasy_relink.exe)이 실행 중인지 확인하는 중이에요.";
      break;
    case "closed":
      message = "게임이 종료됐어요. 게임을 다시 켜면 자동으로 연결돼요.";
      break;
    case "injecting":
      message = "게임에 엔진을 넣는 중이에요.";
      break;
    case "inject_error":
      failAt = 1;
      message = engine.detail.includes("missing")
        ? "설치 폴더에 hook.dll이 없어요. 백신이 지웠을 가능성이 커요. 설치 폴더를 백신 예외로 등록한 뒤 다시 설치해 주세요."
        : "게임에 엔진을 넣지 못했어요. 프로그램을 관리자 권한으로 실행했는지 확인해 주세요.";
      break;
    case "waiting_pipe":
      failAt = hookFailed ? 2 : -1;
      message = hookFailed
        ? "엔진이 현재 게임 버전과 맞지 않아요. 원본 GBFR Logs 엔진 업데이트가 필요해요."
        : "엔진은 들어갔고 게임과 연결을 기다리는 중이에요. 오래 걸리면 백신이 hook.dll을 막고 있을 수 있어요.";
      break;
    case "connected":
      if (hookFailed && engine.events === 0) {
        failAt = 3;
        message = "연결은 됐지만 엔진이 현재 게임 버전과 맞지 않아 데미지를 읽지 못해요.";
      } else if (engine.events === 0) {
        message = partial
          ? "연결됐어요. 적을 공격하면 측정이 시작돼요. (게임 버전 차이로 장비·오의 게이지 정보는 꺼져 있어요)"
          : "연결됐어요. 적을 공격하면 바로 측정이 시작돼요.";
      } else {
        message = `연결됐어요. 지금까지 ${engine.events.toLocaleString()}건을 받았어요.`;
      }
      break;
  }
  return { reached, failAt, message, hookFailed, partial };
}

const EngineDiag = ({ engine }: { engine: EngineStatus }) => {
  const { reached, failAt, message, partial } = diagnose(engine);
  return (
    <div className="rm-diag">
      <ol className="rm-steps">
        {STEPS.map((st, i) => {
          const state = i === failAt ? "fail" : i < reached ? "done" : i === reached ? "now" : "todo";
          return (
            <li key={st.key} className={`is-${state}`}>
              <i />
              <span>{st.label}</span>
            </li>
          );
        })}
      </ol>
      <p className={failAt >= 0 ? "is-fail" : ""}>{message}</p>
      {(failAt >= 0 || partial || engine.hookLog.includes("Error")) && (
        <code title="진단 정보">
          {engine.stage}
          {engine.detail ? ` · ${engine.detail}` : ""}
          {engine.hookLog ? ` · ${engine.hookLog}` : ""}
        </code>
      )}
    </div>
  );
};

export const OverlayView = ({
  engine,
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
            {engine ? <EngineDiag engine={engine} /> : <span>적에게 첫 공격이 들어가면 측정이 시작돼요</span>}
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
                  {slot === -1 && partyData.some(Boolean) && <span className="rm-tag">게스트</span>}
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
