import { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { OverlayView } from "@/overlay/OverlayView";
import { useDpsHistory } from "@/overlay/useDpsHistory";
import { EncounterState, PlayerData, PlayerState, SkillState } from "@/types";

const CHAR: Record<string, string> = { Pl1100: "지크프리트", Pl1400: "나루메아", Pl0300: "라캄", Pl1200: "샤를로테" };
const SK = ["일반 공격 1", "일반 공격 2", "차지 공격", "아츠: 회천", "아츠: 강타", "오의", "링크 어택", "추가 데미지", "지속 데미지"];
const params = new URLSearchParams(location.search);
const waiting = params.get("state") === "waiting";
const open = params.get("open") === "1";

const mk = (index: number, type: string): PlayerState => ({
  index, characterType: type, totalDamage: 0, dps: 0, sba: 0, totalStunValue: 0, stunPerSecond: 0, lastDamageTime: 0,
  skillBreakdown: SK.map((_, i) => ({ actionType: { Normal: i }, childCharacterType: type, hits: 0, minDamage: null, maxDamage: 0, totalDamage: 0, totalStunValue: 0, maxStunValue: 0 })),
});
const party: PlayerData[] = [
  { actorIndex: 1, displayName: "LigLess", characterName: "", characterType: "Pl1100", sigils: [], isOnline: true, weaponInfo: null, overmasteryInfo: null, playerStats: null },
  { actorIndex: 2, displayName: "Kotetsu", characterName: "", characterType: "Pl1400", sigils: [], isOnline: true, weaponInfo: null, overmasteryInfo: null, playerStats: null },
  { actorIndex: 3, displayName: "", characterName: "", characterType: "Pl0300", sigils: [], isOnline: false, weaponInfo: null, overmasteryInfo: null, playerStats: null },
];
const POW = [1, 1.25, 0.8, 0.55];

const App = () => {
  const start = useRef(Date.now() - 41000);
  const [state, setState] = useState<EncounterState>(() => ({
    totalDamage: 0, dps: 0, startTime: start.current, endTime: start.current, status: waiting ? "Waiting" : "InProgress", targets: {},
    party: waiting ? {} : { 1: mk(1, "Pl1100"), 2: mk(2, "Pl1400"), 3: mk(3, "Pl0300"), 4: mk(4, "Pl1200") },
  }));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (waiting) return;
    // prefill 40s
    const tick = (s: EncounterState, dt: number, t: number) => {
      const p = structuredClone(s.party);
      let total = 0;
      Object.values(p).forEach((pl, k) => {
        const burst = Math.sin(t / 4000 + k) > 0.6 ? 2.4 : 1;
        const dmg = Math.round(POW[k] * 52000 * dt * burst * (0.7 + Math.random() * 0.6));
        pl.totalDamage += dmg;
        const si = Math.floor(Math.pow(Math.random(), 1.6) * SK.length);
        const sk = pl.skillBreakdown[si];
        sk.totalDamage += dmg; sk.hits += 1 + Math.floor(Math.random() * 3); sk.maxDamage = Math.max(sk.maxDamage ?? 0, dmg);
        total += pl.totalDamage;
      });
      const el = (t - s.startTime) / 1000;
      Object.values(p).forEach((pl) => (pl.dps = pl.totalDamage / el));
      return { ...s, party: p, totalDamage: total, dps: total / el, endTime: t };
    };
    let s = state;
    for (let t = start.current + 300; t < Date.now(); t += 300) s = tick(s, 0.3, t);
    setState(s);
    const id = setInterval(() => { setState((cur) => tick(cur, 0.3, Date.now())); setNow(Date.now()); }, 300);
    return () => clearInterval(id);
  }, []);
  const history = useDpsHistory(state);
  useEffect(() => {
    if (open) setTimeout(() => (document.querySelector(".rm-row") as HTMLElement)?.click(), 200);
  }, []);
  return (
    <OverlayView engine={params.get("engine") ? { stage: params.get("engine")!, detail: params.get("detail") ?? "", events: Number(params.get("events") ?? 0), hookLog: params.get("log") ?? "[INFO hook] Hooks initialized" } : null} encounterState={state} partyData={[...party, null]} elapsedMs={now - state.startTime} history={history}
      transparency={0.2} colors={["#2F5BEA", "#E8590C", "#0CA678", "#C2255C"]} showDisplayNames streamerMode={false}
      characterName={(t) => CHAR[t as string] ?? String(t)} skillName={(_, s: SkillState) => SK[(s.actionType as { Normal: number }).Normal]} />
  );
};
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
